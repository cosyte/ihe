import { IheProfileError } from "../errors.js";
import { deepFreeze } from "../model/freeze.js";
import { IHE_WARNING_CODES, type IheWarning, type IheWarningCode } from "../parser/warnings.js";

/** A profile name: what a log or a report may print, so it is short and plain. */
const PROFILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** Every warning code, for checking a definition against. */
const WARNING_CODES: ReadonlySet<string> = new Set(Object.values(IHE_WARNING_CODES));

/**
 * What a profile definition takes.
 *
 * @example
 * ```ts
 * import type { IheProfileInput } from "@cosyte/ihe";
 *
 * const input: IheProfileInput = { name: "gateway-a", expectedWarnings: ["IHE_SOAP_11_ENVELOPE"] };
 * ```
 */
export interface IheProfileInput {
  /** A name for the profile: 1 to 64 letters, digits, `.`, `_` or `-`. */
  readonly name: string;
  /** The warning codes this sender is known to produce. */
  readonly expectedWarnings?: readonly IheWarningCode[];
}

/**
 * A vendor profile: what one sender is known to send. A profile marks a warning as expected, so a
 * caller can alert only on the rest; it never removes a warning from a parse. Deep-frozen.
 *
 * @example
 * ```ts
 * import { defineIheProfile } from "@cosyte/ihe";
 *
 * defineIheProfile({ name: "gateway-a" }).expectedWarnings; // => []
 * ```
 */
export interface IheProfile {
  /** The profile's name. */
  readonly name: string;
  /** The warning codes this sender is known to produce, sorted, each once. */
  readonly expectedWarnings: readonly IheWarningCode[];
}

/**
 * Define a vendor profile, checked once here so it never carries a code the parser does not have.
 *
 * @param input - The profile's name and the warnings it expects.
 * @returns The frozen profile.
 * @throws {IheProfileError} When the name or an expected warning is refused.
 * @example
 * ```ts
 * import { defineIheProfile } from "@cosyte/ihe";
 *
 * const profile = defineIheProfile({
 *   name: "gateway-a",
 *   expectedWarnings: ["IHE_SOAP_11_ENVELOPE", "IHE_MISSING_ACTION", "IHE_SOAP_11_ENVELOPE"],
 * });
 * profile.expectedWarnings; // => ["IHE_MISSING_ACTION", "IHE_SOAP_11_ENVELOPE"]
 * ```
 */
export function defineIheProfile(input: IheProfileInput): IheProfile {
  if (!PROFILE_NAME.test(input.name)) {
    throw new IheProfileError("IHE_INVALID_PROFILE_NAME");
  }
  const expected = input.expectedWarnings ?? [];
  if (!expected.every((code) => WARNING_CODES.has(code))) {
    throw new IheProfileError("IHE_INVALID_EXPECTED_WARNING");
  }
  return deepFreeze({ name: input.name, expectedWarnings: [...new Set(expected)].sort() });
}

/**
 * A parse's warnings, split by a profile into the ones it expects and the rest.
 *
 * @example
 * ```ts
 * import type { IheWarningPartition } from "@cosyte/ihe";
 *
 * const partition: IheWarningPartition = { expected: [], unexpected: [] };
 * ```
 */
export interface IheWarningPartition {
  /** The warnings whose code the profile expects, in the order the parse recorded them. */
  readonly expected: readonly IheWarning[];
  /** Every other warning, in the order the parse recorded them. */
  readonly unexpected: readonly IheWarning[];
}

/**
 * Split a parse's warnings by a profile: the ones whose code the profile expects, and the rest.
 * Every warning lands in exactly one of the two.
 *
 * @param warnings - The warnings of a parse.
 * @param profile - The sender's profile.
 * @returns The two lists, frozen.
 * @example
 * ```ts
 * import { defineIheProfile, parseIhe, partitionIheWarnings } from "@cosyte/ihe";
 *
 * const profile = defineIheProfile({ name: "gateway-a", expectedWarnings: ["IHE_NOT_SOAP_ENVELOPE"] });
 * const { warnings } = parseIhe("<note>A & B</note>");
 * const { expected, unexpected } = partitionIheWarnings(warnings, profile);
 * expected.map((warning) => warning.code); // => ["IHE_NOT_SOAP_ENVELOPE"]
 * unexpected.map((warning) => warning.code); // => ["IHE_BARE_AMPERSAND", "IHE_UNKNOWN_MESSAGE"]
 * ```
 */
export function partitionIheWarnings(
  warnings: readonly IheWarning[],
  profile: IheProfile,
): IheWarningPartition {
  const codes = new Set<string>(profile.expectedWarnings);
  return deepFreeze({
    expected: warnings.filter((warning) => codes.has(warning.code)),
    unexpected: warnings.filter((warning) => !codes.has(warning.code)),
  });
}
