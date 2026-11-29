import { describe, expect, it } from "vitest";

import { defineIheProfile, parseIhe, serializeIhe } from "../src/index.js";

describe("serializeIhe", () => {
  it("writes back exactly what was read, deviations included", () => {
    for (const raw of ["ABC|1|2", "ABC|1\r", "ABC||\r\rabc|x\r", "\r", "|", "ABC\r\r\r"]) {
      expect(serializeIhe(parseIhe(raw)), JSON.stringify(raw)).toBe(raw);
    }
  });

  it("writes with the separator the document was read with", () => {
    const profile = defineIheProfile({ name: "vendor-a", fieldSeparator: "^" });
    expect(serializeIhe(parseIhe("ABC^1^2", { profile }))).toBe("ABC^1^2");
  });

  it("writes the normal form on request", () => {
    const document = parseIhe("ABC|1||\r\r|\rDEF|2|\rGHI");
    expect(serializeIhe(document, { normalize: true })).toBe("ABC|1\rDEF|2\rGHI\r");
  });

  it("keeps the leading empty piece of a segment that holds text later", () => {
    expect(serializeIhe(parseIhe("|x|"), { normalize: true })).toBe("|x\r");
  });

  it("writes the faithful form when normalize is false", () => {
    const raw = "ABC|1||\r";
    expect(serializeIhe(parseIhe(raw), { normalize: false })).toBe(raw);
  });
});
