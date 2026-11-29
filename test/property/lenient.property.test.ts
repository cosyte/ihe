import { lenientNeverThrowsProperty } from "@cosyte/test-utils";
import { describe, it } from "vitest";

import { hostileIheText } from "../../src/arbitraries/index.js";
import {
  IHE_FATAL_CODES,
  IHE_WARNING_CODES,
  IheParseError,
  parseIhe,
  type IheDocument,
} from "../../src/index.js";

const fatalCodes = new Set<string>(Object.values(IHE_FATAL_CODES));
const warningCodes = new Set<string>(Object.values(IHE_WARNING_CODES));

describe("lenient never throws", () => {
  it("throws only a fatal code on hostile input, and every warning has a registered code", () => {
    lenientNeverThrowsProperty({
      arbitrary: hostileIheText(),
      parse: (raw) => parseIhe(raw),
      isFatal: (error) => error instanceof IheParseError && fatalCodes.has(error.code),
      getWarnings: (parsed) => (parsed as IheDocument).warnings,
      isKnownCode: (code) => warningCodes.has(code),
      hasPositionalContext: (warning) =>
        typeof (warning.position as { segmentIndex?: unknown } | undefined)?.segmentIndex ===
        "number",
    });
  });
});
