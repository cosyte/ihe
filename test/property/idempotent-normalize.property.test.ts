import { idempotentNormalizeProperty } from "@cosyte/test-utils";
import fc from "fast-check";
import { describe, it } from "vitest";

import { messyIheText, specCleanIheText } from "../../src/arbitraries/index.js";
import { parseIhe, serializeIhe } from "../../src/index.js";

describe("idempotent normalize", () => {
  it("changes nothing on a second pass that the first did not", () => {
    idempotentNormalizeProperty({
      arbitrary: fc.oneof(specCleanIheText(), messyIheText()),
      normalize: (raw) => serializeIhe(parseIhe(raw), { normalize: true }),
    });
  });
});
