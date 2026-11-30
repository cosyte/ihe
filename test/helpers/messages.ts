/**
 * Synthetic IHE messages for the tests. Every value in them is invented: element content is short
 * runs of letters and digits, and no message carries anything shaped like a person's details.
 */

export const SOAP_12 = "http://www.w3.org/2003/05/soap-envelope";
export const SOAP_11 = "http://schemas.xmlsoap.org/soap/envelope/";
export const WS_ADDRESSING = "http://www.w3.org/2005/08/addressing";

/** What an envelope is built from. */
export interface EnvelopeParts {
  /** The envelope namespace. Default SOAP 1.2. */
  readonly namespace?: string;
  /** The header's content. Default an `Action` holding `action`. */
  readonly header?: string | null;
  /** The action text. Default the Cross Gateway Query request's. */
  readonly action?: string;
  /** The body's content, or `null` for no body. Default a Cross Gateway Query request. */
  readonly body?: string | null;
}

/** The Cross Gateway Query request element, holding `content`. */
export function queryRequest(content = ""): string {
  return `<query:AdhocQueryRequest xmlns:query="urn:oasis:names:tc:ebxml-regrep:xsd:query:3.0">${content}</query:AdhocQueryRequest>`;
}

/** A SOAP envelope around a message, on one line. */
export function envelope(parts: EnvelopeParts = {}): string {
  const action = parts.action ?? "urn:ihe:iti:2007:CrossGatewayQuery";
  const header =
    parts.header === null
      ? ""
      : `<s:Header>${parts.header ?? `<a:Action s:mustUnderstand="true">${action}</a:Action>`}</s:Header>`;
  const body = parts.body === null ? "" : `<s:Body>${parts.body ?? queryRequest()}</s:Body>`;
  return (
    `<s:Envelope xmlns:s="${parts.namespace ?? SOAP_12}" xmlns:a="${WS_ADDRESSING}">` +
    `${header}${body}</s:Envelope>`
  );
}

/** The error a call throws, or a failure when it throws none. */
export function thrown(call: () => unknown): unknown {
  try {
    call();
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to throw");
}
