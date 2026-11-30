# src/arbitraries

fast-check generators for IHE cross-community exchange messages, at `@cosyte/ihe/arbitraries`.
We use them to test this library, and you can use them to test code you build on it.

`fast-check` is an optional peer dependency: install it to use this entry point. The main entry
point, `@cosyte/ihe`, never loads it.

Every generated value is synthetic and random: element names from a short fixed list, and short
runs of letters and digits, nothing shaped like a person's name, a date of birth or an
identifier.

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

Hostile input: any string, a string drawn mostly from markup characters, a messy message, or a
messy message cut short. A lenient parse of any of them throws only a fatal code.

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

### iheMessageKind()

> **iheMessageKind**(): `Arbitrary`\<`string`\>

The name of a message this release recognizes, from `IHE_MESSAGE_KINDS`.

#### Returns

`Arbitrary`\<`string`\>

The generator.

#### Example

```ts
import fc from "fast-check";
import { IHE_MESSAGE_KINDS } from "@cosyte/ihe";
import { iheMessageKind } from "@cosyte/ihe/arbitraries";

const [kind = "XCA_QUERY_REQUEST"] = fc.sample(iheMessageKind(), 1);
Object.values(IHE_MESSAGE_KINDS).includes(kind); // => true
```

***

### messyIheText()

> **messyIheText**(): `Arbitrary`\<`string`\>

A message with the deviations the parser tolerates: SOAP 1.1, a missing or wrong action, an
unknown message, a bare `&`, an unresolved reference, an undeclared prefix, a `<` in an
attribute value, no envelope, a body with no element, two or none, and a declaration after
white space, in any combination. It parses without throwing.

#### Returns

`Arbitrary`\<`string`\>

The generator.

#### Example

```ts
import fc from "fast-check";
import { parseIhe } from "@cosyte/ihe";
import { messyIheText } from "@cosyte/ihe/arbitraries";

const [raw = ""] = fc.sample(messyIheText(), 1);
parseIhe(raw).root.type; // => "element"
```

***

### specCleanIheText()

> **specCleanIheText**(): `Arbitrary`\<`string`\>

A spec-clean message: a SOAP 1.2 envelope whose header carries the WS-Addressing action of a
recognized message, and whose body carries that message with generated content. It parses with
no warning.

#### Returns

`Arbitrary`\<`string`\>

The generator.

#### Example

```ts
import fc from "fast-check";
import { parseIhe } from "@cosyte/ihe";
import { specCleanIheText } from "@cosyte/ihe/arbitraries";

const [raw = ""] = fc.sample(specCleanIheText(), 1);
parseIhe(raw).warnings.length; // => 0
```
