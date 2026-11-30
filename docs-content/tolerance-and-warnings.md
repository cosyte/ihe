---
id: tolerance-and-warnings
title: Tolerance and warnings
sidebar_label: Tolerance and warnings
description: "Why @cosyte/ihe parses leniently, the three tiers of deviation, and why a warning or an error never carries a value from the message."
---

# Tolerance and warnings

Most IHE cross-community exchange traffic in production deviates from the specification somewhere.
A parser that refuses every deviation cannot read a real feed, and one that accepts every deviation
without a word hides what it changed. `@cosyte/ihe` takes the middle path: it parses what it can,
and says what it tolerated.

## Three tiers

Every deviation falls in one of three tiers:

- **Spec-clean.** Nothing to report.
- **Tolerated.** A known deviation the parser reads past. The parse records a warning with a stable
  code and a position, and carries on. Examples: a SOAP 1.1 envelope where IHE requires SOAP 1.2,
  a missing WS-Addressing action or one that does not match the message, a message the parser does
  not recognize, an `&` that begins no reference, an entity XML does not predefine, and a prefix no
  declaration binds.
- **Fatal.** Input the parser cannot turn into a tree. The parse throws an `IheParseError` with a
  code from `IHE_FATAL_CODES`: markup cut short, an end tag that closes the wrong element, content
  outside the root element, an attribute named twice, nesting deeper than 256 levels, and any
  document type declaration.

`strict: true` moves the line: the first tolerated deviation throws the same error, with the
warning's own code, so a sender you trust to be spec-clean is held to it. A vendor profile names the
warnings a sender is known to produce, so you can alert on the rest, and never removes a warning
from the result.

A warning is plain data, not an `Error`, and it has no severity field: the tier is the severity.

## Why a document type declaration is refused

A document type declaration can define entities, which expand into more text than was sent, and can
name a file or a URL to fetch. No IHE message needs one, so the parser refuses it outright rather
than reading it with limits. It never expands an entity and never fetches anything.

## Stable codes

Warning and fatal codes are public API, and each one carries the `IHE_` prefix, so a code in a log
names its package. A code keeps its name across releases, so a branch on one keeps working. The set
is open: a release may add a code, which is why a branch over codes keeps a default case. Renaming
or removing a code is a change the release notes call out with what a caller must change.

## No values in a diagnostic

A warning or an error says where to look, never what was there: a code and a position (an offset, a
line and a column), and never a value or a snippet of the message. An IHE message can carry a
patient's identity, and a diagnostic travels to logs and trackers that were never meant to hold it.
The element and attribute names in the tree are the message's own text, so treat them as data
too: the structural names the parser derives (`message.kind`, `message.transaction`,
`soap.version`) come from fixed lists.

## Faithful on emit

`serializeIhe` writes back what was read, deviations included, so a parse and a serialize change
nothing a downstream system would see. `{ normalize: true }` writes the normal form instead, and
asking for it is the caller's decision.
