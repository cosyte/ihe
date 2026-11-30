import { describe, expect, it } from "vitest";

import {
  IHE_PROFILE_CODES,
  IheProfileError,
  defineIheProfile,
  parseIhe,
  partitionIheWarnings,
  type IheWarningCode,
} from "../src/index.js";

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
  it("defines a frozen profile that expects no warning by default", () => {
    const profile = defineIheProfile({ name: "gateway-a" });
    expect(profile).toEqual({ name: "gateway-a", expectedWarnings: [] });
    expect(Object.isFrozen(profile)).toBe(true);
    expect(Object.isFrozen(profile.expectedWarnings)).toBe(true);
  });

  it("sorts the expected warnings and keeps each once", () => {
    const profile = defineIheProfile({
      name: "gateway-a",
      expectedWarnings: ["IHE_SOAP_11_ENVELOPE", "IHE_MISSING_ACTION", "IHE_SOAP_11_ENVELOPE"],
    });
    expect(profile.expectedWarnings).toEqual(["IHE_MISSING_ACTION", "IHE_SOAP_11_ENVELOPE"]);
  });

  it("accepts a name of letters, digits, dots, underscores and hyphens, up to 64", () => {
    expect(defineIheProfile({ name: "A.b_c-9" }).name).toBe("A.b_c-9");
    expect(defineIheProfile({ name: "x".repeat(64) }).name).toHaveLength(64);
  });

  it("refuses a name that is empty, too long, or holds another character", () => {
    for (const name of ["", "x".repeat(65), "has space", "-leading", "semi;colon"]) {
      expect(refusal({ name }), name).toBe(IHE_PROFILE_CODES.IHE_INVALID_PROFILE_NAME);
    }
  });

  it("refuses an expected warning that is not a warning code", () => {
    for (const code of ["IHE_EMPTY_INPUT", "NOT_A_CODE", ""]) {
      expect(refusal({ name: "gateway-a", expectedWarnings: [code as IheWarningCode] }), code).toBe(
        IHE_PROFILE_CODES.IHE_INVALID_EXPECTED_WARNING,
      );
    }
  });

  it("gives each refusal its code's message, with nothing from the input in it", () => {
    try {
      defineIheProfile({ name: "gateway-a", expectedWarnings: ["SECRET" as IheWarningCode] });
    } catch (error) {
      expect(error).toHaveProperty("message", "An expected warning is not a known warning code.");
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

describe("partitionIheWarnings", () => {
  it("puts each warning in exactly one list, in the parse's order", () => {
    const { warnings } = parseIhe("<a>&amp;&<p:b/></a>");
    const profile = defineIheProfile({
      name: "gateway-a",
      expectedWarnings: ["IHE_NOT_SOAP_ENVELOPE", "IHE_UNDECLARED_PREFIX"],
    });
    const { expected, unexpected } = partitionIheWarnings(warnings, profile);
    expect(expected.map((warning) => warning.code)).toEqual([
      "IHE_UNDECLARED_PREFIX",
      "IHE_NOT_SOAP_ENVELOPE",
    ]);
    expect(unexpected.map((warning) => warning.code)).toEqual([
      "IHE_BARE_AMPERSAND",
      "IHE_UNKNOWN_MESSAGE",
    ]);
    expect(Object.isFrozen(expected)).toBe(true);
    expect(Object.isFrozen(unexpected)).toBe(true);
  });

  it("never removes a warning from the parse", () => {
    const document = parseIhe("<a/>");
    const profile = defineIheProfile({
      name: "gateway-a",
      expectedWarnings: ["IHE_NOT_SOAP_ENVELOPE"],
    });
    partitionIheWarnings(document.warnings, profile);
    expect(document.warnings).toHaveLength(2);
  });
});
