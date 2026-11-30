/**
 * An attribute of an element, with its name split and resolved and its value decoded.
 *
 * `value` is the value as XML reads it: references resolved, and each tab, line feed and carriage
 * return written literally read as a space. A reference the parser cannot resolve is kept in
 * `value` as written, with a warning. The element's `openTag` keeps the attribute as written.
 *
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const [attribute] = parseIhe('<item code="A&amp;B"/>').root.attributes;
 * attribute?.name; // => "code"
 * attribute?.value; // => "A&B"
 * ```
 */
export interface IheAttribute {
  /** The qualified name as written, such as `soap:mustUnderstand`. */
  readonly name: string;
  /** The prefix, when the name has one. */
  readonly prefix?: string;
  /** The name without its prefix. */
  readonly localName: string;
  /**
   * The namespace the prefix is bound to. Absent for a name without a prefix, which XML puts in no
   * namespace, and for a prefix nothing declares.
   */
  readonly namespace?: string;
  /** The value, decoded. */
  readonly value: string;
}

/**
 * An element: its names, its attributes, its children, and its tags as written.
 *
 * The names are the message's own text, kept as written: read them as data, never as a label that
 * is safe to log. `openTag` and `closeTag` keep the markup byte for byte, so the serializer writes
 * back exactly what was read; `closeTag` is absent for an element written as one empty tag
 * (`<item/>`).
 *
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const { root } = parseIhe('<a:item xmlns:a="urn:example:a">text</a:item>');
 * root.localName; // => "item"
 * root.namespace; // => "urn:example:a"
 * root.closeTag; // => "</a:item>"
 * ```
 */
export interface IheElement {
  /** Marks the node as an element. */
  readonly type: "element";
  /** The qualified name as written, such as `soap:Envelope`. */
  readonly name: string;
  /** The prefix, when the name has one. */
  readonly prefix?: string;
  /** The name without its prefix. */
  readonly localName: string;
  /** The namespace the element is in. Absent when it is in none, or its prefix is not declared. */
  readonly namespace?: string;
  /** The attributes, in the order they are written, namespace declarations included. */
  readonly attributes: readonly IheAttribute[];
  /** The child nodes, in document order. */
  readonly children: readonly IheNode[];
  /** The start tag as written, from `<` to `>`, or the whole empty-element tag. */
  readonly openTag: string;
  /** The end tag as written. Absent for an element written as one empty tag. */
  readonly closeTag?: string;
}

/**
 * Character data between markup.
 *
 * `value` is the text as XML reads it: references resolved, and each carriage return, alone or
 * before a line feed, read as one line feed. A reference the parser cannot resolve is kept in
 * `value` as written, with a warning. `raw` is the text as written.
 *
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const [text] = parseIhe("<note>1 &lt; 2</note>").root.children;
 * text?.type === "text" && text.value; // => "1 < 2"
 * ```
 */
export interface IheText {
  /** Marks the node as text. */
  readonly type: "text";
  /** The text, decoded. */
  readonly value: string;
  /** The text as written. */
  readonly raw: string;
}

/**
 * A CDATA section. `value` is its content with line ends read as XML reads them; `raw` is the
 * whole section as written, `<![CDATA[` and `]]>` included.
 *
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const [section] = parseIhe("<note><![CDATA[1 < 2]]></note>").root.children;
 * section?.type === "cdata" && section.value; // => "1 < 2"
 * ```
 */
export interface IheCData {
  /** Marks the node as a CDATA section. */
  readonly type: "cdata";
  /** The section's content. */
  readonly value: string;
  /** The section as written. */
  readonly raw: string;
}

/**
 * A comment. `value` is the text between `<!--` and `-->`, as written.
 *
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const [comment] = parseIhe("<note><!-- synthetic --></note>").root.children;
 * comment?.type === "comment" && comment.value; // => " synthetic "
 * ```
 */
export interface IheComment {
  /** Marks the node as a comment. */
  readonly type: "comment";
  /** The comment's text. */
  readonly value: string;
}

/**
 * A processing instruction, the XML declaration included: its target, its data, and its markup
 * as written. `data` is what follows the target and the white space after it.
 *
 * @example
 * ```ts
 * import { parseIhe } from "@cosyte/ihe";
 *
 * const [declaration] = parseIhe('<?xml version="1.0"?><note/>').prolog;
 * declaration?.type === "processing-instruction" && declaration.target; // => "xml"
 * ```
 */
export interface IheProcessingInstruction {
  /** Marks the node as a processing instruction. */
  readonly type: "processing-instruction";
  /** The target, such as `xml` for the XML declaration. */
  readonly target: string;
  /** The data after the target. */
  readonly data: string;
  /** The instruction as written, from `<?` to `?>`. */
  readonly raw: string;
}

/**
 * Any node of a parsed message. Narrow on `type`.
 *
 * @example
 * ```ts
 * import { parseIhe, type IheNode } from "@cosyte/ihe";
 *
 * const kinds = parseIhe("<a>x<b/><!--c--></a>").root.children.map((node: IheNode) => node.type);
 * kinds; // => ["text", "element", "comment"]
 * ```
 */
export type IheNode = IheElement | IheText | IheCData | IheComment | IheProcessingInstruction;
