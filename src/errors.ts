import type { IhePosition } from "./model/position.js";
import type { IheWarningCode } from "./parser/warnings.js";

/**
 * The fatal codes: input a parse cannot turn into a structure, which throws in every mode. Each
 * key equals its value. The set is open, as the warning codes are.
 *
 * @example
 * ```ts
 * import { parseIhe, IheParseError, IHE_FATAL_CODES } from "@cosyte/ihe";
 *
 * let code: string | undefined;
 * try {
 *   parseIhe("");
 * } catch (error) {
 *   if (error instanceof IheParseError) code = error.code;
 * }
 * code === IHE_FATAL_CODES.IHE_EMPTY_INPUT; // => true
 * ```
 */
export const IHE_FATAL_CODES = {
  /** The payload holds no characters at all. */
  IHE_EMPTY_INPUT: "IHE_EMPTY_INPUT",
  /** The payload was given as bytes that are not UTF-8. */
  IHE_INVALID_UTF8: "IHE_INVALID_UTF8",
  /** The payload was given as bytes, and its XML declaration names an encoding other than UTF-8. */
  IHE_UNSUPPORTED_ENCODING: "IHE_UNSUPPORTED_ENCODING",
  /** Markup the parser cannot read: a tag, comment, section or instruction cut short or misformed. */
  IHE_MALFORMED_MARKUP: "IHE_MALFORMED_MARKUP",
  /** A document type declaration. It is refused, since it can define entities and fetch files. */
  IHE_DOCTYPE_REFUSED: "IHE_DOCTYPE_REFUSED",
  /** An end tag that does not close the element open at that point. */
  IHE_MISMATCHED_END_TAG: "IHE_MISMATCHED_END_TAG",
  /** The text ends with an element still open. */
  IHE_UNCLOSED_ELEMENT: "IHE_UNCLOSED_ELEMENT",
  /** The text holds no element. */
  IHE_NO_ROOT_ELEMENT: "IHE_NO_ROOT_ELEMENT",
  /** Text other than white space, a CDATA section, or a second element outside the root element. */
  IHE_CONTENT_OUTSIDE_ROOT: "IHE_CONTENT_OUTSIDE_ROOT",
  /** One element names the same attribute twice. */
  IHE_DUPLICATE_ATTRIBUTE: "IHE_DUPLICATE_ATTRIBUTE",
  /** Elements nested deeper than the parser reads, 256 levels. */
  IHE_DEPTH_LIMIT: "IHE_DEPTH_LIMIT",
} as const;

/**
 * A value from {@link IHE_FATAL_CODES}.
 *
 * @example
 * ```ts
 * import type { IheFatalCode } from "@cosyte/ihe";
 *
 * const code: IheFatalCode = "IHE_EMPTY_INPUT";
 * ```
 */
export type IheFatalCode = (typeof IHE_FATAL_CODES)[keyof typeof IHE_FATAL_CODES];

/** The one message each fatal code carries. */
// Stryker disable all: module constants, evaluated once when the test runner loads the module, so a mutant of them is never live; test/codes.test.ts pins every message
const FATAL_MESSAGES: Readonly<Record<IheFatalCode, string>> = {
  IHE_EMPTY_INPUT: "The payload is empty.",
  IHE_INVALID_UTF8: "The payload bytes are not valid UTF-8.",
  IHE_UNSUPPORTED_ENCODING: "The XML declaration names an encoding other than UTF-8.",
  IHE_MALFORMED_MARKUP: "The payload holds markup that cannot be read.",
  IHE_DOCTYPE_REFUSED: "The payload holds a document type declaration, which is refused.",
  IHE_MISMATCHED_END_TAG: "An end tag does not close the element open at that point.",
  IHE_UNCLOSED_ELEMENT: "The payload ends with an element still open.",
  IHE_NO_ROOT_ELEMENT: "The payload holds no element.",
  IHE_CONTENT_OUTSIDE_ROOT: "The payload holds content outside the root element.",
  IHE_DUPLICATE_ATTRIBUTE: "An element names the same attribute twice.",
  IHE_DEPTH_LIMIT: "Elements are nested deeper than 256 levels.",
};
// Stryker restore all

/**
 * The error a parse throws: on a fatal code in every mode, and on the first warning under
 * `strict: true`, with that warning's code. It carries a code and a position, never a snippet of
 * the payload.
 *
 * @example
 * ```ts
 * import { parseIhe, IheParseError } from "@cosyte/ihe";
 *
 * let caught: unknown;
 * try {
 *   parseIhe("<note>A & B</note>", { strict: true });
 * } catch (error) {
 *   caught = error;
 * }
 * caught instanceof IheParseError && caught.code; // => "IHE_BARE_AMPERSAND"
 * ```
 */
export class IheParseError extends Error {
  /** A fatal code, or under `strict: true` the code of the warning that stopped the parse. */
  public readonly code: IheFatalCode | IheWarningCode;
  /** Where the parse stopped. */
  public readonly position: IhePosition;

  /**
   * @param code - The fatal or warning code.
   * @param message - The code's message.
   * @param position - Where the parse stopped.
   */
  public constructor(code: IheFatalCode | IheWarningCode, message: string, position: IhePosition) {
    super(message);
    this.name = "IheParseError";
    this.code = code;
    this.position = { ...position };
  }
}

/**
 * Build the error for a fatal code, with the code's own message.
 *
 * @internal
 * @param code - The fatal code.
 * @param position - Where the parse stopped.
 * @returns The error, ready to throw.
 * @example
 * ```ts no-run an internal helper the package does not export
 * fatal("IHE_EMPTY_INPUT", { offset: 0, line: 1, column: 1 }).code; // => "IHE_EMPTY_INPUT"
 * ```
 */
export function fatal(code: IheFatalCode, position: IhePosition): IheParseError {
  return new IheParseError(code, FATAL_MESSAGES[code], position);
}

/**
 * The profile codes: why a profile definition was refused. Each key equals its value.
 *
 * @example
 * ```ts
 * import { defineIheProfile, IheProfileError, IHE_PROFILE_CODES } from "@cosyte/ihe";
 *
 * let code: string | undefined;
 * try {
 *   defineIheProfile({ name: "" });
 * } catch (error) {
 *   if (error instanceof IheProfileError) code = error.code;
 * }
 * code === IHE_PROFILE_CODES.IHE_INVALID_PROFILE_NAME; // => true
 * ```
 */
export const IHE_PROFILE_CODES = {
  /** The name is empty, too long, or holds a character outside letters, digits, `.`, `_` and `-`. */
  IHE_INVALID_PROFILE_NAME: "IHE_INVALID_PROFILE_NAME",
  /** An expected warning is not a code in `IHE_WARNING_CODES`. */
  IHE_INVALID_EXPECTED_WARNING: "IHE_INVALID_EXPECTED_WARNING",
} as const;

/**
 * A value from {@link IHE_PROFILE_CODES}.
 *
 * @example
 * ```ts
 * import type { IheProfileCode } from "@cosyte/ihe";
 *
 * const code: IheProfileCode = "IHE_INVALID_PROFILE_NAME";
 * ```
 */
export type IheProfileCode = (typeof IHE_PROFILE_CODES)[keyof typeof IHE_PROFILE_CODES];

/** The one message each profile code carries. */
// Stryker disable all: module constants, evaluated once when the test runner loads the module, so a mutant of them is never live; test/profiles.test.ts pins every message
const PROFILE_MESSAGES: Readonly<Record<IheProfileCode, string>> = {
  IHE_INVALID_PROFILE_NAME:
    "A profile name is 1 to 64 letters, digits, dots, underscores or hyphens.",
  IHE_INVALID_EXPECTED_WARNING: "An expected warning is not a known warning code.",
};
// Stryker restore all

/**
 * The error `defineIheProfile` throws for a definition it refuses.
 *
 * @example
 * ```ts
 * import { defineIheProfile, IheProfileError } from "@cosyte/ihe";
 *
 * let caught: unknown;
 * try {
 *   defineIheProfile({ name: "vendor", expectedWarnings: ["NOT_A_CODE" as never] });
 * } catch (error) {
 *   caught = error;
 * }
 * caught instanceof IheProfileError && caught.code; // => "IHE_INVALID_EXPECTED_WARNING"
 * ```
 */
export class IheProfileError extends Error {
  /** Why the definition was refused. */
  public readonly code: IheProfileCode;

  /** @param code - Why the definition was refused. */
  public constructor(code: IheProfileCode) {
    super(PROFILE_MESSAGES[code]);
    this.name = "IheProfileError";
    this.code = code;
  }
}
