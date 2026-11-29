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
const FATAL_MESSAGES: Readonly<Record<IheFatalCode, string>> = {
  IHE_EMPTY_INPUT: "The payload is empty.",
  IHE_INVALID_UTF8: "The payload bytes are not valid UTF-8.",
};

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
 *   parseIhe("ABC|1\r\rDEF|2", { strict: true });
 * } catch (error) {
 *   caught = error;
 * }
 * caught instanceof IheParseError && caught.code; // => "IHE_EMPTY_SEGMENT"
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
 * fatal("IHE_EMPTY_INPUT", { segmentIndex: 0 }).code; // => "IHE_EMPTY_INPUT"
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
  /** The field separator is not one character, or is the segment terminator. */
  IHE_INVALID_FIELD_SEPARATOR: "IHE_INVALID_FIELD_SEPARATOR",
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
const PROFILE_MESSAGES: Readonly<Record<IheProfileCode, string>> = {
  IHE_INVALID_PROFILE_NAME:
    "A profile name is 1 to 64 letters, digits, dots, underscores or hyphens.",
  IHE_INVALID_FIELD_SEPARATOR:
    "A field separator is one character, and not the segment terminator.",
};

/**
 * The error `defineIheProfile` throws for a definition it refuses.
 *
 * @example
 * ```ts
 * import { defineIheProfile, IheProfileError } from "@cosyte/ihe";
 *
 * let caught: unknown;
 * try {
 *   defineIheProfile({ name: "vendor", fieldSeparator: "\r" });
 * } catch (error) {
 *   caught = error;
 * }
 * caught instanceof IheProfileError && caught.code; // => "IHE_INVALID_FIELD_SEPARATOR"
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
