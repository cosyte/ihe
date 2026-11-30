import type { IheFatalCode } from "../errors.js";
import type {
  IheAttribute,
  IheCData,
  IheComment,
  IheElement,
  IheNode,
  IheProcessingInstruction,
  IheText,
} from "../model/node.js";

import type { IheWarningCode } from "./warnings.js";

/**
 * The deepest nesting of elements the reader accepts. Deeper input is refused rather than read,
 * since a hostile sender can nest without end and everything after the read walks the tree.
 *
 * @internal
 * @example
 * ```ts no-run an internal constant the package does not export
 * MAX_DEPTH; // => 256
 * ```
 */
export const MAX_DEPTH = 256;

/** The namespace the `xml` prefix is bound to in every document. */
// Stryker disable all: module constants, evaluated once when the test runner loads the module, so a mutant of them is never live; test/xml.test.ts pins each namespace, name, reference and white space rule
const XML_NS = "http://www.w3.org/XML/1998/namespace";

/** The namespace of namespace declarations, `xmlns` and `xmlns:<prefix>`. */
const XMLNS_NS = "http://www.w3.org/2000/xmlns/";

/**
 * One part of a qualified name. ASCII names follow XML's rule exactly; every character from
 * U+00B7 up is accepted as a name character, which is wider than XML's own ranges.
 */
const NCNAME = "[A-Za-z_\\u00C0-\\uFFFF][A-Za-z0-9._\\-\\u00B7-\\uFFFF]*";

/** A qualified name: a local name, or a prefix and a local name. */
const QNAME = new RegExp(`(${NCNAME})(?::(${NCNAME}))?`, "y");

/** A reference: decimal or hexadecimal character, or a named entity. */
const REFERENCE = new RegExp(`&(?:#([0-9]+)|#x([0-9A-Fa-f]+)|(${NCNAME}(?::${NCNAME})?));`, "y");

/** The five entities XML predefines. */
const PREDEFINED: ReadonlyMap<string, string> = new Map([
  ["lt", "<"],
  ["gt", ">"],
  ["amp", "&"],
  ["apos", "'"],
  ["quot", '"'],
]);

/** XML white space. */
const WHITE_SPACE = /[ \t\r\n]*/y;

/** The first character that is not XML white space. */
const NOT_WHITE_SPACE = /[^ \t\r\n]/;
// Stryker restore all

/** How the reader reports a deviation and refuses input. */
export interface ReadContext {
  /** Record a warning at an offset into the text. */
  readonly warn: (code: IheWarningCode, offset: number) => void;
  /** Throw the fatal error for a code at an offset into the text. */
  readonly fail: (code: IheFatalCode, offset: number) => never;
}

/**
 * The tree the reader builds, and where each element's start tag begins.
 *
 * @internal
 */
export interface XmlTree {
  readonly prolog: readonly IheNode[];
  readonly root: IheElement;
  readonly epilog: readonly IheNode[];
  readonly offsets: ReadonlyMap<IheElement, number>;
  /** The first XML declaration, wherever it is, with the offset of its `<?`. */
  readonly declaration: { readonly data: string; readonly offset: number } | undefined;
}

/** An element still being read: its children grow and its end tag is set when it closes. */
type Building = { -readonly [K in keyof IheElement]: IheElement[K] } & { children: IheNode[] };

/** An open element, with the namespace bindings in scope inside it. */
interface Open {
  readonly element: Building;
  readonly scope: ReadonlyMap<string, string | undefined>;
}

/** An attribute as read from the tag, before its prefix is resolved. */
interface RawAttribute {
  readonly name: string;
  readonly prefix: string | undefined;
  readonly localName: string;
  readonly offset: number;
  readonly value: string;
}

/** Whether a code point is a character XML 1.0 allows. */
function isXmlChar(codePoint: number): boolean {
  return (
    codePoint === 0x9 ||
    codePoint === 0xa ||
    codePoint === 0xd ||
    (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
    (codePoint >= 0x10000 && codePoint <= 0x10ffff)
  );
}

/** The character a reference names, or `undefined` when XML does not define it. */
function resolveReference(match: RegExpExecArray): string | undefined {
  const [, decimal, hexadecimal, name] = match;
  if (name !== undefined) return PREDEFINED.get(name);
  const codePoint =
    decimal === undefined ? Number.parseInt(String(hexadecimal), 16) : Number.parseInt(decimal, 10);
  return isXmlChar(codePoint) ? String.fromCodePoint(codePoint) : undefined;
}

/** Text written literally in content: each carriage return, alone or before a line feed, is one line feed. */
function contentLiteral(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

/** Text written literally in an attribute value: each line end and tab is one space. */
function attributeLiteral(text: string): string {
  return text.replace(/\r\n|[\t\n\r]/g, " ");
}

/**
 * Read an XML text into a tree, keeping every piece of markup as written. It throws through
 * `context.fail` on input it cannot turn into a tree, and reports what it tolerates through
 * `context.warn`.
 *
 * @internal
 * @param text - The text, without a byte order mark.
 * @param context - Where warnings go, and how a refusal is thrown.
 * @returns The tree.
 * @example
 * ```ts no-run an internal helper the package does not export
 * readTree("<a/>", context).root.name; // => "a"
 * ```
 */
export function readTree(text: string, context: ReadContext): XmlTree {
  const prolog: IheNode[] = [];
  const epilog: IheNode[] = [];
  const offsets = new Map<IheElement, number>();
  const stack: Open[] = [];
  let root: IheElement | undefined;
  let declaration: { data: string; offset: number } | undefined;
  const initialScope: ReadonlyMap<string, string | undefined> = new Map([["xml", XML_NS]]);

  const container = (): IheNode[] =>
    stack.at(-1)?.element.children ?? (root === undefined ? prolog : epilog);

  /** Decode a run of text or an attribute value, warning at each reference it cannot resolve. */
  const decode = (raw: string, base: number, attribute: boolean): string => {
    const literal = attribute ? attributeLiteral : contentLiteral;
    let out = "";
    let from = 0;
    for (let at = raw.indexOf("&"); at !== -1; at = raw.indexOf("&", from)) {
      out += literal(raw.slice(from, at));
      REFERENCE.lastIndex = at;
      const match = REFERENCE.exec(raw);
      if (match === null) {
        context.warn("IHE_BARE_AMPERSAND", base + at);
        out += "&";
        from = at + 1;
        continue;
      }
      const resolved = resolveReference(match);
      if (resolved === undefined) context.warn("IHE_UNRESOLVED_REFERENCE", base + at);
      out += resolved ?? match[0];
      from = at + match[0].length;
    }
    return out + literal(raw.slice(from));
  };

  /** Read a qualified name at an offset, or refuse the markup that should hold one. */
  const readName = (at: number, markupStart: number): RegExpExecArray => {
    QNAME.lastIndex = at;
    return QNAME.exec(text) ?? context.fail("IHE_MALFORMED_MARKUP", markupStart);
  };

  /** The offset of the first character at or after `at` that is not white space. */
  const skipWhiteSpace = (at: number): number => {
    WHITE_SPACE.lastIndex = at;
    WHITE_SPACE.exec(text);
    return WHITE_SPACE.lastIndex;
  };

  const addText = (start: number, end: number): void => {
    const raw = text.slice(start, end);
    if (stack.length === 0) {
      const stray = NOT_WHITE_SPACE.exec(raw);
      if (stray !== null) context.fail("IHE_CONTENT_OUTSIDE_ROOT", start + stray.index);
    }
    const node: IheText = { type: "text", value: decode(raw, start, false), raw };
    container().push(node);
  };

  /** Read the attributes of a start tag from `at`, and return them with the offset of its `>`. */
  const readAttributes = (
    at: number,
    tagStart: number,
  ): { attributes: RawAttribute[]; end: number; empty: boolean } => {
    const attributes: RawAttribute[] = [];
    let position = at;
    for (;;) {
      const next = skipWhiteSpace(position);
      const character = text[next];
      if (character === ">") return { attributes, end: next + 1, empty: false };
      if (character === "/" && text[next + 1] === ">") {
        return { attributes, end: next + 2, empty: true };
      }
      if (character === undefined || next === position) {
        context.fail("IHE_MALFORMED_MARKUP", tagStart);
      }
      const name = readName(next, tagStart);
      const equals = skipWhiteSpace(QNAME.lastIndex);
      if (text[equals] !== "=") context.fail("IHE_MALFORMED_MARKUP", tagStart);
      const open = skipWhiteSpace(equals + 1);
      const quote = text[open];
      if (quote !== '"' && quote !== "'") context.fail("IHE_MALFORMED_MARKUP", tagStart);
      const close = text.indexOf(quote, open + 1);
      if (close === -1) context.fail("IHE_MALFORMED_MARKUP", tagStart);
      if (attributes.some((attribute) => attribute.name === name[0])) {
        context.fail("IHE_DUPLICATE_ATTRIBUTE", next);
      }
      const raw = text.slice(open + 1, close);
      const lessThan = raw.indexOf("<");
      if (lessThan !== -1) context.warn("IHE_LESS_THAN_IN_ATTRIBUTE", open + 1 + lessThan);
      const [qualified, first, second] = name;
      attributes.push({
        name: qualified,
        prefix: second === undefined ? undefined : first,
        localName: second ?? String(first),
        offset: next,
        value: decode(raw, open + 1, true),
      });
      position = close + 1;
    }
  };

  /** The bindings in scope inside an element that declares `attributes`. */
  const scopeWith = (
    outer: ReadonlyMap<string, string | undefined>,
    attributes: readonly RawAttribute[],
  ): ReadonlyMap<string, string | undefined> => {
    const declarations = attributes.filter(
      (attribute) => attribute.prefix === "xmlns" || attribute.name === "xmlns",
    );
    if (declarations.length === 0) return outer;
    const scope = new Map(outer);
    for (const declaration of declarations) {
      const prefix = declaration.prefix === undefined ? "" : declaration.localName;
      scope.set(prefix, declaration.value === "" ? undefined : declaration.value);
    }
    return scope;
  };

  /** The namespace a prefix is bound to, warning when nothing binds it. */
  const resolvePrefix = (
    scope: ReadonlyMap<string, string | undefined>,
    prefix: string,
    offset: number,
  ): string | undefined => {
    const namespace = scope.get(prefix);
    if (namespace === undefined) context.warn("IHE_UNDECLARED_PREFIX", offset);
    return namespace;
  };

  const readStartTag = (start: number): number => {
    const [name, first, second] = readName(start + 1, start);
    const { attributes: raw, end, empty } = readAttributes(QNAME.lastIndex, start);
    if (stack.length === 0 && root !== undefined) context.fail("IHE_CONTENT_OUTSIDE_ROOT", start);
    if (stack.length >= MAX_DEPTH) context.fail("IHE_DEPTH_LIMIT", start);
    const outer = stack.at(-1)?.scope ?? initialScope;
    const scope = scopeWith(outer, raw);
    const prefix = second === undefined ? undefined : first;
    const namespace = prefix === undefined ? scope.get("") : resolvePrefix(scope, prefix, start);
    const attributes = raw.map((attribute): IheAttribute => {
      const attributeNamespace =
        attribute.prefix === "xmlns" || attribute.name === "xmlns"
          ? XMLNS_NS
          : attribute.prefix === undefined
            ? undefined
            : resolvePrefix(scope, attribute.prefix, attribute.offset);
      return {
        name: attribute.name,
        ...(attribute.prefix === undefined ? {} : { prefix: attribute.prefix }),
        localName: attribute.localName,
        ...(attributeNamespace === undefined ? {} : { namespace: attributeNamespace }),
        value: attribute.value,
      };
    });
    const element: Building = {
      type: "element",
      name,
      ...(prefix === undefined ? {} : { prefix }),
      localName: second ?? String(first),
      ...(namespace === undefined ? {} : { namespace }),
      attributes,
      children: [],
      openTag: text.slice(start, end),
    };
    offsets.set(element, start);
    // The root goes in no list: the document holds it apart from the prolog and the epilog.
    stack.at(-1)?.element.children.push(element);
    if (empty) {
      if (stack.length === 0) root = element;
    } else {
      stack.push({ element, scope });
    }
    return end;
  };

  const readEndTag = (start: number): number => {
    const [name] = readName(start + 2, start);
    const close = skipWhiteSpace(QNAME.lastIndex);
    if (text[close] !== ">") context.fail("IHE_MALFORMED_MARKUP", start);
    const open = stack.pop();
    if (open?.element.name !== name) context.fail("IHE_MISMATCHED_END_TAG", start);
    open.element.closeTag = text.slice(start, close + 1);
    if (stack.length === 0) root = open.element;
    return close + 1;
  };

  /** Find where a construct ends, or refuse it as cut short. */
  const endOf = (terminator: string, from: number, start: number): number => {
    const end = text.indexOf(terminator, from);
    return end === -1 ? context.fail("IHE_MALFORMED_MARKUP", start) : end;
  };

  const readInstruction = (start: number): number => {
    const [target] = readName(start + 2, start);
    const afterTarget = QNAME.lastIndex;
    const end = endOf("?>", afterTarget, start);
    const dataStart = skipWhiteSpace(afterTarget);
    if (dataStart === afterTarget && afterTarget !== end) {
      context.fail("IHE_MALFORMED_MARKUP", start);
    }
    const data = text.slice(dataStart, end);
    if (target.toLowerCase() === "xml") {
      if (start !== 0) context.warn("IHE_MISPLACED_DECLARATION", start);
      declaration ??= { data, offset: start };
    }
    const node: IheProcessingInstruction = {
      type: "processing-instruction",
      target,
      data,
      raw: text.slice(start, end + 2),
    };
    container().push(node);
    return end + 2;
  };

  const readMarkup = (start: number): number => {
    if (text.startsWith("<!--", start)) {
      const end = endOf("-->", start + 4, start);
      const node: IheComment = { type: "comment", value: text.slice(start + 4, end) };
      container().push(node);
      return end + 3;
    }
    if (text.startsWith("<![CDATA[", start)) {
      if (stack.length === 0) context.fail("IHE_CONTENT_OUTSIDE_ROOT", start);
      const end = endOf("]]>", start + 9, start);
      const node: IheCData = {
        type: "cdata",
        value: contentLiteral(text.slice(start + 9, end)),
        raw: text.slice(start, end + 3),
      };
      container().push(node);
      return end + 3;
    }
    if (text.startsWith("<!DOCTYPE", start)) context.fail("IHE_DOCTYPE_REFUSED", start);
    if (text.startsWith("<!", start)) context.fail("IHE_MALFORMED_MARKUP", start);
    if (text.startsWith("<?", start)) return readInstruction(start);
    if (text.startsWith("</", start)) return readEndTag(start);
    return readStartTag(start);
  };

  let position = 0;
  while (position < text.length) {
    const next = text.indexOf("<", position);
    const textEnd = next === -1 ? text.length : next;
    if (textEnd > position) addText(position, textEnd);
    position = next === -1 ? text.length : readMarkup(next);
  }

  const unclosed = stack.at(-1);
  if (unclosed !== undefined) {
    context.fail("IHE_UNCLOSED_ELEMENT", Number(offsets.get(unclosed.element)));
  }
  if (root === undefined) return context.fail("IHE_NO_ROOT_ELEMENT", 0);
  return { prolog, root, epilog, offsets, declaration };
}
