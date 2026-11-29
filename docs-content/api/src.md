# src

`@cosyte/ihe`: our IHE cross-community exchange parser. A parse is lenient by default and returns a deep-frozen document
with the warnings on it; `strict: true` throws at the first warning instead. A vendor profile
shapes the parse, and the serializer writes back what was read. Generators for property tests
are at `@cosyte/ihe/arbitraries`.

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
  parseIhe("ABC|1\r\rDEF|2", { strict: true });
} catch (error) {
  caught = error;
}
caught instanceof IheParseError && caught.code; // => "IHE_EMPTY_SEGMENT"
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
  defineIheProfile({ name: "vendor", fieldSeparator: "\r" });
} catch (error) {
  caught = error;
}
caught instanceof IheProfileError && caught.code; // => "IHE_INVALID_FIELD_SEPARATOR"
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

### IheDocument

A parsed IHE cross-community exchange payload: its segments, the separators it was read with, and the warnings the
lenient parse recorded. Deep-frozen: nothing in it can be changed in place.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const document = parseIhe("ABC|1\rDEF|2\r");
document.segments.length; // => 2
document.trailingTerminator; // => true
document.warnings.length; // => 0
```

#### Properties

##### fieldSeparator

> `readonly` **fieldSeparator**: `string`

The field separator the payload was read with.

##### segments

> `readonly` **segments**: readonly [`IheSegment`](#ihesegment)[]

The segments, in the order the payload holds them.

##### trailingTerminator

> `readonly` **trailingTerminator**: `boolean`

Whether the payload ended with a segment terminator.

##### warnings

> `readonly` **warnings**: readonly [`IheWarning`](#ihewarning)[]

What the lenient parse tolerated, in the order it was found.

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

##### profile?

> `readonly` `optional` **profile?**: [`IheProfile`](#iheprofile)

The vendor profile to read the payload with. Default: `|` between fields.

##### strict?

> `readonly` `optional` **strict?**: `boolean`

Throw a `IheParseError` at the first warning, with that warning's code, rather than
record it. For a sender you trust to be spec-clean. Default `false`.

***

### IhePosition

Where a warning or an error points in a IHE cross-community exchange payload.

`segmentIndex` counts segments from 0 in the order they appear: an index we assign to count
occurrences, not a number the standard assigns. A field number, where one is added, is the
standard's own and counts from 1.

#### Example

```ts
import type { IhePosition } from "@cosyte/ihe";

const first: IhePosition = { segmentIndex: 0 };
```

#### Properties

##### segmentIndex

> `readonly` **segmentIndex**: `number`

The segment, counted from 0 in the order the payload holds them.

***

### IheProfile

A vendor profile: how one sender's payloads are read. A profile shapes the parse; it never
removes a warning from the result. Deep-frozen.

#### Example

```ts
import { defineIheProfile } from "@cosyte/ihe";

defineIheProfile({ name: "vendor-a" }).fieldSeparator; // => "|"
```

#### Properties

##### fieldSeparator

> `readonly` **fieldSeparator**: `string`

The field separator payloads read with this profile use.

##### name

> `readonly` **name**: `string`

The profile's name.

***

### IheProfileInput

What a profile definition takes.

#### Example

```ts
import type { IheProfileInput } from "@cosyte/ihe";

const input: IheProfileInput = { name: "vendor-a", fieldSeparator: "^" };
```

#### Properties

##### fieldSeparator?

> `readonly` `optional` **fieldSeparator?**: `string`

The field separator the sender uses, when it is not `|`. One character, not `\r`.

##### name

> `readonly` **name**: `string`

A name for the profile: 1 to 64 letters, digits, `.`, `_` or `-`.

***

### IheSegment

One segment of a parsed IHE cross-community exchange payload: the text between two segment terminators, split on the
field separator.

`fields` holds every piece as written, so `fields[0]` is the piece before the first separator and
`fields[n]` is field `n`, numbered from 1 as the standard numbers it. `id` is that first piece
when it has the shape of a segment identifier, and is absent otherwise: a structural name on the
model never carries text that failed its shape test, since a caller may build a message from it.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const [segment] = parseIhe("ABC|1|2").segments;
segment?.id; // => "ABC"
segment?.fields[2]; // => "2"
```

#### Properties

##### fields

> `readonly` **fields**: readonly `string`[]

Every piece of the segment as written; `fields[0]` is the identifier's piece.

##### id?

> `readonly` `optional` **id?**: `string`

The segment identifier, present only when `fields[0]` has the identifier's shape.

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

Write the normal form rather than what was read: segments that hold no text dropped, trailing
empty fields dropped, and every segment ended with the terminator. Default `false`.

***

### IheWarning

What a lenient parse tolerated: plain, frozen data with a stable code, a message from that
code's registry entry, and a position. It is never an `Error`, and it never carries a value from
the payload.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const [warning] = parseIhe("ABC|1\r\rDEF|2").warnings;
warning?.position.segmentIndex; // => 1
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

Where the deviation is.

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

### IheProfileCode

> **IheProfileCode** = *typeof* [`IHE_PROFILE_CODES`](#ihe_profile_codes)\[keyof *typeof* [`IHE_PROFILE_CODES`](#ihe_profile_codes)\]

A value from [IHE\_PROFILE\_CODES](#ihe_profile_codes).

#### Example

```ts
import type { IheProfileCode } from "@cosyte/ihe";

const code: IheProfileCode = "IHE_INVALID_PROFILE_NAME";
```

***

### IheWarningCode

> **IheWarningCode** = *typeof* [`IHE_WARNING_CODES`](#ihe_warning_codes)\[keyof *typeof* [`IHE_WARNING_CODES`](#ihe_warning_codes)\]

A value from [IHE\_WARNING\_CODES](#ihe_warning_codes).

#### Example

```ts
import type { IheWarningCode } from "@cosyte/ihe";

const code: IheWarningCode = "IHE_EMPTY_SEGMENT";
```

## Variables

### IHE\_FATAL\_CODES

> `const` **IHE\_FATAL\_CODES**: `object`

The fatal codes: input a parse cannot turn into a structure, which throws in every mode. Each
key equals its value. The set is open, as the warning codes are.

#### Type Declaration

##### IHE\_EMPTY\_INPUT

> `readonly` **IHE\_EMPTY\_INPUT**: `"IHE_EMPTY_INPUT"` = `"IHE_EMPTY_INPUT"`

The payload holds no characters at all.

##### IHE\_INVALID\_UTF8

> `readonly` **IHE\_INVALID\_UTF8**: `"IHE_INVALID_UTF8"` = `"IHE_INVALID_UTF8"`

The payload was given as bytes that are not UTF-8.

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

### IHE\_PROFILE\_CODES

> `const` **IHE\_PROFILE\_CODES**: `object`

The profile codes: why a profile definition was refused. Each key equals its value.

#### Type Declaration

##### IHE\_INVALID\_FIELD\_SEPARATOR

> `readonly` **IHE\_INVALID\_FIELD\_SEPARATOR**: `"IHE_INVALID_FIELD_SEPARATOR"` = `"IHE_INVALID_FIELD_SEPARATOR"`

The field separator is not one character, or is the segment terminator.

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

##### IHE\_EMPTY\_SEGMENT

> `readonly` **IHE\_EMPTY\_SEGMENT**: `"IHE_EMPTY_SEGMENT"` = `"IHE_EMPTY_SEGMENT"`

Two segment terminators with nothing between them. The empty segment is kept.

##### IHE\_MALFORMED\_SEGMENT\_ID

> `readonly` **IHE\_MALFORMED\_SEGMENT\_ID**: `"IHE_MALFORMED_SEGMENT_ID"` = `"IHE_MALFORMED_SEGMENT_ID"`

A segment whose first piece is not a segment identifier. The text is kept in `fields[0]`.

#### Example

```ts
import { parseIhe, IHE_WARNING_CODES } from "@cosyte/ihe";

const { warnings } = parseIhe("ABC|1\r\rDEF|2");
warnings[0]?.code === IHE_WARNING_CODES.IHE_EMPTY_SEGMENT; // => true
```

## Functions

### defineIheProfile()

> **defineIheProfile**(`input`): [`IheProfile`](#iheprofile)

Define a vendor profile, checked once here so a parse never meets a bad one.

#### Parameters

##### input

[`IheProfileInput`](#iheprofileinput)

The profile's name and the settings it changes.

#### Returns

[`IheProfile`](#iheprofile)

The frozen profile.

#### Throws

When the name or a setting is refused.

#### Example

```ts
import { defineIheProfile, parseIhe } from "@cosyte/ihe";

const profile = defineIheProfile({ name: "vendor-a", fieldSeparator: "^" });
parseIhe("ABC^1^2", { profile }).segments[0]?.fields.length; // => 3
```

***

### parseIhe()

> **parseIhe**(`raw`, `options?`): [`IheDocument`](#ihedocument)

Parse a IHE cross-community exchange payload. The parse is lenient: a known deviation is recorded as a warning on the
result and the parse carries on, and only input it cannot turn into a structure throws.

The grammar here is a placeholder: segments end with `\r`, and fields within a segment are split
on the profile's separator. Every piece is kept as written, so serializing the result gives back
the payload that was read.

#### Parameters

##### raw

`string` \| `Uint8Array`\<`ArrayBufferLike`\>

The payload, as text or as UTF-8 bytes.

##### options?

[`IheParseOptions`](#iheparseoptions) = `{}`

Strict mode, a vendor profile, and a warning handler.

#### Returns

[`IheDocument`](#ihedocument)

The deep-frozen document, with the warnings on it.

#### Throws

On a fatal code, and under `strict: true` at the first warning.

#### Example

```ts
import { parseIhe } from "@cosyte/ihe";

const document = parseIhe("ABC|1|2\rDEF|3\r");
document.segments.map((segment) => segment.id); // => ["ABC", "DEF"]
document.warnings.length; // => 0
```

***

### serializeIhe()

> **serializeIhe**(`document`, `options?`): `string`

Serialize a document. By default the output is what was read: a parsed payload serializes back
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

The payload text.

#### Example

```ts
import { parseIhe, serializeIhe } from "@cosyte/ihe";

const raw = "ABC|1||\r\rDEF|2";
serializeIhe(parseIhe(raw)) === raw; // => true
serializeIhe(parseIhe(raw), { normalize: true }); // => "ABC|1\rDEF|2\r"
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
