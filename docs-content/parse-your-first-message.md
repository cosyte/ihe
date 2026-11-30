---
id: parse-your-first-message
title: Parse your first message
sidebar_label: Parse your first message
description: "A first session with @cosyte/ihe: install it, parse a message, and read the warnings it reports."
---

# Parse your first message

In this tutorial we install `@cosyte/ihe`, parse a message, and read what the parse reports. It
takes a new project and Node.js 22 or later.

## 1. Install the package

```bash
npm install --save-exact @cosyte/ihe
```

## 2. Parse a message

`parseIhe` takes the message as text or as UTF-8 bytes and returns a frozen document: the XML tree
as written, the SOAP envelope read from it, and what the message in the body was recognized as:

```ts runnable
import { parseIhe } from "@cosyte/ihe";

const raw =
  '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"' +
  ' xmlns:a="http://www.w3.org/2005/08/addressing">' +
  "<s:Header><a:Action>urn:ihe:iti:2007:CrossGatewayQuery</a:Action></s:Header>" +
  '<s:Body><q:AdhocQueryRequest xmlns:q="urn:oasis:names:tc:ebxml-regrep:xsd:query:3.0"/>' +
  "</s:Body></s:Envelope>";

const document = parseIhe(raw);

document.root.localName; // => "Envelope"
document.soap?.version; // => "1.2"
document.message?.transaction; // => "ITI-38"
```

## 3. Read the warnings

A warning says where the parser tolerated a deviation and which rule it applied, by code. It never
quotes the message, so a warning is safe to count, store, or send to a log:

```ts runnable
import { parseIhe } from "@cosyte/ihe";

const codes = parseIhe("<note>A & B</note>").warnings.map((warning) => warning.code);

codes; // => ["IHE_BARE_AMPERSAND", "IHE_NOT_SOAP_ENVELOPE", "IHE_UNKNOWN_MESSAGE"]
```

## What you built

A parse of a message, and a list of the warning codes it reported.

## Next

- [Handle the warnings a parse reports](./handle-parse-warnings.md).
- [Tolerance and warnings](./tolerance-and-warnings.md).
