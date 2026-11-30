import { describe, expect, it } from "vitest";

import {
  IHE_FATAL_CODES,
  IHE_WARNING_CODES,
  IheParseError,
  parseIhe,
  type IheWarning,
} from "../src/index.js";

import { envelope, thrown } from "./helpers/messages.js";

/** The codes of a lenient parse's warnings. */
const codes = (raw: string | Uint8Array): string[] =>
  parseIhe(raw).warnings.map((warning) => warning.code);

describe("parseIhe input", () => {
  it("reads a spec-clean envelope with no warning", () => {
    const document = parseIhe(envelope());
    expect(document.warnings).toEqual([]);
    expect(document.message).toEqual({ kind: "XCA_QUERY_REQUEST", transaction: "ITI-38" });
  });

  it("reads UTF-8 bytes as it reads text", () => {
    const raw = envelope({ body: "<note>é</note>" });
    expect(parseIhe(new TextEncoder().encode(raw))).toEqual(parseIhe(raw));
  });

  it("records a byte order mark apart from the tree, in text and in bytes", () => {
    const text = parseIhe("\u{feff}<note/>");
    expect(text.byteOrderMark).toBe(true);
    expect(text.prolog).toEqual([]);
    const bytes = parseIhe(Uint8Array.of(0xef, 0xbb, 0xbf, ...new TextEncoder().encode("<note/>")));
    expect(bytes).toEqual(text);
    expect(parseIhe("<note/>").byteOrderMark).toBe(false);
  });

  it("throws the empty-input fatal on an empty string and on empty bytes", () => {
    for (const raw of ["", new Uint8Array()]) {
      const error = thrown(() => parseIhe(raw));
      expect(error).toBeInstanceOf(IheParseError);
      expect(error).toMatchObject({
        name: "IheParseError",
        code: IHE_FATAL_CODES.IHE_EMPTY_INPUT,
        message: "The payload is empty.",
        position: { offset: 0, line: 1, column: 1 },
      });
    }
  });

  it("throws the UTF-8 fatal on bytes that are not UTF-8, in lenient mode too", () => {
    const error = thrown(() => parseIhe(Uint8Array.of(0x3c, 0xff, 0x3e)));
    expect(error).toBeInstanceOf(IheParseError);
    expect(error).toMatchObject({
      code: IHE_FATAL_CODES.IHE_INVALID_UTF8,
      message: "The payload bytes are not valid UTF-8.",
      position: { offset: 0, line: 1, column: 1 },
    });
  });
});

describe("the declared encoding", () => {
  const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

  it("refuses bytes whose declaration names an encoding other than UTF-8", () => {
    for (const encoding of ["ISO-8859-1", "UTF-16", "windows-1252"]) {
      const raw = `<?xml version="1.0" encoding="${encoding}"?><note/>`;
      expect(
        thrown(() => parseIhe(bytes(raw))),
        encoding,
      ).toMatchObject({
        code: IHE_FATAL_CODES.IHE_UNSUPPORTED_ENCODING,
        message: "The XML declaration names an encoding other than UTF-8.",
        position: { offset: 0, line: 1, column: 1 },
      });
    }
  });

  it("points at a declaration that is not at the start", () => {
    const raw = `<note/><?xml version="1.0" encoding='latin1'?>`;
    expect(thrown(() => parseIhe(bytes(raw)))).toMatchObject({
      code: IHE_FATAL_CODES.IHE_UNSUPPORTED_ENCODING,
      position: { offset: 7 },
    });
  });

  it("reads bytes declared UTF-8, in any case, or with no encoding declared", () => {
    for (const declaration of [
      '<?xml version="1.0" encoding="UTF-8"?>',
      "<?xml version='1.0' encoding='utf8'?>",
      '<?xml version="1.0"?>',
      "",
    ]) {
      expect(() => parseIhe(bytes(`${declaration}<note/>`)), declaration).not.toThrow();
    }
  });

  it("leaves text alone, which the caller has already decoded", () => {
    expect(parseIhe('<?xml version="1.0" encoding="ISO-8859-1"?><note/>').root.name).toBe("note");
  });

  it("reads the encoding pseudo-attribute, not a word that ends in it", () => {
    const raw = '<?xml version="1.0" xencoding="latin1"?><note/>';
    expect(() => parseIhe(bytes(raw))).not.toThrow();
  });
});

describe("positions", () => {
  it("counts lines at a line feed, a carriage return, and the two together", () => {
    const raw = "<note>\nA\r\nB\rC &</note>";
    const [warning] = parseIhe(raw).warnings;
    expect(warning?.code).toBe(IHE_WARNING_CODES.IHE_BARE_AMPERSAND);
    expect(warning?.position).toEqual({ offset: 14, line: 4, column: 3 });
  });

  it("finds the line of each of many warnings", () => {
    const lines = Array.from({ length: 9 }, (_v, index) => `${"x".repeat(index)}&`);
    const document = parseIhe(`<note>${lines.join("\n")}</note>`);
    const found = document.warnings.filter((warning) => warning.code === "IHE_BARE_AMPERSAND");
    expect(found.map((warning) => warning.position.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(found.map((warning) => warning.position.column)).toEqual([7, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("counts offsets after a byte order mark", () => {
    expect(parseIhe("\u{feff}<note>&</note>").warnings[0]?.position).toEqual({
      offset: 6,
      line: 1,
      column: 7,
    });
  });
});

describe("strict mode", () => {
  it("throws at the first warning, with that warning's code, message and position", () => {
    const error = thrown(() => parseIhe("<note>\n&</note>", { strict: true }));
    expect(error).toBeInstanceOf(IheParseError);
    expect(error).toMatchObject({
      code: IHE_WARNING_CODES.IHE_BARE_AMPERSAND,
      message: "An ampersand begins no reference; it was kept as written.",
      position: { offset: 7, line: 2, column: 1 },
    });
  });

  it("parses a spec-clean message as lenient mode does", () => {
    expect(parseIhe(envelope(), { strict: true })).toEqual(parseIhe(envelope()));
  });

  it("does not throw on a warning when strict is false", () => {
    expect(parseIhe("<note/>", { strict: false }).warnings).toHaveLength(2);
  });
});

describe("onWarning", () => {
  it("is called once per warning, in order, after the warning is recorded", () => {
    const seen: IheWarning[] = [];
    const document = parseIhe("<note>&</note>", { onWarning: (w) => seen.push(w) });
    expect(seen).toEqual(document.warnings);
    expect(seen.map((w) => w.code)).toEqual([
      IHE_WARNING_CODES.IHE_BARE_AMPERSAND,
      IHE_WARNING_CODES.IHE_NOT_SOAP_ENVELOPE,
      IHE_WARNING_CODES.IHE_UNKNOWN_MESSAGE,
    ]);
  });

  it("cannot fail the parse by throwing", () => {
    const document = parseIhe("<note/>", {
      onWarning: () => {
        throw new Error("the caller's handler");
      },
    });
    expect(document.warnings).toHaveLength(2);
  });

  it("is called before strict mode throws", () => {
    const seen: string[] = [];
    thrown(() => parseIhe("<note/>", { strict: true, onWarning: (w) => seen.push(w.code) }));
    expect(seen).toEqual([IHE_WARNING_CODES.IHE_NOT_SOAP_ENVELOPE]);
  });
});

describe("the returned document", () => {
  it("is frozen at every level", () => {
    const document = parseIhe(
      envelope({ body: '<x:item xmlns:x="urn:example:x" a="1">t&amp;</x:item>' }),
    );
    const payload = document.payload;
    const warning = document.warnings[0];
    expect(warning?.code).toBe("IHE_UNKNOWN_MESSAGE");
    for (const part of [
      document,
      document.prolog,
      document.root,
      document.root.attributes,
      document.root.attributes[0],
      document.root.children,
      document.soap,
      payload,
      payload?.children,
      payload?.children[0],
      parseIhe(envelope()).message,
      document.warnings,
      warning,
      warning?.position,
    ]) {
      expect(part).toBeDefined();
      expect(Object.isFrozen(part)).toBe(true);
    }
  });

  it("gives a parse error's position as its own copy", () => {
    const error = thrown(() => parseIhe("<a>"));
    expect(error).toMatchObject({ code: "IHE_UNCLOSED_ELEMENT", position: { offset: 0 } });
  });

  it("names every warning code it emits from the registry", () => {
    const all = new Set<string>(Object.values(IHE_WARNING_CODES));
    expect(codes("<z:note>&amp;&</z:note>").every((code) => all.has(code))).toBe(true);
  });
});
