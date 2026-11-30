import { describe, expect, it } from "vitest";

import { IHE_FATAL_CODES, IheParseError, parseIhe, type IheNode } from "../src/index.js";

import { thrown } from "./helpers/messages.js";

/** The codes of a lenient parse's warnings, without the two every bare element adds. */
const xmlCodes = (raw: string): string[] =>
  parseIhe(raw)
    .warnings.map((warning) => warning.code)
    .filter((code) => code !== "IHE_NOT_SOAP_ENVELOPE" && code !== "IHE_UNKNOWN_MESSAGE");

/** The code and position offset of the fatal a parse throws. */
function refusal(raw: string): { code: unknown; offset: unknown } {
  const error = thrown(() => parseIhe(raw));
  expect(error, JSON.stringify(raw)).toBeInstanceOf(IheParseError);
  const { code, position } = error as IheParseError;
  return { code, offset: position.offset };
}

/** The decoded value of the only text child of the root. */
function textValue(raw: string): string {
  const [node] = parseIhe(raw).root.children;
  if (node?.type !== "text") throw new Error("expected one text child");
  return node.value;
}

describe("the tree", () => {
  it("reads elements, text, CDATA, comments and processing instructions in order", () => {
    const { root } = parseIhe("<a>x<b/><![CDATA[<y>]]><!--c--><?pi data?></a>");
    const expected: IheNode[] = [
      { type: "text", value: "x", raw: "x" },
      { type: "element", name: "b", localName: "b", attributes: [], children: [], openTag: "<b/>" },
      { type: "cdata", value: "<y>", raw: "<![CDATA[<y>]]>" },
      { type: "comment", value: "c" },
      { type: "processing-instruction", target: "pi", data: "data", raw: "<?pi data?>" },
    ];
    expect(root.children).toEqual(expected);
    expect(root.openTag).toBe("<a>");
    expect(root.closeTag).toBe("</a>");
    expect(xmlCodes("<a>x<b/><![CDATA[<y>]]><!--c--><?pi data?></a>")).toEqual([]);
  });

  it("keeps a root written as one empty tag with no end tag", () => {
    const { root } = parseIhe("<a  />");
    expect(root.openTag).toBe("<a  />");
    expect(root).not.toHaveProperty("closeTag");
  });

  it("holds the nodes before and after the root apart from it", () => {
    const document = parseIhe('<?xml version="1.0"?>\n<!--before--><a/>\n<!--after-->\n');
    expect(document.prolog.map((node) => node.type)).toEqual([
      "processing-instruction",
      "text",
      "comment",
    ]);
    expect(document.epilog.map((node) => node.type)).toEqual(["text", "comment", "text"]);
    expect(document.root.name).toBe("a");
  });

  it("reads a processing instruction with no data, and one with white space before its end", () => {
    const { prolog } = parseIhe("<?pi?><?pj  ?><a/>");
    expect(prolog).toEqual([
      { type: "processing-instruction", target: "pi", data: "", raw: "<?pi?>" },
      { type: "processing-instruction", target: "pj", data: "", raw: "<?pj  ?>" },
    ]);
  });

  it("keeps the outermost element as the root, whatever it holds", () => {
    expect(parseIhe("<a><b/><c></c></a>").root.name).toBe("a");
    expect(parseIhe("<a><b><c/></b></a>").root.children).toHaveLength(1);
  });

  it("reads end tags with white space before the closing angle bracket", () => {
    expect(parseIhe("<a></a  >").root.closeTag).toBe("</a  >");
  });

  it("reads nested elements up to 256 levels deep", () => {
    const depth = 256;
    const raw = "<a>".repeat(depth) + "</a>".repeat(depth);
    expect(parseIhe(raw).root.name).toBe("a");
  });
});

describe("attributes", () => {
  it("reads quoted values in either quote, with white space around the equals sign", () => {
    const { root } = parseIhe(`<a one="1" two = '2'\n three\t=\t"3"/>`);
    expect(root.attributes.map((attribute) => [attribute.name, attribute.value])).toEqual([
      ["one", "1"],
      ["two", "2"],
      ["three", "3"],
    ]);
  });

  it("reads a literal tab or line end in a value as a space, and a reference to one as itself", () => {
    const { root } = parseIhe('<a v="1\t2\r\n3\n4\r5 &#9;&#10;&#13;"/>');
    expect(root.attributes[0]?.value).toBe("1 2 3 4 5 \t\n\r");
  });

  it("warns on a literal less-than sign in a value, and keeps it", () => {
    const document = parseIhe('<a v="1<2"/>');
    expect(document.root.attributes[0]?.value).toBe("1<2");
    expect(document.warnings[0]).toMatchObject({
      code: "IHE_LESS_THAN_IN_ATTRIBUTE",
      position: { offset: 7 },
    });
  });

  it("refuses the same attribute named twice", () => {
    expect(refusal('<a b="1" c="2" b="3"/>')).toEqual({
      code: IHE_FATAL_CODES.IHE_DUPLICATE_ATTRIBUTE,
      offset: 15,
    });
  });

  it("refuses an attribute that is cut short or misformed", () => {
    for (const raw of [
      '<a b="1"c="2"/>',
      "<a b=1/>",
      "<a b/>",
      '<a b="1',
      "<a 1b='x'/>",
      "<a/ >",
      "<a",
      "<a b='1'",
      "<a b>",
      '<a b ""x"/>',
      "<a b=x x/>",
      "<a ",
    ]) {
      expect(refusal(raw), raw).toEqual({ code: IHE_FATAL_CODES.IHE_MALFORMED_MARKUP, offset: 0 });
    }
  });
});

describe("namespaces", () => {
  it("resolves element and attribute prefixes, and the default namespace", () => {
    const { root } = parseIhe(
      '<p:a xmlns:p="urn:example:p" xmlns="urn:example:d" p:x="1" y="2" xml:lang="en"><b/></p:a>',
    );
    expect(root).toMatchObject({ name: "p:a", prefix: "p", localName: "a" });
    expect(root.namespace).toBe("urn:example:p");
    expect(
      root.attributes.map((attribute) => [
        attribute.name,
        attribute.localName,
        attribute.namespace,
      ]),
    ).toEqual([
      ["xmlns:p", "p", "http://www.w3.org/2000/xmlns/"],
      ["xmlns", "xmlns", "http://www.w3.org/2000/xmlns/"],
      ["p:x", "x", "urn:example:p"],
      ["y", "y", undefined],
      ["xml:lang", "lang", "http://www.w3.org/XML/1998/namespace"],
    ]);
    expect(root.attributes[2]).toMatchObject({ prefix: "p" });
    expect(root.attributes[3]).not.toHaveProperty("namespace");
    expect(root.attributes[3]).not.toHaveProperty("prefix");
    expect(root.children[0]).not.toHaveProperty("prefix");
    expect(root.children[0]).toMatchObject({ name: "b", namespace: "urn:example:d" });
  });

  it("scopes a declaration to its element", () => {
    const { root } = parseIhe('<a><b xmlns="urn:example:b"/><c/></a>');
    expect(root).not.toHaveProperty("namespace");
    expect(root.children[0]).toMatchObject({ namespace: "urn:example:b" });
    expect(root.children[1]).not.toHaveProperty("namespace");
  });

  it("takes the default namespace away with an empty declaration", () => {
    const { root } = parseIhe('<a xmlns="urn:example:a"><b xmlns=""/></a>');
    expect(root.namespace).toBe("urn:example:a");
    expect(root.children[0]).not.toHaveProperty("namespace");
  });

  it("warns on a prefix nothing binds, on an element and on an attribute", () => {
    const document = parseIhe('<a><p:b q:c="1"/></a>');
    expect(document.root.children[0]).not.toHaveProperty("namespace");
    expect(document.root.children[0]).toMatchObject({ prefix: "p", localName: "b" });
    expect(document.warnings.slice(0, 2)).toMatchObject([
      { code: "IHE_UNDECLARED_PREFIX", position: { offset: 3 } },
      { code: "IHE_UNDECLARED_PREFIX", position: { offset: 8 } },
    ]);
  });

  it("warns on a prefix whose declaration is empty", () => {
    expect(xmlCodes('<a xmlns:p="urn:example:p"><p:b xmlns:p=""/></a>')).toEqual([
      "IHE_UNDECLARED_PREFIX",
    ]);
  });
});

describe("references", () => {
  it("resolves the five predefined entities and character references", () => {
    expect(textValue("<a>&lt;&gt;&amp;&apos;&quot;&#65;&#x42;&#x1F600;</a>")).toBe("<>&'\"AB😀");
  });

  it("resolves a reference to each range of characters XML allows", () => {
    expect(
      textValue("<a>&#9;&#xA;&#xD;&#x20;&#xD7FF;&#xE000;&#xFFFD;&#x10000;&#x10FFFF;</a>"),
    ).toBe("\t\n\r \u{d7ff}\u{e000}\u{fffd}\u{10000}\u{10ffff}");
  });

  it("keeps a reference to a character XML does not allow, with a warning", () => {
    for (const reference of [
      "&#0;",
      "&#x8;",
      "&#xD800;",
      "&#xFFFE;",
      "&#x110000;",
      "&#99999999999;",
    ]) {
      const document = parseIhe(`<a>${reference}</a>`);
      const [node] = document.root.children;
      expect(node?.type === "text" && node.value, reference).toBe(reference);
      expect(xmlCodes(`<a>${reference}</a>`), reference).toEqual(["IHE_UNRESOLVED_REFERENCE"]);
    }
  });

  it("keeps a reference to an entity XML does not predefine, with a warning", () => {
    expect(textValue("<a>A&nbsp;B&x:y;</a>")).toBe("A&nbsp;B&x:y;");
    expect(parseIhe("<a>A&nbsp;B</a>").warnings[0]).toMatchObject({
      code: "IHE_UNRESOLVED_REFERENCE",
      position: { offset: 4 },
    });
  });

  it("keeps an ampersand that begins no reference, with a warning", () => {
    for (const raw of ["<a>A & B</a>", "<a>A&B</a>", "<a>&#;</a>", "<a>&#x;</a>", "<a>&;</a>"]) {
      expect(xmlCodes(raw), raw).toEqual(["IHE_BARE_AMPERSAND"]);
    }
    expect(textValue("<a>A & B &amp; C&</a>")).toBe("A & B & C&");
  });

  it("does not take the name `constructor` for a predefined entity", () => {
    expect(xmlCodes("<a>&constructor;</a>")).toEqual(["IHE_UNRESOLVED_REFERENCE"]);
  });

  it("decodes references in attribute values the same way", () => {
    const document = parseIhe('<a v="&lt;&#65;&nbsp;&"/>');
    expect(document.root.attributes[0]?.value).toBe("<A&nbsp;&");
    expect(document.warnings[0]?.position.offset).toBe(15);
    expect(xmlCodes('<a v="&lt;&#65;&nbsp;&"/>')).toEqual([
      "IHE_UNRESOLVED_REFERENCE",
      "IHE_BARE_AMPERSAND",
    ]);
  });
});

describe("text", () => {
  it("reads each line end as one line feed, and keeps the text as written in raw", () => {
    const [node] = parseIhe("<a>1\r\n2\r3\n4</a>").root.children;
    expect(node).toEqual({ type: "text", value: "1\n2\n3\n4", raw: "1\r\n2\r3\n4" });
  });

  it("reads line ends in a CDATA section the same way", () => {
    const [node] = parseIhe("<a><![CDATA[1\r\n2]]></a>").root.children;
    expect(node).toEqual({ type: "cdata", value: "1\n2", raw: "<![CDATA[1\r\n2]]>" });
  });

  it("keeps a comment as written", () => {
    const [node] = parseIhe("<a><!--1\r\n2--></a>").root.children;
    expect(node).toEqual({ type: "comment", value: "1\r\n2" });
  });
});

describe("the XML declaration", () => {
  it("reads a declaration at the start with no warning", () => {
    expect(xmlCodes('<?xml version="1.0"?><a/>')).toEqual([]);
  });

  it("warns on a declaration after white space, and on one after the root", () => {
    expect(parseIhe(' <?xml version="1.0"?><a/>').warnings[0]).toMatchObject({
      code: "IHE_MISPLACED_DECLARATION",
      position: { offset: 1 },
    });
    expect(xmlCodes('<?xml version="1.0"?><a><?xml version="1.0"?></a>')).toEqual([
      "IHE_MISPLACED_DECLARATION",
    ]);
  });
});

describe("refusals", () => {
  const cases: [string, string, number][] = [
    ["<!DOCTYPE a><a/>", "IHE_DOCTYPE_REFUSED", 0],
    ['<a><!DOCTYPE a [<!ENTITY e "x">]></a>', "IHE_DOCTYPE_REFUSED", 3],
    ["<a><!ELEMENT a ANY></a>", "IHE_MALFORMED_MARKUP", 3],
    ["<a><!-- open</a>", "IHE_MALFORMED_MARKUP", 3],
    ["<a><![CDATA[ open</a>", "IHE_MALFORMED_MARKUP", 3],
    ["<a><?pi open</a>", "IHE_MALFORMED_MARKUP", 3],
    ['<a><?pi"x"?></a>', "IHE_MALFORMED_MARKUP", 3],
    ["<a><? pi?></a>", "IHE_MALFORMED_MARKUP", 3],
    ["<a>< b/></a>", "IHE_MALFORMED_MARKUP", 3],
    ["<a><1/></a>", "IHE_MALFORMED_MARKUP", 3],
    ["<a></1></a>", "IHE_MALFORMED_MARKUP", 3],
    ["<a></a b>", "IHE_MALFORMED_MARKUP", 3],
    ["<a></a", "IHE_MALFORMED_MARKUP", 3],
    ["<a:b:c/>", "IHE_MALFORMED_MARKUP", 0],
    ["<a></b>", "IHE_MISMATCHED_END_TAG", 3],
    ["<a><b></a></b>", "IHE_MISMATCHED_END_TAG", 6],
    ["</a>", "IHE_MISMATCHED_END_TAG", 0],
    ["<a/></a>", "IHE_MISMATCHED_END_TAG", 4],
    ["<a><b><c/>", "IHE_UNCLOSED_ELEMENT", 3],
    ["", "IHE_EMPTY_INPUT", 0],
    [" \n", "IHE_NO_ROOT_ELEMENT", 0],
    ["<!--only-->", "IHE_NO_ROOT_ELEMENT", 0],
    ["text", "IHE_CONTENT_OUTSIDE_ROOT", 0],
    ["  x<a/>", "IHE_CONTENT_OUTSIDE_ROOT", 2],
    ["<a/>\nx", "IHE_CONTENT_OUTSIDE_ROOT", 5],
    ["<a/><b/>", "IHE_CONTENT_OUTSIDE_ROOT", 4],
    ["<![CDATA[x]]><a/>", "IHE_CONTENT_OUTSIDE_ROOT", 0],
    ["<a/><![CDATA[x]]>", "IHE_CONTENT_OUTSIDE_ROOT", 4],
  ];

  // Each case is named by its index and code, never by its markup: a test name is a filter the
  // mutation runner matches, and markup characters in it are a pattern of their own.
  cases.forEach(([raw, code, offset], index) => {
    it(`refuses case ${index} with ${code}`, () => {
      expect(refusal(raw)).toEqual({ code, offset });
    });
  });

  it("refuses elements nested deeper than 256 levels", () => {
    const depth = 257;
    const raw = "<a>".repeat(depth) + "</a>".repeat(depth);
    expect(refusal(raw)).toEqual({ code: IHE_FATAL_CODES.IHE_DEPTH_LIMIT, offset: 256 * 3 });
  });

  it("gives each fatal code its own message", () => {
    const messages = new Map<string, string>();
    for (const [raw, code] of cases) {
      const error = thrown(() => parseIhe(raw)) as IheParseError;
      messages.set(code, error.message);
    }
    expect(Object.fromEntries(messages)).toEqual({
      IHE_DOCTYPE_REFUSED: "The payload holds a document type declaration, which is refused.",
      IHE_MALFORMED_MARKUP: "The payload holds markup that cannot be read.",
      IHE_MISMATCHED_END_TAG: "An end tag does not close the element open at that point.",
      IHE_UNCLOSED_ELEMENT: "The payload ends with an element still open.",
      IHE_EMPTY_INPUT: "The payload is empty.",
      IHE_NO_ROOT_ELEMENT: "The payload holds no element.",
      IHE_CONTENT_OUTSIDE_ROOT: "The payload holds content outside the root element.",
    });
    expect((thrown(() => parseIhe('<a b="" b=""/>')) as IheParseError).message).toBe(
      "An element names the same attribute twice.",
    );
    const deep = "<a>".repeat(257) + "</a>".repeat(257);
    expect((thrown(() => parseIhe(deep)) as IheParseError).message).toBe(
      "Elements are nested deeper than 256 levels.",
    );
  });
});
