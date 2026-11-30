import { IheParseError, fatal, type IheFatalCode } from "../errors.js";
import type { IheDocument } from "../model/document.js";
import { deepFreeze } from "../model/freeze.js";
import type { IhePosition } from "../model/position.js";

import { readEnvelope } from "./soap.js";
import { type IheWarning, type IheWarningCode, warningFor } from "./warnings.js";
import { readTree } from "./xml.js";

/** The byte order mark, as the first character of decoded text. */
// Stryker disable all: module constants, evaluated once when the test runner loads the module, so a mutant of them is never live; test/parse.test.ts pins the byte order mark and the declared encoding
const BYTE_ORDER_MARK = "\u{feff}";

/** The encoding pseudo-attribute of an XML declaration. */
const DECLARED_ENCODING = /(?:^|[ \t\r\n])encoding[ \t\r\n]*=[ \t\r\n]*(["'])([^"']*)\1/;
// Stryker restore all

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
   * Throw an `IheParseError` at the first warning, with that warning's code, rather than record
   * it. For a sender you trust to be spec-clean. Default `false`.
   */
  readonly strict?: boolean;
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
    throw fatal("IHE_INVALID_UTF8", { offset: 0, line: 1, column: 1 });
  }
}

/** Turns an offset into a position, building the index of line starts the first time. */
function positions(text: string): (offset: number) => IhePosition {
  let lineStarts: number[] | undefined;
  return (offset) => {
    if (lineStarts === undefined) {
      lineStarts = [0];
      for (let at = 0; at < text.length; at += 1) {
        const character = text[at];
        if (character === "\r" && text[at + 1] === "\n") at += 1;
        if (character === "\r" || character === "\n") lineStarts.push(at + 1);
      }
    }
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (Number(lineStarts[middle]) <= offset) low = middle;
      else high = middle - 1;
    }
    return { offset, line: low + 1, column: offset - Number(lineStarts[low]) + 1 };
  };
}

/**
 * Parse an IHE cross-community exchange message: the XML of a SOAP envelope and the message in its
 * body. The parse is lenient: a known deviation is recorded as a warning on the result and the
 * parse carries on, and only input it cannot turn into a tree throws.
 *
 * The parse reads the whole XML tree and keeps every piece of markup as written, so serializing
 * the result gives back the text that was read. It then reads the SOAP envelope (its version, its
 * header and body, and the WS-Addressing action) and recognizes the message in the body by its
 * element: the patient discovery, query, retrieve and provide-and-register messages of ITI-55,
 * ITI-38, ITI-39 and ITI-41. A document type declaration is refused, so no entity is ever expanded
 * and nothing is fetched.
 *
 * @param raw - The message, as text or as UTF-8 bytes.
 * @param options - Strict mode and a warning handler.
 * @returns The deep-frozen document, with the warnings on it.
 * @throws {IheParseError} On a fatal code, and under `strict: true` at the first warning.
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const document = parseIhe(
 *   '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"' +
 *     ' xmlns:a="http://www.w3.org/2005/08/addressing">' +
 *     "<s:Header><a:Action>urn:ihe:iti:2007:CrossGatewayRetrieve</a:Action></s:Header>" +
 *     '<s:Body><RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/></s:Body>' +
 *     "</s:Envelope>",
 * );
 * document.message; // => { kind: "XCA_RETRIEVE_REQUEST", transaction: "ITI-39" }
 * document.warnings.length; // => 0
 * ```
 */
export function parseIhe(raw: string | Uint8Array, options: IheParseOptions = {}): IheDocument {
  const decoded = decode(raw);
  const byteOrderMark = decoded.startsWith(BYTE_ORDER_MARK);
  const text = byteOrderMark ? decoded.slice(1) : decoded;
  const positionAt = positions(text);
  if (decoded.length === 0) throw fatal("IHE_EMPTY_INPUT", positionAt(0));

  const warnings: IheWarning[] = [];
  const warn = (code: IheWarningCode, offset: number): void => {
    const warning = warningFor(code, positionAt(offset));
    warnings.push(warning);
    try {
      options.onWarning?.(warning);
    } catch {
      // A handler that throws cannot fail the parse: its error is the caller's, not the payload's.
    }
    if (options.strict === true) {
      throw new IheParseError(code, warning.message, warning.position);
    }
  };
  const fail = (code: IheFatalCode, offset: number): never => {
    throw fatal(code, positionAt(offset));
  };

  const tree = readTree(text, { warn, fail });
  if (typeof raw !== "string" && tree.declaration !== undefined) {
    const encoding = DECLARED_ENCODING.exec(tree.declaration.data)?.[2]?.toLowerCase();
    if (encoding !== undefined && encoding !== "utf-8" && encoding !== "utf8") {
      fail("IHE_UNSUPPORTED_ENCODING", tree.declaration.offset);
    }
  }
  const reading = readEnvelope(tree.root, (element) => Number(tree.offsets.get(element)), warn);

  return deepFreeze({
    byteOrderMark,
    prolog: tree.prolog,
    root: tree.root,
    epilog: tree.epilog,
    ...reading,
    warnings,
  });
}
