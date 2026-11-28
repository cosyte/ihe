import { describe, expect, it } from "vitest";

import { IHE_PROFILE_CODES, IheProfileError, defineIheProfile } from "../src/index.js";

/** The code of the error a definition throws, or a failure when it throws none. */
function refusal(input: Parameters<typeof defineIheProfile>[0]): unknown {
  try {
    defineIheProfile(input);
  } catch (error) {
    expect(error).toBeInstanceOf(IheProfileError);
    expect(error).toHaveProperty("name", "IheProfileError");
    return error instanceof IheProfileError ? error.code : undefined;
  }
  throw new Error("expected the definition to be refused");
}

describe("defineIheProfile", () => {
  it("defines a frozen profile with the default separator", () => {
    const profile = defineIheProfile({ name: "vendor-a" });
    expect(profile).toEqual({ name: "vendor-a", fieldSeparator: "|" });
    expect(Object.isFrozen(profile)).toBe(true);
  });

  it("accepts a one-character separator and a name of letters, digits, dots, underscores, hyphens", () => {
    expect(defineIheProfile({ name: "A.b_c-9", fieldSeparator: "^" }).fieldSeparator).toBe("^");
    expect(defineIheProfile({ name: "x".repeat(64) }).name).toHaveLength(64);
  });

  it("refuses a name that is empty, too long, or holds another character", () => {
    for (const name of ["", "x".repeat(65), "has space", "-leading", "semi;colon"]) {
      expect(refusal({ name }), name).toBe(IHE_PROFILE_CODES.IHE_INVALID_PROFILE_NAME);
    }
  });

  it("refuses a separator that is not one character, or is the terminator", () => {
    for (const fieldSeparator of ["", "||", "\r"]) {
      expect(refusal({ name: "vendor-a", fieldSeparator }), JSON.stringify(fieldSeparator)).toBe(
        IHE_PROFILE_CODES.IHE_INVALID_FIELD_SEPARATOR,
      );
    }
  });

  it("gives each refusal its code's message, with nothing from the input in it", () => {
    try {
      defineIheProfile({ name: "vendor-a", fieldSeparator: "SECRET" });
    } catch (error) {
      expect(error).toHaveProperty(
        "message",
        "A field separator is one character, and not the segment terminator.",
      );
    }
    try {
      defineIheProfile({ name: "SECRET NAME" });
    } catch (error) {
      expect(error).toHaveProperty(
        "message",
        "A profile name is 1 to 64 letters, digits, dots, underscores or hyphens.",
      );
    }
  });
});
