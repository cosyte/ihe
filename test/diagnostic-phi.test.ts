import { assertNoDiagnosticPhiLeak } from "@cosyte/test-utils";
import { describe, it } from "vitest";

import { parseIhe, type IheDocument } from "../src/index.js";

import { SOAP_11, envelope, queryRequest } from "./helpers/messages.js";

/** The text as UTF-8 bytes, for the one refusal only a byte input can reach. */
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

// No warning or error carries a value from the payload. Each slot plants a marker where a sender
// controls the bytes and names the code it must reach, so a slot that never reaches its branch
// fails rather than passing on clean input.
describe("no value from the payload in a diagnostic or a structural name", () => {
  it("withholds every planted marker", () => {
    assertNoDiagnosticPhiLeak<string | Uint8Array, IheDocument>({
      slots: [
        {
          name: "text around a bare ampersand",
          plant: (m) => `<note>${m} & ${m}</note>`,
          expectCode: "IHE_BARE_AMPERSAND",
        },
        {
          name: "the name in an unresolved reference",
          plant: (m) => `<note>&${m};</note>`,
          expectCode: "IHE_UNRESOLVED_REFERENCE",
        },
        {
          name: "an attribute value holding a less-than sign",
          plant: (m) => `<note a="${m}<${m}"/>`,
          expectCode: "IHE_LESS_THAN_IN_ATTRIBUTE",
        },
        {
          name: "an undeclared element prefix",
          plant: (m) => `<${m}:note/>`,
          expectCode: "IHE_UNDECLARED_PREFIX",
        },
        {
          name: "an undeclared attribute prefix",
          plant: (m) => `<note ${m}:a="1"/>`,
          expectCode: "IHE_UNDECLARED_PREFIX",
        },
        {
          name: "the instruction before a misplaced declaration",
          plant: (m) => `<?${m} ${m}?><?xml version="1.0"?><note/>`,
          expectCode: "IHE_MISPLACED_DECLARATION",
        },
        {
          name: "the namespace of a root that is not an envelope",
          plant: (m) => `<Envelope xmlns="urn:${m}"/>`,
          expectCode: "IHE_NOT_SOAP_ENVELOPE",
        },
        {
          name: "the content of a SOAP 1.1 message",
          plant: (m) => envelope({ namespace: SOAP_11, body: queryRequest(m) }),
          expectCode: "IHE_SOAP_11_ENVELOPE",
        },
        {
          name: "the action of an envelope with no body",
          plant: (m) => envelope({ action: m, body: null }),
          expectCode: "IHE_MISSING_BODY",
        },
        {
          name: "the text of a body that holds no element",
          plant: (m) => envelope({ body: m }),
          expectCode: "IHE_EMPTY_BODY",
        },
        {
          name: "the name of a second body element",
          plant: (m) => envelope({ body: `${queryRequest()}<${m}/>` }),
          expectCode: "IHE_EXTRA_BODY_ELEMENT",
        },
        {
          name: "a header element that is not an action",
          plant: (m) => envelope({ header: `<${m}>${m}</${m}>` }),
          expectCode: "IHE_MISSING_ACTION",
        },
        {
          name: "the action text",
          plant: (m) => envelope({ action: m }),
          expectCode: "IHE_ACTION_MISMATCH",
        },
        {
          name: "the name of the payload element",
          plant: (m) => envelope({ body: `<${m} ${m}="${m}"/>` }),
          expectCode: "IHE_UNKNOWN_MESSAGE",
        },
        {
          name: "the namespace of the payload element",
          plant: (m) => envelope({ body: `<AdhocQueryRequest xmlns="urn:${m}"/>` }),
          expectCode: "IHE_UNKNOWN_MESSAGE",
        },
        {
          name: "the encoding a byte payload declares",
          plant: (m) => bytes(`<?xml version="1.0" encoding="${m}"?><note/>`),
          expectCode: "IHE_UNSUPPORTED_ENCODING",
        },
        {
          name: "markup that cannot be read",
          plant: (m) => `<note ${m}>`,
          expectCode: "IHE_MALFORMED_MARKUP",
        },
        {
          name: "a document type declaration",
          plant: (m) => `<!DOCTYPE ${m}><note/>`,
          expectCode: "IHE_DOCTYPE_REFUSED",
        },
        {
          name: "an end tag that closes the wrong element",
          plant: (m) => `<note>${m}</${m}>`,
          expectCode: "IHE_MISMATCHED_END_TAG",
        },
        {
          name: "an element left open",
          plant: (m) => `<${m} a="${m}">${m}`,
          expectCode: "IHE_UNCLOSED_ELEMENT",
        },
        {
          name: "a comment in a payload with no element",
          plant: (m) => `<!--${m}-->`,
          expectCode: "IHE_NO_ROOT_ELEMENT",
        },
        {
          name: "text outside the root",
          plant: (m) => `${m}<note/>`,
          expectCode: "IHE_CONTENT_OUTSIDE_ROOT",
        },
        {
          name: "an attribute named twice",
          plant: (m) => `<note ${m}="${m}" ${m}="${m}"/>`,
          expectCode: "IHE_DUPLICATE_ATTRIBUTE",
        },
        {
          name: "the names of elements nested too deep",
          plant: (m) => `<${m}>${"<a>".repeat(256)}`,
          expectCode: "IHE_DEPTH_LIMIT",
        },
      ],
      parse: (raw) => parseIhe(raw),
      parseStrict: (raw) => parseIhe(raw, { strict: true }),
      getDiagnostics: (document) => document.warnings,
      // The structural names this library derives are the message's kind and transaction and the
      // SOAP version, each from a fixed list. The element and attribute names in the tree are the
      // message's own text, kept as written so it can be written back; they are data.
      getModelIdentifiers: (document) => {
        const names: (string | undefined)[] = [
          document.message?.kind,
          document.message?.transaction,
          document.soap?.version,
        ];
        return names.filter((name): name is string => name !== undefined);
      },
    });
  });
});
