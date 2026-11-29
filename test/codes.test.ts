import { sortedCodeSet } from "@cosyte/test-utils";
import { describe, expect, it } from "vitest";

import { IHE_FATAL_CODES, IHE_PROFILE_CODES, IHE_WARNING_CODES } from "../src/index.js";

// The code sets are public API: a caller branches on them. These snapshots fail on any change, so
// an added, renamed or removed code is a reviewed diff. Each code is emitted and triggered by a test
// in parse.test.ts or profiles.test.ts.
describe("the code registries", () => {
  it("lists the warning codes", () => {
    expect(sortedCodeSet(IHE_WARNING_CODES)).toEqual([
      "IHE_EMPTY_SEGMENT",
      "IHE_MALFORMED_SEGMENT_ID",
    ]);
  });

  it("lists the fatal codes", () => {
    expect(sortedCodeSet(IHE_FATAL_CODES)).toEqual(["IHE_EMPTY_INPUT", "IHE_INVALID_UTF8"]);
  });

  it("lists the profile codes", () => {
    expect(sortedCodeSet(IHE_PROFILE_CODES)).toEqual([
      "IHE_INVALID_FIELD_SEPARATOR",
      "IHE_INVALID_PROFILE_NAME",
    ]);
  });

  it("gives every code the package's prefix, as a key equal to its value", () => {
    for (const registry of [IHE_WARNING_CODES, IHE_FATAL_CODES, IHE_PROFILE_CODES]) {
      for (const [key, value] of Object.entries(registry)) {
        expect(value).toBe(key);
        expect(value.startsWith("IHE_"), value).toBe(true);
      }
    }
  });
});
