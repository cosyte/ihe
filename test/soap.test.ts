import { describe, expect, it } from "vitest";

import { IHE_MESSAGE_KINDS, parseIhe, type IheMessage } from "../src/index.js";

import { SOAP_11, envelope, queryRequest } from "./helpers/messages.js";

/** The codes of a lenient parse's warnings. */
const codes = (raw: string): string[] => parseIhe(raw).warnings.map((warning) => warning.code);

/**
 * Every message this release recognizes, with its element and the actions its transaction gives
 * it, as the IHE IT Infrastructure Technical Framework, Volume 2, lists them.
 */
const MESSAGES: readonly (IheMessage & { element: string; actions: readonly string[] })[] = [
  {
    kind: "XCPD_DISCOVERY_REQUEST",
    transaction: "ITI-55",
    element: '<PRPA_IN201305UV02 xmlns="urn:hl7-org:v3"/>',
    actions: [
      "urn:hl7-org:v3:PRPA_IN201305UV02:CrossGatewayPatientDiscovery",
      "urn:hl7-org:v3:PRPA_IN201305UV02:Deferred:CrossGatewayPatientDiscovery",
    ],
  },
  {
    kind: "XCPD_DISCOVERY_RESPONSE",
    transaction: "ITI-55",
    element: '<v3:PRPA_IN201306UV02 xmlns:v3="urn:hl7-org:v3"/>',
    actions: [
      "urn:hl7-org:v3:PRPA_IN201306UV02:CrossGatewayPatientDiscovery",
      "urn:hl7-org:v3:PRPA_IN201306UV02:Deferred:CrossGatewayPatientDiscovery",
    ],
  },
  {
    kind: "XCPD_ACKNOWLEDGEMENT",
    transaction: "ITI-55",
    element: '<MCCI_IN000002UV01 xmlns="urn:hl7-org:v3"/>',
    actions: ["urn:hl7-org:v3:MCCI_IN000002UV01"],
  },
  {
    kind: "XCA_QUERY_REQUEST",
    transaction: "ITI-38",
    element: queryRequest(),
    actions: ["urn:ihe:iti:2007:CrossGatewayQuery"],
  },
  {
    kind: "XCA_QUERY_RESPONSE",
    transaction: "ITI-38",
    element: '<AdhocQueryResponse xmlns="urn:oasis:names:tc:ebxml-regrep:xsd:query:3.0"/>',
    actions: ["urn:ihe:iti:2007:CrossGatewayQueryResponse"],
  },
  {
    kind: "XCA_RETRIEVE_REQUEST",
    transaction: "ITI-39",
    element: '<RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/>',
    actions: ["urn:ihe:iti:2007:CrossGatewayRetrieve"],
  },
  {
    kind: "XCA_RETRIEVE_RESPONSE",
    transaction: "ITI-39",
    element: '<xds:RetrieveDocumentSetResponse xmlns:xds="urn:ihe:iti:xds-b:2007"/>',
    actions: ["urn:ihe:iti:2007:CrossGatewayRetrieveResponse"],
  },
  {
    kind: "XDR_PROVIDE_REQUEST",
    transaction: "ITI-41",
    element: '<ProvideAndRegisterDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/>',
    actions: ["urn:ihe:iti:2007:ProvideAndRegisterDocumentSet-b"],
  },
  {
    kind: "XDR_PROVIDE_RESPONSE",
    transaction: "ITI-41",
    element: '<rs:RegistryResponse xmlns:rs="urn:oasis:names:tc:ebxml-regrep:xsd:rs:3.0"/>',
    actions: ["urn:ihe:iti:2007:ProvideAndRegisterDocumentSet-bResponse"],
  },
];

describe("recognizing the message", () => {
  it("covers every kind in the registry", () => {
    expect(MESSAGES.map((message) => message.kind).sort()).toEqual(
      Object.values(IHE_MESSAGE_KINDS).sort(),
    );
  });

  for (const { kind, transaction, element, actions } of MESSAGES) {
    it(`recognizes ${kind} under each of its actions, with no warning`, () => {
      for (const action of actions) {
        const document = parseIhe(envelope({ action, body: element }));
        expect(document.message, action).toEqual({ kind, transaction });
        expect(document.warnings, action).toEqual([]);
        expect(document.soap?.action).toBe(action);
      }
    });
  }

  it("does not recognize a message by its local name in another namespace", () => {
    const document = parseIhe(envelope({ body: '<AdhocQueryRequest xmlns="urn:example:x"/>' }));
    expect(document).not.toHaveProperty("message");
    expect(document.payload?.localName).toBe("AdhocQueryRequest");
    expect(document.warnings).toMatchObject([
      {
        code: "IHE_UNKNOWN_MESSAGE",
        message: "The payload is not a message this release recognizes.",
      },
    ]);
  });

  it("warns on an unknown message at its element", () => {
    const raw = envelope({ body: "<unknown/>" });
    expect(parseIhe(raw).warnings[0]?.position.offset).toBe(raw.indexOf("<unknown/>"));
  });
});

describe("the WS-Addressing action", () => {
  it("is kept as written, and matched with the white space at its ends trimmed", () => {
    const action = "\n  urn:ihe:iti:2007:CrossGatewayQuery\t";
    const document = parseIhe(envelope({ action }));
    expect(document.soap?.action).toBe(action);
    expect(document.warnings).toEqual([]);
  });

  it("is read from its text and CDATA, past a comment", () => {
    const action = "urn:ihe:iti:2007:<!--x--><![CDATA[CrossGatewayQuery]]>";
    const document = parseIhe(envelope({ action }));
    expect(document.soap?.action).toBe("urn:ihe:iti:2007:CrossGatewayQuery");
    expect(document.warnings).toEqual([]);
  });

  it("warns at the action when it does not match the message", () => {
    const raw = envelope({ action: "urn:ihe:iti:2007:CrossGatewayRetrieve" });
    const [warning] = parseIhe(raw).warnings;
    expect(warning).toMatchObject({
      code: "IHE_ACTION_MISMATCH",
      message: "The WS-Addressing action does not match the message in the body.",
      position: { offset: raw.indexOf("<a:Action") },
    });
    expect(parseIhe(raw).message?.kind).toBe("XCA_QUERY_REQUEST");
  });

  it("warns when the header carries no action, at the header", () => {
    const raw = envelope({ header: "<a:MessageID>urn:uuid:x</a:MessageID>" });
    const document = parseIhe(raw);
    expect(document.soap).not.toHaveProperty("action");
    expect(document.warnings).toMatchObject([
      {
        code: "IHE_MISSING_ACTION",
        message: "The SOAP header carries no WS-Addressing action.",
        position: { offset: raw.indexOf("<s:Header") },
      },
    ]);
  });

  it("warns when there is no header, at the envelope", () => {
    const document = parseIhe(envelope({ header: null }));
    expect(document.soap).not.toHaveProperty("header");
    expect(document.warnings).toMatchObject([
      { code: "IHE_MISSING_ACTION", position: { offset: 0 } },
    ]);
  });

  it("reads only an Action in the WS-Addressing namespace", () => {
    const raw = envelope({
      header: '<Action xmlns="urn:example:x">urn:ihe:iti:2007:CrossGatewayQuery</Action>',
    });
    expect(codes(raw)).toEqual(["IHE_MISSING_ACTION"]);
  });
});

describe("the envelope", () => {
  it("records the version, header and body of a SOAP 1.2 envelope", () => {
    const document = parseIhe(envelope());
    expect(document.soap?.version).toBe("1.2");
    expect(document.soap?.header?.localName).toBe("Header");
    expect(document.soap?.body?.localName).toBe("Body");
    expect(document.payload).toBe(document.soap?.body?.children[0]);
  });

  it("warns on a SOAP 1.1 envelope, and reads it", () => {
    const document = parseIhe(envelope({ namespace: SOAP_11 }));
    expect(document.soap?.version).toBe("1.1");
    expect(document.message?.kind).toBe("XCA_QUERY_REQUEST");
    expect(document.warnings).toMatchObject([
      {
        code: "IHE_SOAP_11_ENVELOPE",
        message: "The envelope is SOAP 1.1; IHE requires SOAP 1.2.",
        position: { offset: 0 },
      },
    ]);
  });

  it("reads a root in the SOAP namespace that is not named Envelope as no envelope", () => {
    const document = parseIhe(`<s:Body xmlns:s="http://www.w3.org/2003/05/soap-envelope"/>`);
    expect(document).not.toHaveProperty("soap");
    expect(document.warnings[0]?.code).toBe("IHE_NOT_SOAP_ENVELOPE");
  });

  it("does not read a Header or Body in another namespace", () => {
    const raw =
      '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><Header/><Body/></s:Envelope>';
    expect(codes(raw)).toEqual(["IHE_MISSING_ACTION", "IHE_MISSING_BODY"]);
  });

  it("warns on an envelope with no body", () => {
    const document = parseIhe(envelope({ body: null }));
    expect(document.soap).not.toHaveProperty("body");
    expect(document).not.toHaveProperty("payload");
    expect(document.warnings).toMatchObject([
      {
        code: "IHE_MISSING_BODY",
        message: "The SOAP envelope has no body.",
        position: { offset: 0 },
      },
    ]);
  });

  it("warns on a body that holds no element, at the body", () => {
    const raw = envelope({ body: " <!--none--> " });
    const document = parseIhe(raw);
    expect(document).not.toHaveProperty("payload");
    expect(document).not.toHaveProperty("message");
    expect(document.warnings).toMatchObject([
      {
        code: "IHE_EMPTY_BODY",
        message: "The SOAP body holds no element.",
        position: { offset: raw.indexOf("<s:Body") },
      },
    ]);
  });

  it("warns on a body that holds two elements, at the second, and reads the first", () => {
    const raw = envelope({ body: `${queryRequest()}<extra/>` });
    const document = parseIhe(raw);
    expect(document.message?.kind).toBe("XCA_QUERY_REQUEST");
    expect(document.warnings).toMatchObject([
      {
        code: "IHE_EXTRA_BODY_ELEMENT",
        message: "The SOAP body holds more than one element; the first was read.",
        position: { offset: raw.indexOf("<extra/>") },
      },
    ]);
  });

  it("reads a root that is not an envelope as the payload, with a warning", () => {
    for (const root of [
      '<RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/>',
      '<x:Envelope xmlns:x="urn:example:x"><RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/></x:Envelope>',
    ]) {
      const document = parseIhe(root);
      expect(document).not.toHaveProperty("soap");
      expect(document.payload).toBe(document.root);
      expect(document.warnings[0]).toMatchObject({
        code: "IHE_NOT_SOAP_ENVELOPE",
        message: "The root element is not a SOAP envelope; it was read as the payload.",
        position: { offset: 0 },
      });
    }
    expect(
      parseIhe('<RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/>').message?.kind,
    ).toBe("XCA_RETRIEVE_REQUEST");
  });
});
