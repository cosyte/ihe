import type { IhePosition } from "../model/position.js";
import { deepFreeze } from "../model/freeze.js";

/**
 * The warning codes: every deviation a lenient parse tolerates, by a stable name. Each key equals
 * its value, so `Object.values` lists the whole set.
 *
 * The set is open: a release may add a code, so a branch over codes keeps a default case. A code
 * is never renamed or removed without the release notes saying what a caller must change.
 *
 * @example
 * ```ts
 * import { parseIhe, IHE_WARNING_CODES } from "@cosyte/ihe";
 *
 * const { warnings } = parseIhe("ABC|1\r\rDEF|2");
 * warnings[0]?.code === IHE_WARNING_CODES.IHE_EMPTY_SEGMENT; // => true
 * ```
 */
export const IHE_WARNING_CODES = {
  /** Two segment terminators with nothing between them. The empty segment is kept. */
  IHE_EMPTY_SEGMENT: "IHE_EMPTY_SEGMENT",
  /** A segment whose first piece is not a segment identifier. The text is kept in `fields[0]`. */
  IHE_MALFORMED_SEGMENT_ID: "IHE_MALFORMED_SEGMENT_ID",
} as const;

/**
 * A value from {@link IHE_WARNING_CODES}.
 *
 * @example
 * ```ts
 * import type { IheWarningCode } from "@cosyte/ihe";
 *
 * const code: IheWarningCode = "IHE_EMPTY_SEGMENT";
 * ```
 */
export type IheWarningCode = (typeof IHE_WARNING_CODES)[keyof typeof IHE_WARNING_CODES];

/**
 * What a lenient parse tolerated: plain, frozen data with a stable code, a message from that
 * code's registry entry, and a position. It is never an `Error`, and it never carries a value from
 * the payload.
 *
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const [warning] = parseIhe("ABC|1\r\rDEF|2").warnings;
 * warning?.position.segmentIndex; // => 1
 * ```
 */
export interface IheWarning {
  /** The stable code. */
  readonly code: IheWarningCode;
  /** A sentence from the code's registry entry. It holds no value from the payload. */
  readonly message: string;
  /** Where the deviation is. */
  readonly position: IhePosition;
}

/** The one message each warning code carries. */
const MESSAGES: Readonly<Record<IheWarningCode, string>> = {
  IHE_EMPTY_SEGMENT: "An empty segment was read and kept.",
  IHE_MALFORMED_SEGMENT_ID:
    "A segment does not begin with a segment identifier; its first piece was kept as written.",
};

/**
 * Build the frozen warning for a code at a position.
 *
 * @internal
 * @param code - The warning's code.
 * @param position - Where the deviation is.
 * @returns The warning.
 * @example
 * ```ts no-run an internal helper the package does not export
 * warningFor("IHE_EMPTY_SEGMENT", { segmentIndex: 1 }).code; // => "IHE_EMPTY_SEGMENT"
 * ```
 */
export function warningFor(code: IheWarningCode, position: IhePosition): IheWarning {
  return deepFreeze({ code, message: MESSAGES[code], position: { ...position } });
}
