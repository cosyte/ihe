---
id: limitations
title: Limitations
sidebar_label: Limitations
description: "What this release of @cosyte/ihe does not do yet, so you do not rely on it for that."
---

# Limitations

This page lists what `@cosyte/ihe` does not do in this release. Each entry is removed by the release
that adds the capability.

## Messages are recognized, not yet read field by field

`parseIhe` reads the whole XML tree, reads the SOAP envelope and its WS-Addressing action, and
recognizes nine messages of four transactions: Cross Gateway Patient Discovery (ITI-55), Cross
Gateway Query (ITI-38), Cross Gateway Retrieve (ITI-39), and Provide and Register Document Set-b
(ITI-41). It does not yet give the content of a message a typed shape: the patient demographics of
a discovery request, the slots of a stored query, or the document metadata of a registry object.
Read those from the tree.

## No SAML, signature or audit handling

The SAML assertion and the XML signature in a WS-Security header are read as elements like any
other. The parser does not check a signature, validate an assertion, or build an audit record.

## XML only, as UTF-8

The parser reads XML text, or bytes that are UTF-8, and refuses bytes whose declaration names any
other encoding. It does not unpack an MTOM/XOP multipart package: hand it the root XML part.

## Well-formedness it does not check

It does not check every character in text against the ranges XML allows, `--` inside a comment, or
`]]>` in text, and it accepts any character from U+00B7 up in a name, which is wider than XML's
own ranges. A reference is checked against those ranges.

## No builder

There is no builder for writing a new message from values; the serializer writes a parsed one.
