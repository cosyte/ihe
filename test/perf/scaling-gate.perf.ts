/**
 * The scaling gate for `parseIhe`, from `@cosyte/test-utils/perf`, run by `pnpm test:perf`
 * and never under coverage (see `vitest.perf.config.ts`).
 *
 * It asks one question: does parsing cost grow faster than the input? On the count axis, four
 * times the messages; on the size axis, messages with four times the entries. It does not see a
 * constant slowdown. The self-check proves the fixtures are large enough for the gate to fail: the same
 * parse reached quadratically must clear the ceiling at exactly these sizes. Every input is
 * synthetic and built here from an index.
 */

import {
  assertScalingGateFires,
  scalingGate,
  type ScalingGateOptions,
} from "@cosyte/test-utils/perf";
import { describe, expect, it } from "vitest";

import { parseIhe, serializeIhe, type IheDocument } from "../../src/index.js";

/** A synthetic entry, the same length for every index. */
function entryText(i: number): string {
  const n = String(i % 1_000_000).padStart(6, "0");
  return `<entry id="E${n}"><value>ALPHA${n}</value><code>BETA</code></entry>`;
}

/** The envelope's opening, up to the payload's content. */
const HEAD =
  '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:a="http://www.w3.org/2005/08/addressing">' +
  "<s:Header><a:Action>urn:ihe:iti:2007:CrossGatewayQuery</a:Action></s:Header><s:Body>" +
  '<q:AdhocQueryRequest xmlns:q="urn:oasis:names:tc:ebxml-regrep:xsd:query:3.0">';

/** The envelope's close, after the payload's content. */
const TAIL = "</q:AdhocQueryRequest></s:Body></s:Envelope>";

/** A message of `entries` entries. */
function payload(i: number, entries: number): string {
  return HEAD + Array.from({ length: entries }, (_v, k) => entryText(i + k)).join("") + TAIL;
}

/**
 * The same parse reached the wrong way: each entry is found by scanning from the start of the
 * text, so the cost grows with the square of the entry count. It parses exactly what `parseIhe`
 * parses, which the self-check confirms before it times anything.
 */
function parseQuadratic(raw: string): IheDocument {
  const count = raw.split("<entry ").length - 1;
  const entries: string[] = [];
  for (let i = 0; i < count; i++) {
    let start = 0;
    for (let k = 0; k <= i; k++) start = raw.indexOf("<entry ", start + 1);
    entries.push(raw.slice(start, raw.indexOf("</entry>", start) + "</entry>".length));
  }
  return parseIhe(HEAD + entries.join("") + TAIL);
}

const options: ScalingGateOptions<string, IheDocument> = {
  name: "@cosyte/ihe parseIhe",
  parse: (raw) => parseIhe(raw),
  weigh: (document) => document.payload?.children.length ?? 0,
  count: { n: 1_000, generate: (i) => payload(i, 5) },
  size: { inputs: 20, size: 1_000, generate: (i, size) => payload(i, size) },
};

describe("the scaling gate: parseIhe", () => {
  it("has not acquired a complexity regression on either axis", () => {
    const report = scalingGate(options);
    // A skip is not a pass: a gate that could not measure says so here.
    expect(report.count.status, report.count.diagnostic).toBe("measured");
    expect(report.size.status, report.size.diagnostic).toBe("measured");
  });

  it("has fixtures large enough for that gate to fail", () => {
    const report = assertScalingGateFires(options, {
      regressedParse: parseQuadratic,
      equals: (a, b) => serializeIhe(a) === serializeIhe(b),
    });
    expect(report.margin).toBeGreaterThan(1);
  });
});
