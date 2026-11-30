import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  hostileIheText,
  iheMessageKind,
  messyIheText,
  specCleanIheText,
} from "../src/arbitraries/index.js";
import { IHE_MESSAGE_KINDS, parseIhe } from "../src/index.js";

describe("the generators", () => {
  it("draws message kinds from the registry, and reaches every one", () => {
    const kinds = new Set(fc.sample(iheMessageKind(), { numRuns: 500, seed: 1 }));
    expect([...kinds].sort()).toEqual(Object.values(IHE_MESSAGE_KINDS).sort());
  });

  it("writes spec-clean messages that parse with no warning and are recognized", () => {
    for (const raw of fc.sample(specCleanIheText(), { numRuns: 200, seed: 2 })) {
      const document = parseIhe(raw);
      expect(document.warnings, raw).toEqual([]);
      expect(document.message, raw).toBeDefined();
    }
  });

  it("writes messy messages that reach every warning code", () => {
    const seen = new Set<string>();
    for (const raw of fc.sample(messyIheText(), { numRuns: 500, seed: 3 })) {
      for (const warning of parseIhe(raw).warnings) seen.add(warning.code);
    }
    expect([...seen].sort()).toEqual([
      "IHE_ACTION_MISMATCH",
      "IHE_BARE_AMPERSAND",
      "IHE_EMPTY_BODY",
      "IHE_EXTRA_BODY_ELEMENT",
      "IHE_LESS_THAN_IN_ATTRIBUTE",
      "IHE_MISPLACED_DECLARATION",
      "IHE_MISSING_ACTION",
      "IHE_MISSING_BODY",
      "IHE_NOT_SOAP_ENVELOPE",
      "IHE_SOAP_11_ENVELOPE",
      "IHE_UNDECLARED_PREFIX",
      "IHE_UNKNOWN_MESSAGE",
      "IHE_UNRESOLVED_REFERENCE",
    ]);
  });

  it("writes hostile text that reaches fatal codes as well as clean parses", () => {
    const outcomes = new Set<string>();
    for (const raw of fc.sample(hostileIheText(), { numRuns: 500, seed: 4 })) {
      try {
        parseIhe(raw);
        outcomes.add("parsed");
      } catch (error) {
        outcomes.add((error as { code: string }).code);
      }
    }
    expect(outcomes.has("parsed")).toBe(true);
    expect(outcomes.has("IHE_MALFORMED_MARKUP")).toBe(true);
  });
});
