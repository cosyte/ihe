import type { IheWarning } from "../parser/warnings.js";

import type { IheMessage } from "./messages.js";
import type { IheElement, IheNode } from "./node.js";

/**
 * The SOAP envelope a message travels in, when the root element is one.
 *
 * `header`, `body` and `payload` are the elements in the document tree, not copies.
 *
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const { soap } = parseIhe(
 *   '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Body/></s:Envelope>',
 * );
 * soap?.version; // => "1.2"
 * ```
 */
export interface IheSoap {
  /** The SOAP version the envelope's namespace names. IHE requires 1.2. */
  readonly version: "1.1" | "1.2";
  /** The first `Header` child of the envelope, if there is one. */
  readonly header?: IheElement;
  /** The first `Body` child of the envelope, if there is one. */
  readonly body?: IheElement;
  /**
   * The text of the first WS-Addressing `Action` in the header, decoded and kept as written, white
   * space included. Absent when the header has no `Action`.
   */
  readonly action?: string;
}

/**
 * A parsed IHE message: the XML tree as written, the SOAP envelope read from it, what the message
 * was recognized as, and the warnings the lenient parse recorded. Deep-frozen: nothing in it can
 * be changed in place.
 *
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const document = parseIhe(
 *   '<RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/>',
 * );
 * document.message?.kind; // => "XCA_RETRIEVE_REQUEST"
 * document.warnings.map((warning) => warning.code); // => ["IHE_NOT_SOAP_ENVELOPE"]
 * ```
 */
export interface IheDocument {
  /** Whether the text began with a byte order mark, which the tree does not hold. */
  readonly byteOrderMark: boolean;
  /** The nodes before the root element, the XML declaration included, in document order. */
  readonly prolog: readonly IheNode[];
  /** The root element. */
  readonly root: IheElement;
  /** The nodes after the root element, in document order. */
  readonly epilog: readonly IheNode[];
  /** The SOAP envelope, when the root element is one. */
  readonly soap?: IheSoap;
  /**
   * The element that carries the message: the first element in the SOAP body, or the root when
   * the root is not an envelope. Absent when the body holds no element or the envelope no body.
   */
  readonly payload?: IheElement;
  /** What the payload was recognized as. Absent when it is no message this release knows. */
  readonly message?: IheMessage;
  /** What the lenient parse tolerated, in the order it was found. */
  readonly warnings: readonly IheWarning[];
}
