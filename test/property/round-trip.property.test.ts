import { roundTripProperty } from "@cosyte/test-utils";
import { describe, it } from "vitest";

import { specCleanIheText } from "../../src/arbitraries/index.js";
import { parseIhe, serializeIhe } from "../../src/index.js";

describe("round trip", () => {
  it("parses what serializeIhe writes back into the same document", () => {
    roundTripProperty({
      arbitrary: specCleanIheText().map((raw) => parseIhe(raw)),
      serialize: (document) => serializeIhe(document),
      parse: (raw) => parseIhe(raw),
    });
  });
});
