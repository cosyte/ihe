/**
 * `@cosyte/ihe`: our IHE cross-community exchange parser. It reads the XML of a SOAP message,
 * reads the envelope, and recognizes the patient discovery, query, retrieve and
 * provide-and-register messages in its body. A parse is lenient by default and returns a
 * deep-frozen document with the warnings on it; `strict: true` throws at the first warning
 * instead. A vendor profile marks the warnings a sender is known to produce, and the serializer
 * writes back what was read. Generators for property tests are at `@cosyte/ihe/arbitraries`.
 *
 * @packageDocumentation
 */

export {
  IHE_FATAL_CODES,
  IHE_PROFILE_CODES,
  IheParseError,
  IheProfileError,
  type IheFatalCode,
  type IheProfileCode,
} from "./errors.js";
export type { IheDocument, IheSoap } from "./model/document.js";
export {
  IHE_MESSAGE_KINDS,
  type IheMessage,
  type IheMessageKind,
  type IheTransaction,
} from "./model/messages.js";
export type {
  IheAttribute,
  IheCData,
  IheComment,
  IheElement,
  IheNode,
  IheProcessingInstruction,
  IheText,
} from "./model/node.js";
export type { IhePosition } from "./model/position.js";
export { parseIhe, type IheParseOptions } from "./parser/parse.js";
export { IHE_WARNING_CODES, type IheWarning, type IheWarningCode } from "./parser/warnings.js";
export {
  defineIheProfile,
  partitionIheWarnings,
  type IheProfile,
  type IheProfileInput,
  type IheWarningPartition,
} from "./profiles/define.js";
export { serializeIhe, type IheSerializeOptions } from "./serialize/serialize.js";

/**
 * Library version string, the same as `package.json#version`. The `version` script writes it
 * (`cosyte-process sync-version`) in the commit that bumps the version, and `test/version.test.ts`
 * holds the two equal.
 *
 * It is typed `string` rather than left to inference, so the declaration file does not carry the
 * current version as a literal type, and so `cosyte-process sync-version` finds it: it rewrites
 * exactly this form.
 *
 * It sits in a group of its own in the generated reference, so where it is listed does not depend
 * on how the package's own names sort against it.
 *
 * @group Version
 * @example
 * ```ts
 * import { VERSION } from "@cosyte/ihe";
 *
 * typeof VERSION; // => "string"
 * ```
 */
export const VERSION: string = "0.0.0";
