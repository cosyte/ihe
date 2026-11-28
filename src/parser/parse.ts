import { IheParseError, fatal } from "../errors.js";
import type { IheDocument, IheSegment } from "../model/document.js";
import { deepFreeze } from "../model/freeze.js";
import type { IhePosition } from "../model/position.js";
import {
  DEFAULT_FIELD_SEPARATOR,
  SEGMENT_TERMINATOR,
  type IheProfile,
} from "../profiles/define.js";

import { type IheWarning, type IheWarningCode, warningFor } from "./warnings.js";

/**
 * The shape of a segment identifier. A placeholder: three characters, an upper-case letter then
 * two upper-case letters or digits. Replace it with the standard's own rule.
 */
const SEGMENT_ID = /^[A-Z][A-Z0-9]{2}$/;

/**
 * Options for {@link parseIhe}.
 *
 * @example
 * ```ts
 * import type { IheParseOptions } from "@cosyte/ihe";
 *
 * const options: IheParseOptions = { strict: true };
 * ```
 */
export interface IheParseOptions {
  /**
   * Throw a `IheParseError` at the first warning, with that warning's code, rather than
   * record it. For a sender you trust to be spec-clean. Default `false`.
   */
  readonly strict?: boolean;
  /** The vendor profile to read the payload with. Default: `|` between fields. */
  readonly profile?: IheProfile;
  /**
   * Called once for each warning, in the order they are found, after the warning is recorded. A
   * handler that throws does not fail the parse.
   */
  readonly onWarning?: (warning: IheWarning) => void;
}

/** Decode a payload given as bytes, refusing bytes that are not UTF-8. */
function decode(raw: string | Uint8Array): string {
  if (typeof raw === "string") return raw;
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
  } catch {
    throw fatal("IHE_INVALID_UTF8", { segmentIndex: 0 });
  }
}

/**
 * Parse a IHE cross-community exchange payload. The parse is lenient: a known deviation is recorded as a warning on the
 * result and the parse carries on, and only input it cannot turn into a structure throws.
 *
 * The grammar here is a placeholder: segments end with `\r`, and fields within a segment are split
 * on the profile's separator. Every piece is kept as written, so serializing the result gives back
 * the payload that was read.
 *
 * @param raw - The payload, as text or as UTF-8 bytes.
 * @param options - Strict mode, a vendor profile, and a warning handler.
 * @returns The deep-frozen document, with the warnings on it.
 * @throws {IheParseError} On a fatal code, and under `strict: true` at the first warning.
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const document = parseIhe("ABC|1|2\rDEF|3\r");
 * document.segments.map((segment) => segment.id); // => ["ABC", "DEF"]
 * document.warnings.length; // => 0
 * ```
 */
export function parseIhe(raw: string | Uint8Array, options: IheParseOptions = {}): IheDocument {
  const text = decode(raw);
  if (text.length === 0) throw fatal("IHE_EMPTY_INPUT", { segmentIndex: 0 });

  const fieldSeparator = options.profile?.fieldSeparator ?? DEFAULT_FIELD_SEPARATOR;
  const lines = text.split(SEGMENT_TERMINATOR);
  // The text is not empty, so a last piece that is empty means it ended with the terminator.
  const trailingTerminator = lines.at(-1) === "";
  if (trailingTerminator) lines.pop();

  const warnings: IheWarning[] = [];
  const record = (code: IheWarningCode, position: IhePosition): void => {
    const warning = warningFor(code, position);
    warnings.push(warning);
    try {
      options.onWarning?.(warning);
    } catch {
      // A handler that throws cannot fail the parse: its error is the caller's, not the payload's.
    }
    if (options.strict === true) {
      throw new IheParseError(code, warning.message, position);
    }
  };

  const segments = lines.map((line, segmentIndex): IheSegment => {
    const fields = line.split(fieldSeparator);
    const cut = line.indexOf(fieldSeparator);
    const head = cut === -1 ? line : line.slice(0, cut);
    if (line === "") record("IHE_EMPTY_SEGMENT", { segmentIndex });
    else if (!SEGMENT_ID.test(head)) record("IHE_MALFORMED_SEGMENT_ID", { segmentIndex });
    return SEGMENT_ID.test(head) ? { id: head, fields } : { fields };
  });

  return deepFreeze({ segments, fieldSeparator, trailingTerminator, warnings });
}
