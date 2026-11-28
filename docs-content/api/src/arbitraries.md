# src/arbitraries

fast-check generators for IHE cross-community exchange payload text, at `@cosyte/ihe/arbitraries`. We use them to test
this library, and you can use them to test code you build on it.

`fast-check` is an optional peer dependency: install it to use this entry point. The main entry
point, `@cosyte/ihe`, never loads it.

Every generated value is synthetic and random: segment identifiers and short runs of letters and
digits, nothing shaped like a person's name, a date of birth or an identifier.

## Example

```ts
import fc from "fast-check";
import { parseIhe, serializeIhe } from "@cosyte/ihe";
import { specCleanIheText } from "@cosyte/ihe/arbitraries";

fc.assert(
  fc.property(specCleanIheText(), (raw) => serializeIhe(parseIhe(raw)) === raw),
);
```

## Functions

### hostileIheText()

> **hostileIheText**(): `Arbitrary`\<`string`\>

Hostile input: any string, a string drawn mostly from separators and terminators, or a messy
payload. A lenient parse of any of them throws only a fatal code.

#### Returns

`Arbitrary`\<`string`\>

The generator.

#### Example

```ts
import fc from "fast-check";
import { hostileIheText } from "@cosyte/ihe/arbitraries";

typeof fc.sample(hostileIheText(), 1)[0]; // => "string"
```

***

### messyIheText()

> **messyIheText**(): `Arbitrary`\<`string`\>

A payload with the deviations the parser tolerates: empty segments and segments that do not
begin with an identifier, around at least one spec-clean segment. It parses without throwing.

#### Returns

`Arbitrary`\<`string`\>

The generator.

#### Example

```ts
import fc from "fast-check";
import { parseIhe } from "@cosyte/ihe";
import { messyIheText } from "@cosyte/ihe/arbitraries";

const [raw = "ABC"] = fc.sample(messyIheText(), 1);
parseIhe(raw).segments.length > 0; // => true
```

***

### segment()

> **segment**(): `Arbitrary`\<`string`\>

A spec-clean segment: an identifier and up to six fields of letters, digits, spaces, dots and
hyphens, joined by `|`.

#### Returns

`Arbitrary`\<`string`\>

The generator.

#### Example

```ts
import fc from "fast-check";
import { segment } from "@cosyte/ihe/arbitraries";

/^[A-Z][A-Z0-9]{2}/.test(fc.sample(segment(), 1)[0] ?? ""); // => true
```

***

### segmentId()

> **segmentId**(): `Arbitrary`\<`string`\>

A segment identifier: an upper-case letter, then two upper-case letters or digits.

#### Returns

`Arbitrary`\<`string`\>

The generator.

#### Example

```ts
import fc from "fast-check";
import { segmentId } from "@cosyte/ihe/arbitraries";

fc.sample(segmentId(), 1)[0]?.length; // => 3
```

***

### specCleanIheText()

> **specCleanIheText**(): `Arbitrary`\<`string`\>

A spec-clean payload: one to eight segments, each ended with `\r` or with the last one left
open. It parses with no warning.

#### Returns

`Arbitrary`\<`string`\>

The generator.

#### Example

```ts
import fc from "fast-check";
import { parseIhe } from "@cosyte/ihe";
import { specCleanIheText } from "@cosyte/ihe/arbitraries";

const [raw = "ABC"] = fc.sample(specCleanIheText(), 1);
parseIhe(raw).warnings.length; // => 0
```
