import { describe, expect, it } from "vitest";

import { parseIhe, serializeIhe } from "../src/index.js";

import { envelope, queryRequest } from "./helpers/messages.js";

describe("serializeIhe", () => {
  it("writes back exactly what was read, deviations included", () => {
    for (const raw of [
      envelope(),
      "\u{feff}<?xml version='1.0'?>\r\n<!--c-->\n<a  x = 'A &amp; B'\n>t &nbsp; & <![CDATA[1\r\n2]]><b/><?pi  d ?></a >\n<!--e-->\n",
      "<a/>",
      '<p:a xmlns:p="urn:example:p"><z:b/></p:a>',
    ]) {
      expect(serializeIhe(parseIhe(raw)), JSON.stringify(raw)).toBe(raw);
    }
  });

  it("writes the faithful form when normalize is false", () => {
    const raw = "<a ></a>";
    expect(serializeIhe(parseIhe(raw), { normalize: false })).toBe(raw);
  });

  it("writes the normal form on request", () => {
    const raw =
      "\u{feff}\n<?xml version='1.0'?>\n<!--c-->\n<a  x = 'A &amp; B\"\t\n&#13;' y='&lt;'>t\r\n &nbsp; & &gt; &#13;<![CDATA[1\r\n2]]><b></b><?pi  d ?><?pj?></a >\n";
    expect(serializeIhe(parseIhe(raw), { normalize: true })).toBe(
      '<?xml version=\'1.0\'?><!--c--><a x="A &amp; B&quot;  &#13;" y="&lt;">t\n &amp;nbsp; &amp; &gt; &#13;<![CDATA[1\n2]]><b/><?pi d ?><?pj?></a>',
    );
  });

  it("writes a normal form that reads back to the same values", () => {
    const document = parseIhe(
      envelope({ body: queryRequest('<v a="1&#9;2&#10;3&#13;4&quot;&lt;&amp;">x &lt; y</v>') }),
    );
    const again = parseIhe(serializeIhe(document, { normalize: true }));
    expect(again.message).toEqual(document.message);
    expect(again.payload?.children[0]).toMatchObject({
      attributes: [{ name: "a", value: '1\t2\n3\r4"<&' }],
      children: [{ type: "text", value: "x < y" }],
    });
  });
});
