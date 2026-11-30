import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  hostileIheText,
  iheMessageKind,
  messyIheText,
  specCleanIheText,
} from "../src/arbitraries/index.js";
import {
  IHE_MESSAGE_KINDS,
  IHE_WARNING_CODES,
  IheParseError,
  parseIhe,
  type IheDocument,
  type IheElement,
  type IheNode,
} from "../src/index.js";

// These tests hold what each generator reaches, so a generator that quietly stops writing one
// shape of input fails here rather than leaving a property test green over less than it claims.
// Each draws enough samples that a shape the generator writes is missed with negligible chance.

/** Every node under an element, the element itself included, depth first. */
function nodesUnder(element: IheElement): IheNode[] {
  return [
    element,
    ...element.children.flatMap((node) => (node.type === "element" ? nodesUnder(node) : [node])),
  ];
}

/** How deeply elements nest under an element, counting the element itself as 1. */
function depthOf(element: IheElement): number {
  const below = element.children.map((node) => (node.type === "element" ? depthOf(node) : 0));
  return 1 + Math.max(0, ...below);
}

/** The elements of the envelope's own structure: the envelope, its header and its body. */
function frame(document: IheDocument): IheElement[] {
  const { soap } = document;
  return [document.root, soap?.header, soap?.body].filter(
    (element): element is IheElement => element !== undefined && soap !== undefined,
  );
}

describe("iheMessageKind", () => {
  it("draws message kinds from the registry, and reaches every one", () => {
    const kinds = new Set(fc.sample(iheMessageKind(), 500));
    expect([...kinds].sort()).toEqual(Object.values(IHE_MESSAGE_KINDS).sort());
  });
});

describe("specCleanIheText", () => {
  /** Spec-clean samples, parsed, with their content nodes and elements. Drawn inside each test. */
  const draw = (): {
    documents: { raw: string; document: IheDocument }[];
    content: IheNode[];
    elements: IheElement[];
  } => {
    const documents = fc.sample(specCleanIheText(), 1_000).map((raw) => ({
      raw,
      document: parseIhe(raw),
    }));
    const content = documents.flatMap(({ document }) =>
      (document.payload?.children ?? []).flatMap((node) =>
        node.type === "element" ? nodesUnder(node) : [node],
      ),
    );
    const elements = content.filter((node): node is IheElement => node.type === "element");
    return { documents, content, elements };
  };

  it("writes messages that parse with no warning, every message kind among them", () => {
    const { documents } = draw();
    for (const { raw, document } of documents) expect(document.warnings, raw).toEqual([]);
    const kinds = new Set(documents.map(({ document }) => document.message?.kind));
    expect([...kinds].sort()).toEqual(Object.values(IHE_MESSAGE_KINDS).sort());
  });

  it("writes every action a message's transaction gives it", () => {
    const { documents } = draw();
    const actions = new Set(documents.map(({ document }) => document.soap?.action));
    expect(actions).toContain("urn:hl7-org:v3:PRPA_IN201305UV02:CrossGatewayPatientDiscovery");
    expect(actions).toContain(
      "urn:hl7-org:v3:PRPA_IN201305UV02:Deferred:CrossGatewayPatientDiscovery",
    );
  });

  it("writes the envelope with each prefix, indent, and an optional declaration and message id", () => {
    const { documents } = draw();
    const prefixes = new Set(documents.map(({ document }) => document.root.prefix));
    expect([...prefixes].sort()).toEqual(["env", "s", "soap"]);
    const addressing = new Set(
      documents.map(({ document }) => document.soap?.header?.children[1]?.type),
    );
    expect(addressing).toContain("element");
    const payloadPrefixes = new Set(documents.map(({ document }) => document.payload?.prefix));
    expect(payloadPrefixes).toEqual(new Set([undefined, "p", "ns1"]));
    const indents = new Set(
      documents.map(({ document }) => {
        const [first] = document.root.children;
        return first?.type === "text" ? first.raw : "";
      }),
    );
    expect(indents).toEqual(new Set(["", "\n", "\r\n  "]));
    const declared = documents.map(({ document }) => document.prolog.length > 0);
    expect(new Set(declared)).toEqual(new Set([true, false]));
    const ids = documents.map(({ document }) =>
      document.soap?.header?.children.some(
        (node) => node.type === "element" && node.localName === "MessageID",
      ),
    );
    expect(new Set(ids)).toEqual(new Set([true, false]));
  });

  it("puts nothing but white space in the envelope, header and body outside their elements", () => {
    const { documents } = draw();
    for (const { raw, document } of documents) {
      for (const element of frame(document)) {
        for (const node of element.children) {
          if (node.type === "text") expect(node.raw.trim(), raw).toBe("");
        }
      }
    }
  });

  it("writes content of every node type, nested at most three elements deep", () => {
    const { documents, content } = draw();
    const types = new Set(content.map((node) => node.type));
    expect(types).toEqual(new Set(["text", "comment", "cdata", "element"]));
    const depths = new Set(
      documents.flatMap(({ document }) =>
        (document.payload?.children ?? []).map((node) =>
          node.type === "element" ? depthOf(node) : 0,
        ),
      ),
    );
    expect(Math.max(...depths)).toBe(3);
    expect(depths).toContain(2);
  });

  it("writes elements empty and in pairs, with up to four children and three attributes", () => {
    const { documents, elements } = draw();
    expect(elements.some((element) => element.closeTag === undefined)).toBe(true);
    expect(elements.some((e) => e.closeTag !== undefined && e.children.length === 0)).toBe(true);
    expect(elements.some((e) => e.children.length > 0)).toBe(true);
    expect(Math.max(...elements.map((e) => e.children.length))).toBeLessThanOrEqual(4);
    expect(documents.every(({ document }) => (document.payload?.children.length ?? 0) <= 4)).toBe(
      true,
    );
    expect(Math.max(...elements.map((e) => e.attributes.length))).toBe(3);
    expect(elements.some((e) => e.attributes.some((attribute) => attribute.value !== ""))).toBe(
      true,
    );
  });

  it("writes text with line ends and tabs, and CDATA with markup characters in it", () => {
    const { content } = draw();
    const raws = content.flatMap((node) => (node.type === "text" ? [node.raw] : []));
    expect(raws.some((raw) => raw.includes("\r\n"))).toBe(true);
    expect(raws.some((raw) => /(^|[^\r])\n/.test(raw))).toBe(true);
    expect(raws.some((raw) => raw.includes("\t"))).toBe(true);
    const sections = content.flatMap((node) => (node.type === "cdata" ? [node.value] : []));
    for (const character of ["<", "&", ">"]) {
      expect(
        sections.some((value) => value.includes(character)),
        character,
      ).toBe(true);
    }
    for (const value of sections) expect(value).toMatch(/^[A-Fa-f0-9 .,:_<&>]{0,10}$/);
    const comments = content.flatMap((node) => (node.type === "comment" ? [node.value] : []));
    expect(comments.some((value) => value !== "")).toBe(true);
    for (const value of comments) expect(value).toMatch(/^[A-Fa-f0-9 .,:_]{0,10}$/);
  });
});

describe("messyIheText", () => {
  /** Messy samples, parsed. Drawn inside each test. */
  const draw = (): IheDocument[] => fc.sample(messyIheText(), 2_000).map((raw) => parseIhe(raw));

  it("reaches every warning code", () => {
    const documents = draw();
    const seen = new Set(documents.flatMap((document) => document.warnings.map((w) => w.code)));
    expect([...seen].sort()).toEqual(Object.values(IHE_WARNING_CODES).sort());
  });

  it("writes a body with one element, two, none, and no body at all", () => {
    const documents = draw();
    const outcomes = new Set(
      documents
        .filter((document) => document.soap !== undefined)
        .map((document) => {
          const codes = document.warnings.map((warning) => warning.code);
          if (codes.includes("IHE_MISSING_BODY")) return "missing";
          if (codes.includes("IHE_EMPTY_BODY")) return "empty";
          if (codes.includes("IHE_EXTRA_BODY_ELEMENT")) return "extra";
          return document.payload === undefined ? "other" : "one";
        }),
    );
    expect(outcomes).toEqual(new Set(["one", "extra", "empty", "missing"]));
  });

  it("writes its wrong action and unknown message with their own names", () => {
    const documents = draw();
    for (const document of documents) {
      const codes = document.warnings.map((warning) => warning.code);
      if (codes.includes("IHE_ACTION_MISMATCH")) {
        expect(document.soap?.action).toBe("urn:example:action");
      }
      if (codes.includes("IHE_UNKNOWN_MESSAGE")) {
        expect(document.payload).toMatchObject({
          localName: "UnknownRequest",
          namespace: "urn:example:unknown",
        });
      }
    }
  });

  it("puts nothing but white space in the envelope, header and body outside their elements", () => {
    const documents = draw();
    for (const document of documents) {
      for (const element of frame(document)) {
        for (const node of element.children) {
          if (node.type === "text") expect(node.raw.trim()).toBe("");
        }
      }
    }
  });
});

describe("hostileIheText", () => {
  /** Hostile samples. Drawn inside each test. */
  const draw = (): string[] => fc.sample(hostileIheText(), 2_000);
  const outcome = (raw: string): string => {
    try {
      parseIhe(raw);
      return "parsed";
    } catch (error) {
      return error instanceof IheParseError ? error.code : "other";
    }
  };

  it("reaches clean parses and fatal codes, and nothing else", () => {
    const samples = draw();
    const outcomes = new Set(samples.map(outcome));
    expect(outcomes).toContain("parsed");
    expect(outcomes).toContain("IHE_MALFORMED_MARKUP");
    expect(outcomes).not.toContain("other");
  });

  it("writes strings of markup characters only", () => {
    const samples = draw();
    const markup = /^[<>/!?&;="'\-[\]:# \nab]{5,}$/;
    expect(samples.some((raw) => markup.test(raw) && raw.includes("<"))).toBe(true);
  });

  it("writes messages cut short, which a parse refuses", () => {
    const samples = draw();
    const cut = samples.filter((raw) => raw.includes("xmlns") && outcome(raw) !== "parsed");
    expect(cut.length).toBeGreaterThan(0);
  });
});
