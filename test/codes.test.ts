import { sortedCodeSet } from "@cosyte/test-utils";
import { describe, expect, it } from "vitest";

import {
  IHE_FATAL_CODES,
  IHE_MESSAGE_KINDS,
  IHE_PROFILE_CODES,
  IHE_WARNING_CODES,
} from "../src/index.js";

// The code sets are public API: a caller branches on them. These snapshots fail on any change, so
// an added, renamed or removed code is a reviewed diff. Each code is emitted and triggered by a test
// in xml.test.ts, soap.test.ts, parse.test.ts or profiles.test.ts.
describe("the code registries", () => {
  it("lists the warning codes", () => {
    expect(sortedCodeSet(IHE_WARNING_CODES)).toEqual([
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

  it("lists the fatal codes", () => {
    expect(sortedCodeSet(IHE_FATAL_CODES)).toEqual([
      "IHE_CONTENT_OUTSIDE_ROOT",
      "IHE_DEPTH_LIMIT",
      "IHE_DOCTYPE_REFUSED",
      "IHE_DUPLICATE_ATTRIBUTE",
      "IHE_EMPTY_INPUT",
      "IHE_INVALID_UTF8",
      "IHE_MALFORMED_MARKUP",
      "IHE_MISMATCHED_END_TAG",
      "IHE_NO_ROOT_ELEMENT",
      "IHE_UNCLOSED_ELEMENT",
      "IHE_UNSUPPORTED_ENCODING",
    ]);
  });

  it("lists the profile codes", () => {
    expect(sortedCodeSet(IHE_PROFILE_CODES)).toEqual([
      "IHE_INVALID_EXPECTED_WARNING",
      "IHE_INVALID_PROFILE_NAME",
    ]);
  });

  it("lists the message kinds", () => {
    expect(sortedCodeSet(IHE_MESSAGE_KINDS)).toEqual([
      "XCA_QUERY_REQUEST",
      "XCA_QUERY_RESPONSE",
      "XCA_RETRIEVE_REQUEST",
      "XCA_RETRIEVE_RESPONSE",
      "XCPD_ACKNOWLEDGEMENT",
      "XCPD_DISCOVERY_REQUEST",
      "XCPD_DISCOVERY_RESPONSE",
      "XDR_PROVIDE_REQUEST",
      "XDR_PROVIDE_RESPONSE",
    ]);
  });

  it("gives every code the package's prefix, as a key equal to its value", () => {
    for (const registry of [IHE_WARNING_CODES, IHE_FATAL_CODES, IHE_PROFILE_CODES]) {
      for (const [key, value] of Object.entries(registry)) {
        expect(value).toBe(key);
        expect(value.startsWith("IHE_"), value).toBe(true);
      }
    }
    for (const [key, value] of Object.entries(IHE_MESSAGE_KINDS)) expect(value).toBe(key);
  });
});
