# Changelog

## 0.1.0

### Minor Changes

- b7b1e0e: This is the first release of `@cosyte/ihe` on npm, at version 0.1.0.

### Patch Changes

- 867ac78: `parseIhe` now reads IHE cross-community exchange messages: the XML tree as written, the SOAP envelope and its WS-Addressing action, and the message in the body, recognized as one of nine `IHE_MESSAGE_KINDS` from ITI-55, ITI-38, ITI-39 and ITI-41.

  The placeholder segment grammar is gone, with its two warning codes. Thirteen XML and SOAP warning codes take their place and nine fatal codes are added, a position is an offset, a line and a column, a document type declaration is refused, and a profile names the warnings a sender is known to produce, which `partitionIheWarnings` splits off.

- 41cc35e: `parseIhe` now returns a deep-frozen `IheDocument` with its `warnings` on it, takes text or UTF-8 bytes, and throws `IheParseError` under `strict: true`, beside `serializeIhe`, `defineIheProfile`, the `IHE_`-prefixed code sets, and generators at `@cosyte/ihe/arbitraries`.

  The package now also ships `TRADEMARKS.md`, its homepage is its page on docs.cosyte.com, and it declares `fast-check` 4 as an optional peer for the `/arbitraries` entry.
