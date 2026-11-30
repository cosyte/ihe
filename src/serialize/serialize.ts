import type { IheDocument } from "../model/document.js";
import type { IheElement, IheNode } from "../model/node.js";

/**
 * Options for {@link serializeIhe}.
 *
 * @example
 * ```ts
 * import type { IheSerializeOptions } from "@cosyte/ihe";
 *
 * const options: IheSerializeOptions = { normalize: true };
 * ```
 */
export interface IheSerializeOptions {
  /**
   * Write the normal form rather than what was read: tags rewritten from their names and decoded
   * attribute values, an element with no children written as one empty tag, text and values
   * escaped afresh, white space outside the root element and the byte order mark dropped. Default
   * `false`.
   */
  readonly normalize?: boolean;
}

/** Escape text content, so it reads back as the same value. */
function escapeText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\r", "&#13;");
}

/** Escape an attribute value for double quotes, so it reads back as the same value. */
function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;")
    .replaceAll("\t", "&#9;")
    .replaceAll("\n", "&#10;")
    .replaceAll("\r", "&#13;");
}

/** A node as it was read. */
function faithful(node: IheNode): string {
  switch (node.type) {
    case "element":
      return node.openTag + node.children.map(faithful).join("") + (node.closeTag ?? "");
    case "text":
    case "cdata":
    case "processing-instruction":
      return node.raw;
    case "comment":
      return `<!--${node.value}-->`;
  }
}

/** An element in the normal form. */
function normalElement(element: IheElement): string {
  const attributes = element.attributes
    .map((attribute) => ` ${attribute.name}="${escapeAttribute(attribute.value)}"`)
    .join("");
  if (element.children.length === 0) return `<${element.name}${attributes}/>`;
  const content = element.children.map(normal).join("");
  return `<${element.name}${attributes}>${content}</${element.name}>`;
}

/** A node in the normal form. */
function normal(node: IheNode): string {
  switch (node.type) {
    case "element":
      return normalElement(node);
    case "text":
      return escapeText(node.value);
    case "cdata":
      return `<![CDATA[${node.value}]]>`;
    case "processing-instruction":
      return node.data === "" ? `<?${node.target}?>` : `<?${node.target} ${node.data}?>`;
    case "comment":
      return `<!--${node.value}-->`;
  }
}

/** The nodes outside the root, in the normal form: white space dropped. */
function normalOutside(nodes: readonly IheNode[]): string {
  return nodes
    .filter((node) => node.type !== "text")
    .map(normal)
    .join("");
}

/**
 * Serialize a document. By default the output is what was read: a parsed message serializes back
 * to the same text. `normalize: true` writes the normal form instead.
 *
 * @param document - The document to write.
 * @param options - Whether to write the normal form.
 * @returns The message text.
 * @example
 * ```ts
 * import { parseIhe, serializeIhe } from "@cosyte/ihe";
 *
 * const raw = "<note  kind='a'>\r\n  A &amp; B<empty></empty></note>\n";
 * serializeIhe(parseIhe(raw)) === raw; // => true
 * serializeIhe(parseIhe(raw), { normalize: true }); // => '<note kind="a">\n  A &amp; B<empty/></note>'
 * ```
 */
export function serializeIhe(document: IheDocument, options: IheSerializeOptions = {}): string {
  if (options.normalize === true) {
    return normalOutside(document.prolog) + normal(document.root) + normalOutside(document.epilog);
  }
  const nodes = [...document.prolog, document.root, ...document.epilog];
  return (document.byteOrderMark ? "\u{feff}" : "") + nodes.map(faithful).join("");
}
