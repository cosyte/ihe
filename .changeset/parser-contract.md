---
"@cosyte/ihe": patch
---

`parseIhe` now returns a deep-frozen `IheDocument` with its `warnings` on it, takes text or UTF-8 bytes, and throws `IheParseError` under `strict: true`, beside `serializeIhe`, `defineIheProfile`, the `IHE_`-prefixed code sets, and generators at `@cosyte/ihe/arbitraries`.

The grammar the parser reads is still a placeholder: it reads no IHE message yet. The package now also ships `TRADEMARKS.md`, its homepage is its page on docs.cosyte.com, and it declares `fast-check` 4 as an optional peer for the `/arbitraries` entry.

