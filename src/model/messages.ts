/**
 * The messages a parse recognizes, by a stable name. Each key equals its value. A message is
 * recognized by the namespace and local name of the element in the SOAP body, as the IHE IT
 * Infrastructure Technical Framework, Volume 2, defines them for each transaction.
 *
 * The set is open: a release may add a message, so a branch over kinds keeps a default case.
 *
 * @example
 * ```ts
 * import { IHE_MESSAGE_KINDS } from "@cosyte/ihe";
 *
 * IHE_MESSAGE_KINDS.XCA_QUERY_REQUEST; // => "XCA_QUERY_REQUEST"
 * ```
 */
export const IHE_MESSAGE_KINDS = {
  /** Cross Gateway Patient Discovery request (ITI-55), `PRPA_IN201305UV02`. */
  XCPD_DISCOVERY_REQUEST: "XCPD_DISCOVERY_REQUEST",
  /** Cross Gateway Patient Discovery response (ITI-55), `PRPA_IN201306UV02`. */
  XCPD_DISCOVERY_RESPONSE: "XCPD_DISCOVERY_RESPONSE",
  /** The acknowledgement of a deferred Cross Gateway Patient Discovery (ITI-55), `MCCI_IN000002UV01`. */
  XCPD_ACKNOWLEDGEMENT: "XCPD_ACKNOWLEDGEMENT",
  /** Cross Gateway Query request (ITI-38), `AdhocQueryRequest`. */
  XCA_QUERY_REQUEST: "XCA_QUERY_REQUEST",
  /** Cross Gateway Query response (ITI-38), `AdhocQueryResponse`. */
  XCA_QUERY_RESPONSE: "XCA_QUERY_RESPONSE",
  /** Cross Gateway Retrieve request (ITI-39), `RetrieveDocumentSetRequest`. */
  XCA_RETRIEVE_REQUEST: "XCA_RETRIEVE_REQUEST",
  /** Cross Gateway Retrieve response (ITI-39), `RetrieveDocumentSetResponse`. */
  XCA_RETRIEVE_RESPONSE: "XCA_RETRIEVE_RESPONSE",
  /** Provide and Register Document Set-b request (ITI-41), `ProvideAndRegisterDocumentSetRequest`. */
  XDR_PROVIDE_REQUEST: "XDR_PROVIDE_REQUEST",
  /** Provide and Register Document Set-b response (ITI-41), `RegistryResponse`. */
  XDR_PROVIDE_RESPONSE: "XDR_PROVIDE_RESPONSE",
} as const;

/**
 * A value from {@link IHE_MESSAGE_KINDS}.
 *
 * @example
 * ```ts
 * import type { IheMessageKind } from "@cosyte/ihe";
 *
 * const kind: IheMessageKind = "XCA_RETRIEVE_REQUEST";
 * ```
 */
export type IheMessageKind = (typeof IHE_MESSAGE_KINDS)[keyof typeof IHE_MESSAGE_KINDS];

/**
 * The IHE transaction a recognized message belongs to, by its number in the IT Infrastructure
 * Technical Framework.
 *
 * @example
 * ```ts
 * import type { IheTransaction } from "@cosyte/ihe";
 *
 * const transaction: IheTransaction = "ITI-38";
 * ```
 */
export type IheTransaction = "ITI-38" | "ITI-39" | "ITI-41" | "ITI-55";

/**
 * What a parse recognized the message as.
 *
 * @example
 * ```ts
 * import type { IheMessage } from "@cosyte/ihe";
 *
 * const message: IheMessage = { kind: "XCA_QUERY_REQUEST", transaction: "ITI-38" };
 * ```
 */
export interface IheMessage {
  /** The message, by its stable name. */
  readonly kind: IheMessageKind;
  /** The transaction it belongs to. */
  readonly transaction: IheTransaction;
}

/** One recognized message: where its element lives, and the actions its transaction gives it. */
interface MessageDefinition {
  readonly kind: IheMessageKind;
  readonly transaction: IheTransaction;
  readonly namespace: string;
  readonly localName: string;
  readonly actions: readonly string[];
}

// Stryker disable all: module constants, evaluated once when the test runner loads the module, so a mutant of them is never live; test/soap.test.ts pins every namespace, element and action
const HL7_V3 = "urn:hl7-org:v3";
const QUERY = "urn:oasis:names:tc:ebxml-regrep:xsd:query:3.0";
const RS = "urn:oasis:names:tc:ebxml-regrep:xsd:rs:3.0";
const XDS_B = "urn:ihe:iti:xds-b:2007";

/**
 * Every recognized message, transcribed from the IHE IT Infrastructure Technical Framework,
 * Volume 2 (profiles.ihe.net, read 2026-11-30): the body elements and WS-Addressing actions of
 * ITI-38, ITI-39, ITI-41 and ITI-55, and the namespaces of Appendix V, Table V.2.4-1. ITI-55 gives
 * a request and a response a second action each for the deferred response option.
 */
const DEFINITIONS: readonly MessageDefinition[] = [
  {
    kind: "XCPD_DISCOVERY_REQUEST",
    transaction: "ITI-55",
    namespace: HL7_V3,
    localName: "PRPA_IN201305UV02",
    actions: [
      "urn:hl7-org:v3:PRPA_IN201305UV02:CrossGatewayPatientDiscovery",
      "urn:hl7-org:v3:PRPA_IN201305UV02:Deferred:CrossGatewayPatientDiscovery",
    ],
  },
  {
    kind: "XCPD_DISCOVERY_RESPONSE",
    transaction: "ITI-55",
    namespace: HL7_V3,
    localName: "PRPA_IN201306UV02",
    actions: [
      "urn:hl7-org:v3:PRPA_IN201306UV02:CrossGatewayPatientDiscovery",
      "urn:hl7-org:v3:PRPA_IN201306UV02:Deferred:CrossGatewayPatientDiscovery",
    ],
  },
  {
    kind: "XCPD_ACKNOWLEDGEMENT",
    transaction: "ITI-55",
    namespace: HL7_V3,
    localName: "MCCI_IN000002UV01",
    actions: ["urn:hl7-org:v3:MCCI_IN000002UV01"],
  },
  {
    kind: "XCA_QUERY_REQUEST",
    transaction: "ITI-38",
    namespace: QUERY,
    localName: "AdhocQueryRequest",
    actions: ["urn:ihe:iti:2007:CrossGatewayQuery"],
  },
  {
    kind: "XCA_QUERY_RESPONSE",
    transaction: "ITI-38",
    namespace: QUERY,
    localName: "AdhocQueryResponse",
    actions: ["urn:ihe:iti:2007:CrossGatewayQueryResponse"],
  },
  {
    kind: "XCA_RETRIEVE_REQUEST",
    transaction: "ITI-39",
    namespace: XDS_B,
    localName: "RetrieveDocumentSetRequest",
    actions: ["urn:ihe:iti:2007:CrossGatewayRetrieve"],
  },
  {
    kind: "XCA_RETRIEVE_RESPONSE",
    transaction: "ITI-39",
    namespace: XDS_B,
    localName: "RetrieveDocumentSetResponse",
    actions: ["urn:ihe:iti:2007:CrossGatewayRetrieveResponse"],
  },
  {
    kind: "XDR_PROVIDE_REQUEST",
    transaction: "ITI-41",
    namespace: XDS_B,
    localName: "ProvideAndRegisterDocumentSetRequest",
    actions: ["urn:ihe:iti:2007:ProvideAndRegisterDocumentSet-b"],
  },
  {
    kind: "XDR_PROVIDE_RESPONSE",
    transaction: "ITI-41",
    namespace: RS,
    localName: "RegistryResponse",
    actions: ["urn:ihe:iti:2007:ProvideAndRegisterDocumentSet-bResponse"],
  },
];
// Stryker restore all

/**
 * The definition of the message whose body element has this namespace and local name, if any.
 *
 * @internal
 * @param namespace - The element's namespace, if it has one.
 * @param localName - The element's local name.
 * @returns The definition, or `undefined`.
 * @example
 * ```ts no-run an internal helper the package does not export
 * findMessage("urn:ihe:iti:xds-b:2007", "RetrieveDocumentSetRequest")?.transaction; // => "ITI-39"
 * ```
 */
export function findMessage(
  namespace: string | undefined,
  localName: string,
): MessageDefinition | undefined {
  return DEFINITIONS.find(
    (definition) => definition.namespace === namespace && definition.localName === localName,
  );
}

/**
 * Every recognized message's definition, for the generators.
 *
 * @internal
 * @returns The definitions, in a fixed order.
 * @example
 * ```ts no-run an internal helper the package does not export
 * messageDefinitions().length; // => 9
 * ```
 */
export function messageDefinitions(): readonly MessageDefinition[] {
  return DEFINITIONS;
}
