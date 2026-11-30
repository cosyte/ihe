---
id: quickstart
title: Quickstart
sidebar_label: Quickstart
description: "Parse an IHE cross-community exchange message with @cosyte/ihe and read the warnings the lenient parser reports."
---

# Quickstart

Parse an IHE cross-community exchange message and read the result. The parse is lenient by default:
a message with a known deviation parses, and the deviation comes back as a warning on the document
rather than a thrown error.

## Parse a message

`parseIhe` reads the SOAP envelope and recognizes the message in its body:

```ts runnable
import { parseIhe } from "@cosyte/ihe";

const raw =
  '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"' +
  ' xmlns:a="http://www.w3.org/2005/08/addressing">' +
  "<s:Header><a:Action>urn:ihe:iti:2007:CrossGatewayQuery</a:Action></s:Header>" +
  '<s:Body><q:AdhocQueryRequest xmlns:q="urn:oasis:names:tc:ebxml-regrep:xsd:query:3.0"/>' +
  "</s:Body></s:Envelope>";

const document = parseIhe(raw);

document.message; // => { kind: "XCA_QUERY_REQUEST", transaction: "ITI-38" }
document.soap?.action; // => "urn:ihe:iti:2007:CrossGatewayQuery"
document.payload?.localName; // => "AdhocQueryRequest"
document.warnings.length; // => 0
```

## Branch on a warning code

Each warning carries a stable code from `IHE_WARNING_CODES`, so a branch on it keeps working from
one release to the next. The set of codes can grow in any release, so keep a default branch:

```ts runnable
import { parseIhe, IHE_WARNING_CODES } from "@cosyte/ihe";

const { warnings } = parseIhe('<RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/>');

let bare = 0;
for (const warning of warnings) {
  switch (warning.code) {
    case IHE_WARNING_CODES.IHE_NOT_SOAP_ENVELOPE:
      bare += 1;
      break;
    default:
      break;
  }
}

bare; // => 1
```

## Refuse a deviation

`strict: true` throws an `IheParseError` at the first warning, with that warning's code:

```ts runnable
import { parseIhe, IheParseError } from "@cosyte/ihe";

let code: string | undefined;
try {
  parseIhe('<RetrieveDocumentSetRequest xmlns="urn:ihe:iti:xds-b:2007"/>', { strict: true });
} catch (error) {
  if (error instanceof IheParseError) code = error.code;
}

code; // => "IHE_NOT_SOAP_ENVELOPE"
```

## Next

- [Handle the warnings a parse reports](./handle-parse-warnings.md).
- [Tolerance and warnings](./tolerance-and-warnings.md): what a parse tolerates, and what throws.
