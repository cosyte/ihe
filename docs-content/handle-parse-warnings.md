---
id: handle-parse-warnings
title: Handle the warnings a parse reports
sidebar_label: Handle parse warnings
description: "Decide per warning code whether a message is accepted, flagged for review, or refused, without logging its content."
---

# Handle the warnings a parse reports

A lenient parse returns a result for a message with a deviation in it, and lists the deviation as a
warning. This guide sorts a parse's warnings into the ones a sender is known to produce and the
rest.

## Steps

1. Define a profile for the sender with `defineIheProfile`, naming the warning codes you expect
   from it.
2. Parse the message with `parseIhe`.
3. Split the warnings with `partitionIheWarnings`. Treat every unexpected code as a refusal, so a
   code added in a later release is refused until you decide about it.
4. Keep the codes, never the message, in what you record.

```ts runnable
import { defineIheProfile, parseIhe, partitionIheWarnings } from "@cosyte/ihe";

const profile = defineIheProfile({
  name: "gateway-a",
  expectedWarnings: ["IHE_NOT_SOAP_ENVELOPE"],
});

const { warnings } = parseIhe(
  '<RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007">&</RetrieveDocumentSetRequest>',
);
const { expected, unexpected } = partitionIheWarnings(warnings, profile);

expected.map((warning) => warning.code); // => ["IHE_NOT_SOAP_ENVELOPE"]
unexpected.map((warning) => warning.code); // => ["IHE_BARE_AMPERSAND"]
```

A profile never removes a warning from the document: `warnings` still holds both.
[Tolerance and warnings](./tolerance-and-warnings.md) explains which deviations warn and which
throw.
