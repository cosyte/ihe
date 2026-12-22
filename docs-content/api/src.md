# src

`@cosyte/ihe`: our IHE cross-community exchange parser. It reads the XML of a SOAP message,
reads the envelope, and recognizes the patient discovery, query, retrieve and
provide-and-register messages in its body. A parse is lenient by default and returns a
deep-frozen document with the warnings on it; `strict: true` throws at the first warning
instead. A vendor profile marks the warnings a sender is known to produce, and the serializer
writes back what was read. Generators for property tests are at `@cosyte/ihe/arbitraries`.

## Classes

### IheParseError

The error a parse throws: on a fatal code in every mode, and on the first warning under
`strict: true`, with that warning's code. It carries a code and a position, never a snippet of
the payload.

#### Example

```ts
import { parseIhe, IheParseError } from "@cosyte/ihe";

let caught: unknown;
try {
  parseIhe("<note>A & B</note>", { strict: true });
} catch (error) {
  caught = error;
}
caught instanceof IheParseError && caught.code; // => "IHE_BARE_AMPERSAND"
```

#### Extends

- `Error`

#### Constructors

##### Constructor

> **new IheParseError**(`code`, `message`, `position`): [`IheParseError`](#iheparseerror)

###### Parameters

###### code

[`IheFatalCode`](#ihefatalcode) \| [`IheWarningCode`](#ihewarningcode-1)

The fatal or warning code.

###### message

`string`

The code's message.

###### position

[`IhePosition`](#iheposition)

Where the parse stopped.

###### Returns

[`IheParseError`](#iheparseerror)

###### Overrides

`Error.constructor`

#### Properties

##### code

> `readonly` **code**: [`IheFatalCode`](#ihefatalcode) \| [`IheWarningCode`](#ihewarningcode-1)

A fatal code, or under `strict: true` the code of the warning that stopped the parse.

##### position

> `readonly` **position**: [`IhePosition`](#iheposition)

Where the parse stopped.

***

### IheProfileError

The error `defineIheProfile` throws for a definition it refuses.

#### Example

```ts
import { defineIheProfile, IheProfileError } from "@cosyte/ihe";

let caught: unknown;
try {
  defineIheProfile({ name: "vendor", expectedWarnings: ["NOT_A_CODE" as never] });
} catch (error) {
  caught = error;
}
caught instanceof IheProfileError && caught.code; // => "IHE_INVALID_EXPECTED_WARNING"
```

#### Extends

- `Error`

#### Constructors

##### Constructor

> **new IheProfileError**(`code`): [`IheProfileError`](#iheprofileerror)

###### Parameters

###### code

[`IheProfileCode`](#iheprofilecode)

Why the definition was refused.

###### Returns

[`IheProfileError`](#iheprofileerror)

###### Overrides

`Error.constructor`

#### Properties

##### code

> `readonly` **code**: [`IheProfileCode`](#iheprofilecode)

Why the definition was refused.

## Interfaces

### IheAttribute

An attribute of an element, with its name split and resolved and its value decoded.

`value` is the value as XML reads it: references resolved, and each tab, line feed and carriage
return written literally read as a space. A reference the parser cannot resolve is kept in
`value` as written, with a warning. The element's `openTag` keeps the attribute as written.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const [attribute] = parseIhe('<item code="A&amp;B"/>').root.attributes;
attribute?.name; // => "code"
attribute?.value; // => "A&B"
```

#### Properties

##### localName

> `readonly` **localName**: `string`

The name without its prefix.

##### name

> `readonly` **name**: `string`

The qualified name as written, such as `soap:mustUnderstand`.

##### namespace?

> `readonly` `optional` **namespace?**: `string`

The namespace the prefix is bound to. Absent for a name without a prefix, which XML puts in no
namespace, and for a prefix nothing declares.

##### prefix?

> `readonly` `optional` **prefix?**: `string`

The prefix, when the name has one.

##### value

> `readonly` **value**: `string`

The value, decoded.

***

### IheCData

A CDATA section. `value` is its content with line ends read as XML reads them; `raw` is the
whole section as written, `<![CDATA[` and `]]>` included.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const [section] = parseIhe("<note><![CDATA[1 < 2]]></note>").root.children;
section?.type === "cdata" && section.value; // => "1 < 2"
```

#### Properties

##### raw

> `readonly` **raw**: `string`

The section as written.

##### type

> `readonly` **type**: `"cdata"`

Marks the node as a CDATA section.

##### value

> `readonly` **value**: `string`

The section's content.

***

### IheComment

A comment. `value` is the text between `<!--` and `-->`, as written.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const [comment] = parseIhe("<note><!-- synthetic --></note>").root.children;
comment?.type === "comment" && comment.value; // => " synthetic "
```

#### Properties

##### type

> `readonly` **type**: `"comment"`

Marks the node as a comment.

##### value

> `readonly` **value**: `string`

The comment's text.

***

### IheDocument

A parsed IHE message: the XML tree as written, the SOAP envelope read from it, what the message
was recognized as, and the warnings the lenient parse recorded. Deep-frozen: nothing in it can
be changed in place.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const document = parseIhe(
  '<RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/>',
);
document.message?.kind; // => "XCA_RETRIEVE_REQUEST"
document.warnings.map((warning) => warning.code); // => ["IHE_NOT_SOAP_ENVELOPE"]
```

#### Properties

##### byteOrderMark

> `readonly` **byteOrderMark**: `boolean`

Whether the text began with a byte order mark, which the tree does not hold.

##### epilog

> `readonly` **epilog**: readonly [`IheNode`](#ihenode)[]

The nodes after the root element, in document order.

##### message?

> `readonly` `optional` **message?**: [`IheMessage`](#ihemessage)

What the payload was recognized as. Absent when it is no message this release knows.

##### payload?

> `readonly` `optional` **payload?**: [`IheElement`](#iheelement)

The element that carries the message: the first element in the SOAP body, or the root when
the root is not an envelope. Absent when the body holds no element or the envelope no body.

##### prolog

> `readonly` **prolog**: readonly [`IheNode`](#ihenode)[]

The nodes before the root element, the XML declaration included, in document order.

##### root

> `readonly` **root**: [`IheElement`](#iheelement)

The root element.

##### soap?

> `readonly` `optional` **soap?**: [`IheSoap`](#ihesoap)

The SOAP envelope, when the root element is one.

##### warnings

> `readonly` **warnings**: readonly [`IheWarning`](#ihewarning)[]

What the lenient parse tolerated, in the order it was found.

***

### IheElement

An element: its names, its attributes, its children, and its tags as written.

The names are the message's own text, kept as written: read them as data, never as a label that
is safe to log. `openTag` and `closeTag` keep the markup byte for byte, so the serializer writes
back exactly what was read; `closeTag` is absent for an element written as one empty tag
(`<item/>`).

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const { root } = parseIhe('<a:item xmlns:a="urn:example:a">text</a:item>');
root.localName; // => "item"
root.namespace; // => "urn:example:a"
root.closeTag; // => "</a:item>"
```

#### Properties

##### attributes

> `readonly` **attributes**: readonly [`IheAttribute`](#iheattribute)[]

The attributes, in the order they are written, namespace declarations included.

##### children

> `readonly` **children**: readonly [`IheNode`](#ihenode)[]

The child nodes, in document order.

##### closeTag?

> `readonly` `optional` **closeTag?**: `string`

The end tag as written. Absent for an element written as one empty tag.

##### localName

> `readonly` **localName**: `string`

The name without its prefix.

##### name

> `readonly` **name**: `string`

The qualified name as written, such as `soap:Envelope`.

##### namespace?

> `readonly` `optional` **namespace?**: `string`

The namespace the element is in. Absent when it is in none, or its prefix is not declared.

##### openTag

> `readonly` **openTag**: `string`

The start tag as written, from `<` to `>`, or the whole empty-element tag.

##### prefix?

> `readonly` `optional` **prefix?**: `string`

The prefix, when the name has one.

##### type

> `readonly` **type**: `"element"`

Marks the node as an element.

***

### IheMessage

What a parse recognized the message as.

#### Example

```ts
import type { IheMessage } from "@cosyte/ihe";

const message: IheMessage = { kind: "XCA_QUERY_REQUEST", transaction: "ITI-38" };
```

#### Properties

##### kind

> `readonly` **kind**: [`IheMessageKind`](#ihemessagekind-1)

The message, by its stable name.

##### transaction

> `readonly` **transaction**: [`IheTransaction`](#ihetransaction)

The transaction it belongs to.

***

### IheParseOptions

Options for [parseIhe](#parseihe).

#### Example

```ts
import type { IheParseOptions } from "@cosyte/ihe";

const options: IheParseOptions = { strict: true };
```

#### Properties

##### onWarning?

> `readonly` `optional` **onWarning?**: (`warning`) => `void`

Called once for each warning, in the order they are found, after the warning is recorded. A
handler that throws does not fail the parse.

###### Parameters

###### warning

[`IheWarning`](#ihewarning)

###### Returns

`void`

##### strict?

> `readonly` `optional` **strict?**: `boolean`

Throw an `IheParseError` at the first warning, with that warning's code, rather than record
it. For a sender you trust to be spec-clean. Default `false`.

***

### IhePosition

Where a warning or an error points in an IHE message: the character where the construct it is
about begins.

`offset` counts UTF-16 code units from 0 into the decoded text, after a byte order mark: an index
we assign, so it starts at 0. `line` and `column` count from 1, as an editor does. A line ends at
a line feed, at a carriage return, or at the two together, as XML reads line ends, and `column`
counts UTF-16 code units from the start of the line.

#### Example

```ts
import type { IhePosition } from "@cosyte/ihe";

const start: IhePosition = { offset: 0, line: 1, column: 1 };
```

#### Properties

##### column

> `readonly` **column**: `number`

UTF-16 code units from the start of the line, counted from 1.

##### line

> `readonly` **line**: `number`

The line, counted from 1.

##### offset

> `readonly` **offset**: `number`

UTF-16 code units from the start of the text, counted from 0.

***

### IheProcessingInstruction

A processing instruction, the XML declaration included: its target, its data, and its markup
as written. `data` is what follows the target and the white space after it.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const [declaration] = parseIhe('<?xml version="1.0"?><note/>').prolog;
declaration?.type === "processing-instruction" && declaration.target; // => "xml"
```

#### Properties

##### data

> `readonly` **data**: `string`

The data after the target.

##### raw

> `readonly` **raw**: `string`

The instruction as written, from `<?` to `?>`.

##### target

> `readonly` **target**: `string`

The target, such as `xml` for the XML declaration.

##### type

> `readonly` **type**: `"processing-instruction"`

Marks the node as a processing instruction.

***

### IheProfile

A vendor profile: what one sender is known to send. A profile marks a warning as expected, so a
caller can alert only on the rest; it never removes a warning from a parse. Deep-frozen.

#### Example

```ts
import { defineIheProfile } from "@cosyte/ihe";

defineIheProfile({ name: "gateway-a" }).expectedWarnings; // => []
```

#### Properties

##### expectedWarnings

> `readonly` **expectedWarnings**: readonly [`IheWarningCode`](#ihewarningcode-1)[]

The warning codes this sender is known to produce, sorted, each once.

##### name

> `readonly` **name**: `string`

The profile's name.

***

### IheProfileInput

What a profile definition takes.

#### Example

```ts
import type { IheProfileInput } from "@cosyte/ihe";

const input: IheProfileInput = { name: "gateway-a", expectedWarnings: ["IHE_SOAP_11_ENVELOPE"] };
```

#### Properties

##### expectedWarnings?

> `readonly` `optional` **expectedWarnings?**: readonly [`IheWarningCode`](#ihewarningcode-1)[]

The warning codes this sender is known to produce.

##### name

> `readonly` **name**: `string`

A name for the profile: 1 to 64 letters, digits, `.`, `_` or `-`.

***

### IheSerializeOptions

Options for [serializeIhe](#serializeihe).

#### Example

```ts
import type { IheSerializeOptions } from "@cosyte/ihe";

const options: IheSerializeOptions = { normalize: true };
```

#### Properties

##### normalize?

> `readonly` `optional` **normalize?**: `boolean`

Write the normal form rather than what was read: tags rewritten from their names and decoded
attribute values, an element with no children written as one empty tag, text and values
escaped afresh, white space outside the root element and the byte order mark dropped. Default
`false`.

***

### IheSoap

The SOAP envelope a message travels in, when the root element is one.

`header`, `body` and `payload` are the elements in the document tree, not copies.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const { soap } = parseIhe(
  '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Body/></s:Envelope>',
);
soap?.version; // => "1.2"
```

#### Properties

##### action?

> `readonly` `optional` **action?**: `string`

The text of the first WS-Addressing `Action` in the header, decoded and kept as written, white
space included. Absent when the header has no `Action`.

##### body?

> `readonly` `optional` **body?**: [`IheElement`](#iheelement)

The first `Body` child of the envelope, if there is one.

##### header?

> `readonly` `optional` **header?**: [`IheElement`](#iheelement)

The first `Header` child of the envelope, if there is one.

##### version

> `readonly` **version**: `"1.1"` \| `"1.2"`

The SOAP version the envelope's namespace names. IHE requires 1.2.

***

### IheText

Character data between markup.

`value` is the text as XML reads it: references resolved, and each carriage return, alone or
before a line feed, read as one line feed. A reference the parser cannot resolve is kept in
`value` as written, with a warning. `raw` is the text as written.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const [text] = parseIhe("<note>1 &lt; 2</note>").root.children;
text?.type === "text" && text.value; // => "1 < 2"
```

#### Properties

##### raw

> `readonly` **raw**: `string`

The text as written.

##### type

> `readonly` **type**: `"text"`

Marks the node as text.

##### value

> `readonly` **value**: `string`

The text, decoded.

***

### IheWarning

What a lenient parse tolerated: plain, frozen data with a stable code, a message from that
code's registry entry, and a position. It is never an `Error`, and it never carries a value from
the payload.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const [warning] = parseIhe("<note>\n  A & B\n</note>").warnings;
warning?.position; // => { offset: 11, line: 2, column: 5 }
```

#### Properties

##### code

> `readonly` **code**: [`IheWarningCode`](#ihewarningcode-1)

The stable code.

##### message

> `readonly` **message**: `string`

A sentence from the code's registry entry. It holds no value from the payload.

##### position

> `readonly` **position**: [`IhePosition`](#iheposition)

Where the deviation begins.

***

### IheWarningPartition

A parse's warnings, split by a profile into the ones it expects and the rest.

#### Example

```ts
import type { IheWarningPartition } from "@cosyte/ihe";

const partition: IheWarningPartition = { expected: [], unexpected: [] };
```

#### Properties

##### expected

> `readonly` **expected**: readonly [`IheWarning`](#ihewarning)[]

The warnings whose code the profile expects, in the order the parse recorded them.

##### unexpected

> `readonly` **unexpected**: readonly [`IheWarning`](#ihewarning)[]

Every other warning, in the order the parse recorded them.

## Type Aliases

### IheFatalCode

> **IheFatalCode** = *typeof* [`IHE_FATAL_CODES`](#ihe_fatal_codes)\[keyof *typeof* [`IHE_FATAL_CODES`](#ihe_fatal_codes)\]

A value from [IHE\_FATAL\_CODES](#ihe_fatal_codes).

#### Example

```ts
import type { IheFatalCode } from "@cosyte/ihe";

const code: IheFatalCode = "IHE_EMPTY_INPUT";
```

***

### IheMessageKind

> **IheMessageKind** = *typeof* [`IHE_MESSAGE_KINDS`](#ihe_message_kinds)\[keyof *typeof* [`IHE_MESSAGE_KINDS`](#ihe_message_kinds)\]

A value from [IHE\_MESSAGE\_KINDS](#ihe_message_kinds).

#### Example

```ts
import type { IheMessageKind } from "@cosyte/ihe";

const kind: IheMessageKind = "XCA_RETRIEVE_REQUEST";
```

***

### IheNode

> **IheNode** = [`IheElement`](#iheelement) \| [`IheText`](#ihetext) \| [`IheCData`](#ihecdata) \| [`IheComment`](#ihecomment) \| [`IheProcessingInstruction`](#iheprocessinginstruction)

Any node of a parsed message. Narrow on `type`.

#### Example

```ts
import { parseIhe, type IheNode } from "@cosyte/ihe";

const kinds = parseIhe("<a>x<b/><!--c--></a>").root.children.map((node: IheNode) => node.type);
kinds; // => ["text", "element", "comment"]
```

***

### IheProfileCode

> **IheProfileCode** = *typeof* [`IHE_PROFILE_CODES`](#ihe_profile_codes)\[keyof *typeof* [`IHE_PROFILE_CODES`](#ihe_profile_codes)\]

A value from [IHE\_PROFILE\_CODES](#ihe_profile_codes).

#### Example

```ts
import type { IheProfileCode } from "@cosyte/ihe";

const code: IheProfileCode = "IHE_INVALID_PROFILE_NAME";
```

***

### IheTransaction

> **IheTransaction** = `"ITI-38"` \| `"ITI-39"` \| `"ITI-41"` \| `"ITI-55"`

The IHE transaction a recognized message belongs to, by its number in the IT Infrastructure
Technical Framework.

#### Example

```ts
import type { IheTransaction } from "@cosyte/ihe";

const transaction: IheTransaction = "ITI-38";
```

***

### IheWarningCode

> **IheWarningCode** = *typeof* [`IHE_WARNING_CODES`](#ihe_warning_codes)\[keyof *typeof* [`IHE_WARNING_CODES`](#ihe_warning_codes)\]

A value from [IHE\_WARNING\_CODES](#ihe_warning_codes).

#### Example

```ts
import type { IheWarningCode } from "@cosyte/ihe";

const code: IheWarningCode = "IHE_MISSING_ACTION";
```

## Variables

### IHE\_FATAL\_CODES

> `const` **IHE\_FATAL\_CODES**: `object`

The fatal codes: input a parse cannot turn into a structure, which throws in every mode. Each
key equals its value. The set is open, as the warning codes are.

#### Type Declaration

##### IHE\_CONTENT\_OUTSIDE\_ROOT

> `readonly` **IHE\_CONTENT\_OUTSIDE\_ROOT**: `"IHE_CONTENT_OUTSIDE_ROOT"` = `"IHE_CONTENT_OUTSIDE_ROOT"`

Text other than white space, a CDATA section, or a second element outside the root element.

##### IHE\_DEPTH\_LIMIT

> `readonly` **IHE\_DEPTH\_LIMIT**: `"IHE_DEPTH_LIMIT"` = `"IHE_DEPTH_LIMIT"`

Elements nested deeper than the parser reads, 256 levels.

##### IHE\_DOCTYPE\_REFUSED

> `readonly` **IHE\_DOCTYPE\_REFUSED**: `"IHE_DOCTYPE_REFUSED"` = `"IHE_DOCTYPE_REFUSED"`

A document type declaration. It is refused, since it can define entities and fetch files.

##### IHE\_DUPLICATE\_ATTRIBUTE

> `readonly` **IHE\_DUPLICATE\_ATTRIBUTE**: `"IHE_DUPLICATE_ATTRIBUTE"` = `"IHE_DUPLICATE_ATTRIBUTE"`

One element names the same attribute twice.

##### IHE\_EMPTY\_INPUT

> `readonly` **IHE\_EMPTY\_INPUT**: `"IHE_EMPTY_INPUT"` = `"IHE_EMPTY_INPUT"`

The payload holds no characters at all.

##### IHE\_INVALID\_UTF8

> `readonly` **IHE\_INVALID\_UTF8**: `"IHE_INVALID_UTF8"` = `"IHE_INVALID_UTF8"`

The payload was given as bytes that are not UTF-8.

##### IHE\_MALFORMED\_MARKUP

> `readonly` **IHE\_MALFORMED\_MARKUP**: `"IHE_MALFORMED_MARKUP"` = `"IHE_MALFORMED_MARKUP"`

Markup the parser cannot read: a tag, comment, section or instruction cut short or misformed.

##### IHE\_MISMATCHED\_END\_TAG

> `readonly` **IHE\_MISMATCHED\_END\_TAG**: `"IHE_MISMATCHED_END_TAG"` = `"IHE_MISMATCHED_END_TAG"`

An end tag that does not close the element open at that point.

##### IHE\_NO\_ROOT\_ELEMENT

> `readonly` **IHE\_NO\_ROOT\_ELEMENT**: `"IHE_NO_ROOT_ELEMENT"` = `"IHE_NO_ROOT_ELEMENT"`

The text holds no element.

##### IHE\_UNCLOSED\_ELEMENT

> `readonly` **IHE\_UNCLOSED\_ELEMENT**: `"IHE_UNCLOSED_ELEMENT"` = `"IHE_UNCLOSED_ELEMENT"`

The text ends with an element still open.

##### IHE\_UNSUPPORTED\_ENCODING

> `readonly` **IHE\_UNSUPPORTED\_ENCODING**: `"IHE_UNSUPPORTED_ENCODING"` = `"IHE_UNSUPPORTED_ENCODING"`

The payload was given as bytes, and its XML declaration names an encoding other than UTF-8.

#### Example

```ts
import { parseIhe, IheParseError, IHE_FATAL_CODES } from "@cosyte/ihe";

let code: string | undefined;
try {
  parseIhe("");
} catch (error) {
  if (error instanceof IheParseError) code = error.code;
}
code === IHE_FATAL_CODES.IHE_EMPTY_INPUT; // => true
```

***

### IHE\_MESSAGE\_KINDS

> `const` **IHE\_MESSAGE\_KINDS**: `object`

The messages a parse recognizes, by a stable name. Each key equals its value. A message is
recognized by the namespace and local name of the element in the SOAP body, as the IHE IT
Infrastructure Technical Framework, Volume 2, defines them for each transaction.

The set is open: a release may add a message, so a branch over kinds keeps a default case.

#### Type Declaration

##### XCA\_QUERY\_REQUEST

> `readonly` **XCA\_QUERY\_REQUEST**: `"XCA_QUERY_REQUEST"` = `"XCA_QUERY_REQUEST"`

Cross Gateway Query request (ITI-38), `AdhocQueryRequest`.

##### XCA\_QUERY\_RESPONSE

> `readonly` **XCA\_QUERY\_RESPONSE**: `"XCA_QUERY_RESPONSE"` = `"XCA_QUERY_RESPONSE"`

Cross Gateway Query response (ITI-38), `AdhocQueryResponse`.

##### XCA\_RETRIEVE\_REQUEST

> `readonly` **XCA\_RETRIEVE\_REQUEST**: `"XCA_RETRIEVE_REQUEST"` = `"XCA_RETRIEVE_REQUEST"`

Cross Gateway Retrieve request (ITI-39), `RetrieveDocumentSetRequest`.

##### XCA\_RETRIEVE\_RESPONSE

> `readonly` **XCA\_RETRIEVE\_RESPONSE**: `"XCA_RETRIEVE_RESPONSE"` = `"XCA_RETRIEVE_RESPONSE"`

Cross Gateway Retrieve response (ITI-39), `RetrieveDocumentSetResponse`.

##### XCPD\_ACKNOWLEDGEMENT

> `readonly` **XCPD\_ACKNOWLEDGEMENT**: `"XCPD_ACKNOWLEDGEMENT"` = `"XCPD_ACKNOWLEDGEMENT"`

The acknowledgement of a deferred Cross Gateway Patient Discovery (ITI-55), `MCCI_IN000002UV01`.

##### XCPD\_DISCOVERY\_REQUEST

> `readonly` **XCPD\_DISCOVERY\_REQUEST**: `"XCPD_DISCOVERY_REQUEST"` = `"XCPD_DISCOVERY_REQUEST"`

Cross Gateway Patient Discovery request (ITI-55), `PRPA_IN201305UV02`.

##### XCPD\_DISCOVERY\_RESPONSE

> `readonly` **XCPD\_DISCOVERY\_RESPONSE**: `"XCPD_DISCOVERY_RESPONSE"` = `"XCPD_DISCOVERY_RESPONSE"`

Cross Gateway Patient Discovery response (ITI-55), `PRPA_IN201306UV02`.

##### XDR\_PROVIDE\_REQUEST

> `readonly` **XDR\_PROVIDE\_REQUEST**: `"XDR_PROVIDE_REQUEST"` = `"XDR_PROVIDE_REQUEST"`

Provide and Register Document Set-b request (ITI-41), `ProvideAndRegisterDocumentSetRequest`.

##### XDR\_PROVIDE\_RESPONSE

> `readonly` **XDR\_PROVIDE\_RESPONSE**: `"XDR_PROVIDE_RESPONSE"` = `"XDR_PROVIDE_RESPONSE"`

Provide and Register Document Set-b response (ITI-41), `RegistryResponse`.

#### Example

```ts
import { IHE_MESSAGE_KINDS } from "@cosyte/ihe";

IHE_MESSAGE_KINDS.XCA_QUERY_REQUEST; // => "XCA_QUERY_REQUEST"
```

***

### IHE\_PROFILE\_CODES

> `const` **IHE\_PROFILE\_CODES**: `object`

The profile codes: why a profile definition was refused. Each key equals its value.

#### Type Declaration

##### IHE\_INVALID\_EXPECTED\_WARNING

> `readonly` **IHE\_INVALID\_EXPECTED\_WARNING**: `"IHE_INVALID_EXPECTED_WARNING"` = `"IHE_INVALID_EXPECTED_WARNING"`

An expected warning is not a code in `IHE_WARNING_CODES`.

##### IHE\_INVALID\_PROFILE\_NAME

> `readonly` **IHE\_INVALID\_PROFILE\_NAME**: `"IHE_INVALID_PROFILE_NAME"` = `"IHE_INVALID_PROFILE_NAME"`

The name is empty, too long, or holds a character outside letters, digits, `.`, `_` and `-`.

#### Example

```ts
import { defineIheProfile, IheProfileError, IHE_PROFILE_CODES } from "@cosyte/ihe";

let code: string | undefined;
try {
  defineIheProfile({ name: "" });
} catch (error) {
  if (error instanceof IheProfileError) code = error.code;
}
code === IHE_PROFILE_CODES.IHE_INVALID_PROFILE_NAME; // => true
```

***

### IHE\_WARNING\_CODES

> `const` **IHE\_WARNING\_CODES**: `object`

The warning codes: every deviation a lenient parse tolerates, by a stable name. Each key equals
its value, so `Object.values` lists the whole set.

The set is open: a release may add a code, so a branch over codes keeps a default case. A code
is never renamed or removed without the release notes saying what a caller must change.

#### Type Declaration

##### IHE\_ACTION\_MISMATCH

> `readonly` **IHE\_ACTION\_MISMATCH**: `"IHE_ACTION_MISMATCH"` = `"IHE_ACTION_MISMATCH"`

The `Action` is not one the recognized message's transaction gives it.

##### IHE\_BARE\_AMPERSAND

> `readonly` **IHE\_BARE\_AMPERSAND**: `"IHE_BARE_AMPERSAND"` = `"IHE_BARE_AMPERSAND"`

An `&` that begins no reference. It is kept in the value as a literal `&`.

##### IHE\_EMPTY\_BODY

> `readonly` **IHE\_EMPTY\_BODY**: `"IHE_EMPTY_BODY"` = `"IHE_EMPTY_BODY"`

The body holds no element.

##### IHE\_EXTRA\_BODY\_ELEMENT

> `readonly` **IHE\_EXTRA\_BODY\_ELEMENT**: `"IHE_EXTRA_BODY_ELEMENT"` = `"IHE_EXTRA_BODY_ELEMENT"`

The body holds more than one element. The first is read as the payload.

##### IHE\_LESS\_THAN\_IN\_ATTRIBUTE

> `readonly` **IHE\_LESS\_THAN\_IN\_ATTRIBUTE**: `"IHE_LESS_THAN_IN_ATTRIBUTE"` = `"IHE_LESS_THAN_IN_ATTRIBUTE"`

A `<` written literally in an attribute value. It is kept in the value.

##### IHE\_MISPLACED\_DECLARATION

> `readonly` **IHE\_MISPLACED\_DECLARATION**: `"IHE_MISPLACED_DECLARATION"` = `"IHE_MISPLACED_DECLARATION"`

An XML declaration that is not the first thing in the text.

##### IHE\_MISSING\_ACTION

> `readonly` **IHE\_MISSING\_ACTION**: `"IHE_MISSING_ACTION"` = `"IHE_MISSING_ACTION"`

The envelope's header carries no WS-Addressing `Action`.

##### IHE\_MISSING\_BODY

> `readonly` **IHE\_MISSING\_BODY**: `"IHE_MISSING_BODY"` = `"IHE_MISSING_BODY"`

The envelope has no body.

##### IHE\_NOT\_SOAP\_ENVELOPE

> `readonly` **IHE\_NOT\_SOAP\_ENVELOPE**: `"IHE_NOT_SOAP_ENVELOPE"` = `"IHE_NOT_SOAP_ENVELOPE"`

The root element is not a SOAP envelope. The root is read as the payload.

##### IHE\_SOAP\_11\_ENVELOPE

> `readonly` **IHE\_SOAP\_11\_ENVELOPE**: `"IHE_SOAP_11_ENVELOPE"` = `"IHE_SOAP_11_ENVELOPE"`

The envelope is SOAP 1.1, where IHE requires SOAP 1.2.

##### IHE\_UNDECLARED\_PREFIX

> `readonly` **IHE\_UNDECLARED\_PREFIX**: `"IHE_UNDECLARED_PREFIX"` = `"IHE_UNDECLARED_PREFIX"`

A prefix on an element or attribute name that no declaration in scope binds.

##### IHE\_UNKNOWN\_MESSAGE

> `readonly` **IHE\_UNKNOWN\_MESSAGE**: `"IHE_UNKNOWN_MESSAGE"` = `"IHE_UNKNOWN_MESSAGE"`

The payload is no message this release recognizes.

##### IHE\_UNRESOLVED\_REFERENCE

> `readonly` **IHE\_UNRESOLVED\_REFERENCE**: `"IHE_UNRESOLVED_REFERENCE"` = `"IHE_UNRESOLVED_REFERENCE"`

A reference to an entity XML does not predefine, or to a character XML does not allow. It is
kept in the value as written.

#### Example

```ts
import { parseIhe, IHE_WARNING_CODES } from "@cosyte/ihe";

const { warnings } = parseIhe("<note>A & B</note>");
warnings[0]?.code === IHE_WARNING_CODES.IHE_BARE_AMPERSAND; // => true
```

## Functions

### defineIheProfile()

> **defineIheProfile**(`input`): [`IheProfile`](#iheprofile)

Define a vendor profile, checked once here so it never carries a code the parser does not have.

#### Parameters

##### input

[`IheProfileInput`](#iheprofileinput)

The profile's name and the warnings it expects.

#### Returns

[`IheProfile`](#iheprofile)

The frozen profile.

#### Throws

`IheProfileError` When the name or an expected warning is refused.

#### Example

```ts
import { defineIheProfile } from "@cosyte/ihe";

const profile = defineIheProfile({
  name: "gateway-a",
  expectedWarnings: ["IHE_SOAP_11_ENVELOPE", "IHE_MISSING_ACTION", "IHE_SOAP_11_ENVELOPE"],
});
profile.expectedWarnings; // => ["IHE_MISSING_ACTION", "IHE_SOAP_11_ENVELOPE"]
```

***

### parseIhe()

> **parseIhe**(`raw`, `options?`): [`IheDocument`](#ihedocument)

Parse an IHE cross-community exchange message: the XML of a SOAP envelope and the message in its
body. The parse is lenient: a known deviation is recorded as a warning on the result and the
parse carries on, and only input it cannot turn into a tree throws.

The parse reads the whole XML tree and keeps every piece of markup as written, so serializing
the result gives back the text that was read. It then reads the SOAP envelope (its version, its
header and body, and the WS-Addressing action) and recognizes the message in the body by its
element: the patient discovery, query, retrieve and provide-and-register messages of ITI-55,
ITI-38, ITI-39 and ITI-41. A document type declaration is refused, so no entity is ever expanded
and nothing is fetched.

#### Parameters

##### raw

`string` \| `Uint8Array`\<`ArrayBufferLike`\>

The message, as text or as UTF-8 bytes.

##### options?

[`IheParseOptions`](#iheparseoptions) = `{}`

Strict mode and a warning handler.

#### Returns

[`IheDocument`](#ihedocument)

The deep-frozen document, with the warnings on it.

#### Throws

`IheParseError` On a fatal code, and under `strict: true` at the first warning.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const document = parseIhe(
  '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"' +
    ' xmlns:a="http://www.w3.org/2005/08/addressing">' +
    "<s:Header><a:Action>urn:ihe:iti:2007:CrossGatewayRetrieve</a:Action></s:Header>" +
    '<s:Body><RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/></s:Body>' +
    "</s:Envelope>",
);
document.message; // => { kind: "XCA_RETRIEVE_REQUEST", transaction: "ITI-39" }
document.warnings.length; // => 0
```

***

### partitionIheWarnings()

> **partitionIheWarnings**(`warnings`, `profile`): [`IheWarningPartition`](#ihewarningpartition)

Split a parse's warnings by a profile: the ones whose code the profile expects, and the rest.
Every warning lands in exactly one of the two.

#### Parameters

##### warnings

readonly [`IheWarning`](#ihewarning)[]

The warnings of a parse.

##### profile

[`IheProfile`](#iheprofile)

The sender's profile.

#### Returns

[`IheWarningPartition`](#ihewarningpartition)

The two lists, frozen.

#### Example

```ts
import { defineIheProfile, parseIhe, partitionIheWarnings } from "@cosyte/ihe";

const profile = defineIheProfile({ name: "gateway-a", expectedWarnings: ["IHE_NOT_SOAP_ENVELOPE"] });
const { warnings } = parseIhe("<note>A & B</note>");
const { expected, unexpected } = partitionIheWarnings(warnings, profile);
expected.map((warning) => warning.code); // => ["IHE_NOT_SOAP_ENVELOPE"]
unexpected.map((warning) => warning.code); // => ["IHE_BARE_AMPERSAND", "IHE_UNKNOWN_MESSAGE"]
```

***

### serializeIhe()

> **serializeIhe**(`document`, `options?`): `string`

Serialize a document. By default the output is what was read: a parsed message serializes back
to the same text. `normalize: true` writes the normal form instead.

#### Parameters

##### document

[`IheDocument`](#ihedocument)

The document to write.

##### options?

[`IheSerializeOptions`](#iheserializeoptions) = `{}`

Whether to write the normal form.

#### Returns

`string`

The message text.

#### Example

```ts
import { parseIhe, serializeIhe } from "@cosyte/ihe";

const raw = "<note  kind='a'>\r\n  A &amp; B<empty></empty></note>\n";
serializeIhe(parseIhe(raw)) === raw; // => true
serializeIhe(parseIhe(raw), { normalize: true }); // => '<note kind="a">\n  A &amp; B<empty/></note>'
```

## Version

### VERSION

> `const` **VERSION**: `string` = `"0.0.0"`

Library version string, the same as `package.json#version`. The `version` script writes it
(`cosyte-process sync-version`) in the commit that bumps the version, and `test/version.test.ts`
holds the two equal.

It is typed `string` rather than left to inference, so the declaration file does not carry the
current version as a literal type, and so `cosyte-process sync-version` finds it: it rewrites
exactly this form.

It sits in a group of its own in the generated reference, so where it is listed does not depend
on how the package's own names sort against it.

#### Example

```ts
import { VERSION } from "@cosyte/ihe";

typeof VERSION; // => "string"
```
