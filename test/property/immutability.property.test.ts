import { immutabilityProperty } from "@cosyte/test-utils";
import { describe, it } from "vitest";

import { messyIheText } from "../../src/arbitraries/index.js";
import { parseIhe, type IheDocument } from "../../src/index.js";

/** The document by value, so a change made in place shows as a difference. */
const snapshot = (document: IheDocument): string => JSON.stringify(document);

/** Write through a frozen model the way a careless caller would, past its readonly types. */
const writable = (value: unknown): Record<string, unknown> & unknown[] =>
  value as Record<string, unknown> & unknown[];

// One case for each level of the model: nothing proves depth but a mutation at that depth.
describe("the parsed document is immutable", () => {
  const levels: Record<string, (document: IheDocument) => unknown> = {
    "the document": (d) => (writable(d)["byteOrderMark"] = true),
    "the prolog": (d) => writable(d.prolog).push({ type: "comment", value: "x" }),
    "the epilog": (d) => writable(d.epilog).push({ type: "comment", value: "x" }),
    "the root": (d) => (writable(d.root)["name"] = "x"),
    "the root's attributes": (d) => writable(d.root.attributes).push({}),
    "an attribute": (d) => (writable(d.root.attributes[0] ?? {})["value"] = "x"),
    "the root's children": (d) => writable(d.root.children).push({ type: "comment", value: "x" }),
    "a child node": (d) => (writable(d.root.children[0] ?? {})["type"] = "x"),
    "a grandchild node": (d) => {
      const child = d.root.children.find((node) => node.type === "element");
      writable(child?.type === "element" ? child.children : []).push("x");
    },
    "the envelope": (d) => (writable(d.soap ?? {})["version"] = "9"),
    "the message": (d) => (writable(d.message ?? {})["kind"] = "x"),
    "the warning list": (d) => writable(d.warnings).push({}),
    "a warning": (d) => (writable(d.warnings[0] ?? {})["code"] = "X"),
    "a warning's position": (d) => (writable(d.warnings[0]?.position ?? {})["offset"] = 99),
  };

  for (const [level, mutate] of Object.entries(levels)) {
    it(`refuses a change to ${level}`, () => {
      immutabilityProperty({
        arbitrary: messyIheText(),
        parse: (raw) => parseIhe(raw),
        mutate,
        getSnapshot: snapshot,
      });
    });
  }
});
