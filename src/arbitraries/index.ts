/**
 * fast-check generators for IHE cross-community exchange messages, at `@cosyte/ihe/arbitraries`.
 * We use them to test this library, and you can use them to test code you build on it.
 *
 * `fast-check` is an optional peer dependency: install it to use this entry point. The main entry
 * point, `@cosyte/ihe`, never loads it.
 *
 * Every generated value is synthetic and random: element names from a short fixed list, and short
 * runs of letters and digits, nothing shaped like a person's name, a date of birth or an
 * identifier.
 *
 * @example
 * ```ts
 * import fc from "fast-check";
 * import { parseIhe, serializeIhe } from "@cosyte/ihe";
 * import { specCleanIheText } from "@cosyte/ihe/arbitraries";
 *
 * fc.assert(
 *   fc.property(specCleanIheText(), (raw) => serializeIhe(parseIhe(raw)) === raw),
 * );
 * ```
 *
 * @packageDocumentation
 */

import fc from "fast-check";

import { messageDefinitions } from "../model/messages.js";

const SOAP_12 = "http://www.w3.org/2003/05/soap-envelope";
const SOAP_11 = "http://schemas.xmlsoap.org/soap/envelope/";
const WS_ADDRESSING = "http://www.w3.org/2005/08/addressing";

/** The element names generated content uses. */
const NAMES = ["item", "entry", "value", "code", "slot", "note", "part", "list"];

/** Plain characters: no markup, no reference, no line end. */
const PLAIN = [..."ABCDEFabcdef0123456789 .,:_"];

/** The pieces generated text is made of: plain characters, references, and line ends. */
const TEXT_UNITS = [...PLAIN, "&amp;", "&lt;", "&gt;", "&quot;", "&apos;", "&#65;", "&#x42;"];

/** A run of generated text with no line end in it. */
const plainText = (): fc.Arbitrary<string> =>
  fc.string({ unit: fc.constantFrom(...TEXT_UNITS), maxLength: 10 });

/** Up to three attributes, each named once, written with a space before each. */
const attributes = (): fc.Arbitrary<string> =>
  fc
    .uniqueArray(fc.tuple(fc.constantFrom(...NAMES), plainText()), {
      selector: ([name]) => name,
      maxLength: 3,
    })
    .map((pairs) => pairs.map(([key, value]) => ` ${key}="${value}"`).join(""));

/** A node that holds no element: text, a comment, a CDATA section, or an empty element. */
function leaf(): fc.Arbitrary<string> {
  return fc.oneof(
    fc.string({ unit: fc.constantFrom(...TEXT_UNITS, "\n", "\r\n", "\t"), maxLength: 10 }),
    fc.string({ unit: fc.constantFrom(...PLAIN), maxLength: 10 }).map((t) => `<!--${t}-->`),
    fc
      .string({ unit: fc.constantFrom(...PLAIN, "<", "&", ">"), maxLength: 10 })
      .map((t) => `<![CDATA[${t}]]>`),
    fc
      .tuple(fc.constantFrom(...NAMES), attributes())
      .map(([name, written]) => `<${name}${written}/>`),
  );
}

/** One node of generated content, written as spec-clean XML, nesting at most `depth` elements. */
function content(depth: number): fc.Arbitrary<string> {
  if (depth === 0) return leaf();
  const element = fc
    .tuple(fc.constantFrom(...NAMES), attributes(), fc.array(content(depth - 1), { maxLength: 4 }))
    .map(([name, written, children]) => `<${name}${written}>${children.join("")}</${name}>`);
  return fc.oneof(leaf(), element);
}

/** Everything that decides how a generated message is written. */
interface Shape {
  readonly message: { readonly namespace: string; readonly localName: string };
  readonly action: string;
  readonly soapPrefix: string;
  readonly addressingPrefix: string;
  readonly payloadPrefix: string;
  readonly declaration: boolean;
  readonly indent: string;
  readonly messageId: boolean;
  readonly children: readonly string[];
}

/** The deviations a messy message may carry, each one a warning the parser tolerates. */
interface Deviations {
  readonly soap11: boolean;
  readonly noAction: boolean;
  readonly wrongAction: boolean;
  readonly unknownPayload: boolean;
  readonly bareAmpersand: boolean;
  readonly unresolvedReference: boolean;
  readonly undeclaredPrefix: boolean;
  readonly lessThanInAttribute: boolean;
  readonly noEnvelope: boolean;
  /** How many payload elements the body holds, or -1 for an envelope with no body. */
  readonly body: number;
  readonly misplacedDeclaration: boolean;
}

const CLEAN: Deviations = {
  soap11: false,
  noAction: false,
  wrongAction: false,
  unknownPayload: false,
  bareAmpersand: false,
  unresolvedReference: false,
  undeclaredPrefix: false,
  lessThanInAttribute: false,
  noEnvelope: false,
  body: 1,
  misplacedDeclaration: false,
};

/** A recognized message, with one of the actions its transaction gives it. */
const messageAndAction = (): fc.Arbitrary<Pick<Shape, "message" | "action">> =>
  fc
    .constantFrom(...messageDefinitions())
    .chain((message) => fc.constantFrom(...message.actions).map((action) => ({ message, action })));

const shape = (): fc.Arbitrary<Shape> =>
  fc
    .tuple(
      messageAndAction(),
      fc.record({
        soapPrefix: fc.constantFrom("soap", "s", "env"),
        addressingPrefix: fc.constantFrom("wsa", "a"),
        payloadPrefix: fc.constantFrom("", "p", "ns1"),
        declaration: fc.boolean(),
        indent: fc.constantFrom("", "\n", "\r\n  "),
        messageId: fc.boolean(),
        children: fc.array(content(2), { maxLength: 4 }),
      }),
    )
    .map(([chosen, rest]) => ({ ...chosen, ...rest }));

/** Write a message of a shape, with the deviations asked for. */
function write(shape: Shape, deviations: Deviations): string {
  const { namespace, localName } = deviations.unknownPayload
    ? { namespace: "urn:example:unknown", localName: "UnknownRequest" }
    : shape.message;
  const action = deviations.wrongAction ? "urn:example:action" : shape.action;
  const { soapPrefix: s, addressingPrefix: a, payloadPrefix: p, indent: n } = shape;
  const children = [...shape.children];
  if (deviations.bareAmpersand) children.push("A & B");
  if (deviations.unresolvedReference) children.push("A&nbsp;B");
  if (deviations.undeclaredPrefix) children.push("<zz:item/>");
  if (deviations.lessThanInAttribute) children.push('<item note="A<B"/>');

  const name = p === "" ? localName : `${p}:${localName}`;
  const declare = p === "" ? `xmlns="${namespace}"` : `xmlns:${p}="${namespace}"`;
  const payload = `<${name} ${declare}>${children.join("")}</${name}>`;
  const declaration = shape.declaration ? '<?xml version="1.0" encoding="UTF-8"?>' : "";
  const lead = deviations.misplacedDeclaration ? `${n} ` : "";
  if (deviations.noEnvelope) return `${lead}${declaration}${n}${payload}${n}`;

  const envelope = deviations.soap11 ? SOAP_11 : SOAP_12;
  const headerParts: string[] = [];
  if (!deviations.noAction) {
    headerParts.push(`<${a}:Action ${s}:mustUnderstand="true">${action}</${a}:Action>`);
  }
  if (shape.messageId) {
    headerParts.push(
      `<${a}:MessageID>urn:uuid:00000000-0000-4000-8000-000000000000</${a}:MessageID>`,
    );
  }
  const header = headerParts.map((part) => n + part).join("");
  const copies = deviations.body;
  const body = copies < 0 ? "" : `${n}<${s}:Body>${n}${payload.repeat(copies)}${n}</${s}:Body>`;
  return (
    `${lead}${declaration}${n}` +
    `<${s}:Envelope xmlns:${s}="${envelope}" xmlns:${a}="${WS_ADDRESSING}">` +
    `${n}<${s}:Header>${header}${n}</${s}:Header>${body}${n}</${s}:Envelope>${n}`
  );
}

/**
 * The name of a message this release recognizes, from `IHE_MESSAGE_KINDS`.
 *
 * @returns The generator.
 * @example
 * ```ts
 * import fc from "fast-check";
 * import { IHE_MESSAGE_KINDS } from "@cosyte/ihe";
 * import { iheMessageKind } from "@cosyte/ihe/arbitraries";
 *
 * const [kind = "XCA_QUERY_REQUEST"] = fc.sample(iheMessageKind(), 1);
 * Object.values(IHE_MESSAGE_KINDS).includes(kind); // => true
 * ```
 */
export function iheMessageKind(): fc.Arbitrary<string> {
  return fc.constantFrom(...messageDefinitions().map((definition) => definition.kind));
}

/**
 * A spec-clean message: a SOAP 1.2 envelope whose header carries the WS-Addressing action of a
 * recognized message, and whose body carries that message with generated content. It parses with
 * no warning.
 *
 * @returns The generator.
 * @example
 * ```ts
 * import fc from "fast-check";
 * import { parseIhe } from "@cosyte/ihe";
 * import { specCleanIheText } from "@cosyte/ihe/arbitraries";
 *
 * const [raw = ""] = fc.sample(specCleanIheText(), 1);
 * parseIhe(raw).warnings.length; // => 0
 * ```
 */
export function specCleanIheText(): fc.Arbitrary<string> {
  return shape().map((generated) => write(generated, CLEAN));
}

/**
 * A message with the deviations the parser tolerates: SOAP 1.1, a missing or wrong action, an
 * unknown message, a bare `&`, an unresolved reference, an undeclared prefix, a `<` in an
 * attribute value, no envelope, a body with no element, two or none, and a declaration after
 * white space, in any combination. It parses without throwing.
 *
 * @returns The generator.
 * @example
 * ```ts
 * import fc from "fast-check";
 * import { parseIhe } from "@cosyte/ihe";
 * import { messyIheText } from "@cosyte/ihe/arbitraries";
 *
 * const [raw = ""] = fc.sample(messyIheText(), 1);
 * parseIhe(raw).root.type; // => "element"
 * ```
 */
export function messyIheText(): fc.Arbitrary<string> {
  const deviations: fc.Arbitrary<Deviations> = fc.record({
    soap11: fc.boolean(),
    noAction: fc.boolean(),
    wrongAction: fc.boolean(),
    unknownPayload: fc.boolean(),
    bareAmpersand: fc.boolean(),
    unresolvedReference: fc.boolean(),
    undeclaredPrefix: fc.boolean(),
    lessThanInAttribute: fc.boolean(),
    noEnvelope: fc.boolean(),
    body: fc.constantFrom(1, 2, 0, -1),
    misplacedDeclaration: fc.boolean(),
  });
  return fc.tuple(shape(), deviations).map(([generated, chosen]) => write(generated, chosen));
}

/**
 * Hostile input: any string, a string drawn mostly from markup characters, a messy message, or a
 * messy message cut short. A lenient parse of any of them throws only a fatal code.
 *
 * @returns The generator.
 * @example
 * ```ts
 * import fc from "fast-check";
 * import { hostileIheText } from "@cosyte/ihe/arbitraries";
 *
 * typeof fc.sample(hostileIheText(), 1)[0]; // => "string"
 * ```
 */
export function hostileIheText(): fc.Arbitrary<string> {
  return fc.oneof(
    fc.string(),
    fc.string({ unit: fc.constantFrom(..."<>/!?&;=\"'-[]:# \nab") }),
    messyIheText(),
    messyIheText().chain((raw) => fc.nat(raw.length).map((cut) => raw.slice(0, cut))),
  );
}
