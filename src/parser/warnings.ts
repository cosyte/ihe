import { deepFreeze } from "../model/freeze.js";
import type { IhePosition } from "../model/position.js";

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
 * const { warnings } = parseIhe("<note>A & B</note>");
 * warnings[0]?.code === IHE_WARNING_CODES.IHE_BARE_AMPERSAND; // => true
 * ```
 */
export const IHE_WARNING_CODES = {
  /** An `&` that begins no reference. It is kept in the value as a literal `&`. */
  IHE_BARE_AMPERSAND: "IHE_BARE_AMPERSAND",
  /**
   * A reference to an entity XML does not predefine, or to a character XML does not allow. It is
   * kept in the value as written.
   */
  IHE_UNRESOLVED_REFERENCE: "IHE_UNRESOLVED_REFERENCE",
  /** A `<` written literally in an attribute value. It is kept in the value. */
  IHE_LESS_THAN_IN_ATTRIBUTE: "IHE_LESS_THAN_IN_ATTRIBUTE",
  /** A prefix on an element or attribute name that no declaration in scope binds. */
  IHE_UNDECLARED_PREFIX: "IHE_UNDECLARED_PREFIX",
  /** An XML declaration that is not the first thing in the text. */
  IHE_MISPLACED_DECLARATION: "IHE_MISPLACED_DECLARATION",
  /** The root element is not a SOAP envelope. The root is read as the payload. */
  IHE_NOT_SOAP_ENVELOPE: "IHE_NOT_SOAP_ENVELOPE",
  /** The envelope is SOAP 1.1, where IHE requires SOAP 1.2. */
  IHE_SOAP_11_ENVELOPE: "IHE_SOAP_11_ENVELOPE",
  /** The envelope has no body. */
  IHE_MISSING_BODY: "IHE_MISSING_BODY",
  /** The body holds no element. */
  IHE_EMPTY_BODY: "IHE_EMPTY_BODY",
  /** The body holds more than one element. The first is read as the payload. */
  IHE_EXTRA_BODY_ELEMENT: "IHE_EXTRA_BODY_ELEMENT",
  /** The envelope's header carries no WS-Addressing `Action`. */
  IHE_MISSING_ACTION: "IHE_MISSING_ACTION",
  /** The `Action` is not one the recognized message's transaction gives it. */
  IHE_ACTION_MISMATCH: "IHE_ACTION_MISMATCH",
  /** The payload is no message this release recognizes. */
  IHE_UNKNOWN_MESSAGE: "IHE_UNKNOWN_MESSAGE",
} as const;

/**
 * A value from {@link IHE_WARNING_CODES}.
 *
 * @example
 * ```ts
 * import type { IheWarningCode } from "@cosyte/ihe";
 *
 * const code: IheWarningCode = "IHE_MISSING_ACTION";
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
 * const [warning] = parseIhe("<note>\n  A & B\n</note>").warnings;
 * warning?.position; // => { offset: 11, line: 2, column: 5 }
 * ```
 */
export interface IheWarning {
  /** The stable code. */
  readonly code: IheWarningCode;
  /** A sentence from the code's registry entry. It holds no value from the payload. */
  readonly message: string;
  /** Where the deviation begins. */
  readonly position: IhePosition;
}

/** The one message each warning code carries. */
// Stryker disable all: module constants, evaluated once when the test runner loads the module, so a mutant of them is never live; test/codes.test.ts pins every message
const MESSAGES: Readonly<Record<IheWarningCode, string>> = {
  IHE_BARE_AMPERSAND: "An ampersand begins no reference; it was kept as written.",
  IHE_UNRESOLVED_REFERENCE: "A reference could not be resolved; it was kept as written.",
  IHE_LESS_THAN_IN_ATTRIBUTE: "An attribute value holds a literal less-than sign; it was kept.",
  IHE_UNDECLARED_PREFIX: "A name's prefix is not bound to a namespace.",
  IHE_MISPLACED_DECLARATION: "The XML declaration is not at the start of the text.",
  IHE_NOT_SOAP_ENVELOPE: "The root element is not a SOAP envelope; it was read as the payload.",
  IHE_SOAP_11_ENVELOPE: "The envelope is SOAP 1.1; IHE requires SOAP 1.2.",
  IHE_MISSING_BODY: "The SOAP envelope has no body.",
  IHE_EMPTY_BODY: "The SOAP body holds no element.",
  IHE_EXTRA_BODY_ELEMENT: "The SOAP body holds more than one element; the first was read.",
  IHE_MISSING_ACTION: "The SOAP header carries no WS-Addressing action.",
  IHE_ACTION_MISMATCH: "The WS-Addressing action does not match the message in the body.",
  IHE_UNKNOWN_MESSAGE: "The payload is not a message this release recognizes.",
};
// Stryker restore all

/**
 * Build the frozen warning for a code at a position.
 *
 * @internal
 * @param code - The warning's code.
 * @param position - Where the deviation is.
 * @returns The warning.
 * @example
 * ```ts no-run an internal helper the package does not export
 * warningFor("IHE_EMPTY_BODY", { offset: 0, line: 1, column: 1 }).code; // => "IHE_EMPTY_BODY"
 * ```
 */
export function warningFor(code: IheWarningCode, position: IhePosition): IheWarning {
  return deepFreeze({ code, message: MESSAGES[code], position: { ...position } });
}
