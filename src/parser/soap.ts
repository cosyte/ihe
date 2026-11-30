import type { IheSoap } from "../model/document.js";
import { findMessage, type IheMessage } from "../model/messages.js";
import type { IheElement } from "../model/node.js";

import type { IheWarningCode } from "./warnings.js";

/** The SOAP 1.2 envelope namespace, which IHE requires. */
// Stryker disable all: module constants, evaluated once when the test runner loads the module, so a mutant of them is never live; test/soap.test.ts pins each namespace and the trimmed action
const SOAP_12 = "http://www.w3.org/2003/05/soap-envelope";

/** The SOAP 1.1 envelope namespace. */
const SOAP_11 = "http://schemas.xmlsoap.org/soap/envelope/";

/** The WS-Addressing namespace (Appendix V, Table V.2.4-1). */
const WS_ADDRESSING = "http://www.w3.org/2005/08/addressing";

/** XML white space at either end of a value. */
const EDGE_WHITE_SPACE = /^[ \t\r\n]+|[ \t\r\n]+$/g;
// Stryker restore all

/**
 * What the envelope analysis found.
 *
 * @internal
 */
export interface EnvelopeReading {
  readonly soap?: IheSoap;
  readonly payload?: IheElement;
  readonly message?: IheMessage;
}

/** The element children of an element. */
function elementChildren(element: IheElement): IheElement[] {
  return element.children.filter((node): node is IheElement => node.type === "element");
}

/** The first child element with this namespace and local name. */
function child(element: IheElement, namespace: string, localName: string): IheElement | undefined {
  return elementChildren(element).find(
    (candidate) => candidate.namespace === namespace && candidate.localName === localName,
  );
}

/** The text an element holds directly, from its text and CDATA children. */
function textOf(element: IheElement): string {
  return element.children
    .map((node) => (node.type === "text" || node.type === "cdata" ? node.value : ""))
    .join("");
}

/**
 * Read the SOAP envelope around a message, find the element that carries it, and recognize it.
 *
 * @internal
 * @param root - The root element.
 * @param offsetOf - Where an element's start tag begins.
 * @param warn - Records a warning at an offset.
 * @returns The envelope, the payload, and the recognized message.
 * @example
 * ```ts no-run an internal helper the package does not export
 * readEnvelope(root, offsetOf, warn).message?.kind; // => "XCA_QUERY_REQUEST"
 * ```
 */
export function readEnvelope(
  root: IheElement,
  offsetOf: (element: IheElement) => number,
  warn: (code: IheWarningCode, offset: number) => void,
): EnvelopeReading {
  const version =
    root.localName !== "Envelope"
      ? undefined
      : root.namespace === SOAP_12
        ? "1.2"
        : root.namespace === SOAP_11
          ? "1.1"
          : undefined;

  if (version === undefined) {
    warn("IHE_NOT_SOAP_ENVELOPE", offsetOf(root));
    return recognize(root, undefined, offsetOf, warn);
  }

  if (version === "1.1") warn("IHE_SOAP_11_ENVELOPE", offsetOf(root));
  const namespace = version === "1.2" ? SOAP_12 : SOAP_11;
  const header = child(root, namespace, "Header");
  const body = child(root, namespace, "Body");
  const actionElement = header === undefined ? undefined : child(header, WS_ADDRESSING, "Action");
  const action = actionElement === undefined ? undefined : textOf(actionElement);
  const soap: IheSoap = {
    version,
    ...(header === undefined ? {} : { header }),
    ...(body === undefined ? {} : { body }),
    ...(action === undefined ? {} : { action }),
  };

  if (actionElement === undefined) warn("IHE_MISSING_ACTION", offsetOf(header ?? root));
  if (body === undefined) {
    warn("IHE_MISSING_BODY", offsetOf(root));
    return { soap };
  }
  const [payload, extra] = elementChildren(body);
  if (payload === undefined) {
    warn("IHE_EMPTY_BODY", offsetOf(body));
    return { soap };
  }
  if (extra !== undefined) warn("IHE_EXTRA_BODY_ELEMENT", offsetOf(extra));
  return { soap, ...recognize(payload, actionElement, offsetOf, warn) };
}

/** Recognize the payload, and hold the action to the one its transaction gives it. */
function recognize(
  payload: IheElement,
  actionElement: IheElement | undefined,
  offsetOf: (element: IheElement) => number,
  warn: (code: IheWarningCode, offset: number) => void,
): EnvelopeReading {
  const definition = findMessage(payload.namespace, payload.localName);
  if (definition === undefined) {
    warn("IHE_UNKNOWN_MESSAGE", offsetOf(payload));
    return { payload };
  }
  // `wsa:Action` is an `xs:anyURI`, whose white space XML Schema collapses: a sender that wraps
  // the value in white space has sent the same action, so the comparison trims it and the model
  // keeps the text as written.
  if (
    actionElement !== undefined &&
    !definition.actions.includes(textOf(actionElement).replace(EDGE_WHITE_SPACE, ""))
  ) {
    warn("IHE_ACTION_MISMATCH", offsetOf(actionElement));
  }
  return { payload, message: { kind: definition.kind, transaction: definition.transaction } };
}
