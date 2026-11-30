---
id: troubleshooting
title: Troubleshooting
sidebar_label: Troubleshooting
description: "Common symptoms when integrating @cosyte/ihe, and how to read what the parser reports."
---

# Troubleshooting

Common symptoms when integrating `@cosyte/ihe`, and how to read what the parser reports.

## The parse succeeded but the message was not recognized

The parse is lenient, so a surprising result usually comes with a warning. Read the codes first:

```ts runnable
import { parseIhe } from "@cosyte/ihe";

const document = parseIhe('<AdhocQueryRequest xmlns="urn:example:other"/>');

document.message; // => undefined
document.warnings.map((warning) => warning.code); // => ["IHE_NOT_SOAP_ENVELOPE", "IHE_UNKNOWN_MESSAGE"]
```

A message is recognized by the namespace and the local name of its element together, so an element
with the right name in another namespace is not recognized. Each warning carries a stable code and
a position. [Tolerance and warnings](./tolerance-and-warnings.md) explains what each tier means.

## A parse threw

In the default lenient mode only a fatal condition throws: an `IheParseError` with a code from
`IHE_FATAL_CODES`, for a message that is empty, is not UTF-8, or is XML the parser cannot turn into
a tree. Under `strict: true` the first warning throws the same error with the warning's code. Catch
the error and branch on its code.

## The message arrived as a multipart package

A provide-and-register message, and many retrieve responses, travel as an MTOM/XOP multipart
package: MIME parts around the XML. `parseIhe` reads the XML part only. Hand it the root part of the
package, and read the attachments from the package yourself.

## What to put in a log

A warning's code and position are safe to log, and its message never holds a value from the
message. Never log the message itself: it may carry a patient's identity.

## Something is not supported

[Limitations](./limitations.md) lists what this release does not do yet.
