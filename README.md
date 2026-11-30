<a href="https://cosyte.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://cosyte.com/tile/cosyte-lockup-tile-on-dark-1200x300.png">
    <img alt="The Cosyte logo on its own white ground: the icon beside the word Cosyte." src="https://cosyte.com/tile/cosyte-lockup-tile-on-light-1200x300.png">
  </picture>
</a>

# @cosyte/ihe

> IHE cross-community exchange for Node.js and TypeScript: lenient on parse, faithful on emit.

[![npm version](https://img.shields.io/npm/v/@cosyte/ihe.svg)](https://www.npmjs.com/package/@cosyte/ihe)
[![CI](https://img.shields.io/github/actions/workflow/status/cosyte/ihe/ci.yml?branch=main&label=CI)](https://github.com/cosyte/ihe/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/cosyte/ihe/blob/main/LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22.0.0-brightgreen.svg)](https://nodejs.org)

## Why this exists

Real-world IHE cross-community exchange messages depart from the specification in vendor-specific ways. `@cosyte/ihe`
reads them leniently, turning each quirk into a warning with a stable code instead of a failure,
and writes back what it read, so a parse and a serialize change nothing downstream. It follows the
contract every Cosyte format parser shares, as [`@cosyte/hl7`](https://github.com/cosyte/hl7) does.

## Status

Pre-alpha, on the 0.0.x line, and not yet published to npm. The parser reads the XML of a SOAP
message, reads the envelope and its WS-Addressing action, and recognizes nine messages in the body:
Cross Gateway Patient Discovery (ITI-55), Cross Gateway Query (ITI-38), Cross Gateway Retrieve
(ITI-39), and Provide and Register Document Set-b (ITI-41). It refuses any document type
declaration, so it never expands an entity or fetches a file.

What we plan to build here, in the open:

- typed access to the content of each message: the patient demographics of a discovery request,
  the slots of a query, and the document metadata of a registry object;
- the SAML assertion and XML signature handling those profiles require;
- the audit records they require.

This package implements message formats. It is not a gateway, it carries no network membership or
certificates, and we make no claim of certification by any exchange network or by IHE.

## Install

```bash
npm install @cosyte/ihe
```

Node 22 or later. No runtime dependencies.

## Usage

```ts
import { parseIhe, serializeIhe } from "@cosyte/ihe";

const raw =
  '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"' +
  ' xmlns:a="http://www.w3.org/2005/08/addressing">' +
  "<s:Header><a:Action>urn:ihe:iti:2007:CrossGatewayQuery</a:Action></s:Header>" +
  '<s:Body><q:AdhocQueryRequest xmlns:q="urn:oasis:names:tc:ebxml-regrep:xsd:query:3.0"/>' +
  "</s:Body></s:Envelope>";

const document = parseIhe(raw); // text, or UTF-8 bytes

document.message; // => { kind: "XCA_QUERY_REQUEST", transaction: "ITI-38" }
document.soap?.action; // => "urn:ihe:iti:2007:CrossGatewayQuery"
document.warnings.map((warning) => warning.code); // => []
serializeIhe(document) === raw; // => true
```

The parser is lenient by default: vendor quirks become warnings, not failures. `strict: true`
throws at the first warning instead.

## Documentation

The guides and the API reference are at
[docs.cosyte.com/ihe](https://docs.cosyte.com/ihe).

## Support

Ask a question or report a bug in [GitHub issues](https://github.com/cosyte/ihe/issues). Use
synthetic data only: never paste a real message.

## Security

Report a vulnerability privately, as our
[security policy](https://github.com/cosyte/.github/blob/main/SECURITY.md) describes, never in a
public issue.

## Contributing

See [CONTRIBUTING](https://github.com/cosyte/.github/blob/main/CONTRIBUTING.md). Fixtures are
synthetic only.

## License

MIT, Cosyte LLC. See [LICENSE](https://github.com/cosyte/ihe/blob/main/LICENSE).
