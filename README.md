# npfdo-mcp

An MCP server that checks **np-FDO records**: nanopublications that are the metadata record of a
FAIR Digital Object under the [np-FDO core specification v0.1](https://github.com/easchultes/npfdo-core).

It turns the checking step of the [`npfdo-mint`](https://github.com/easchultes/npfdo-skills/blob/main/skills/npfdo-mint/SKILL.md)
skill into one deterministic tool. Rules the skill states only in prose (`this:`/`sub:` prefixes,
the pinned `dct:conformsTo` and template links, the licence on every materialisation, FAIA datatypes,
and so on) are now checked by code rather than by the model reading its own output.

See [`PLAN.md`](PLAN.md) for the design and what comes next.

## The tool: `check_npfdo_record`

Read-only. It does not sign, publish or fetch URLs, and it never reads `~/.nanopub/`.

**Input**

| Field | Type | |
|---|---|---|
| `trig` | string | The record as TriG, unsigned or signed |
| `declaredOrcid` | string, optional | `0000-0001-8888-635X` or `https://orcid.org/…`. When given, `dct:creator` (and `npx:signedBy` on a signed file) must equal it |

**Output** (`structuredContent`, plus a text summary)

```json
{
  "conforms": false,
  "signed": false,
  "referent": "http://purl.org/nanopub/temp/npfdo-conf/conference",
  "identity": "introduces",
  "findings": [
    { "rule": "PUBINFO_CONFORMS_TO", "severity": "error", "message": "…", "graph": "pubinfo" }
  ]
}
```

`conforms` is true when there are no `error` findings. Findings of severity `extension` are
permitted extensions under v0.1 (FAIA statements, `owl:Class` on term records), not faults.

### Rules

| Rule | Checks | Source |
|---|---|---|
| `PARSE` | Valid TriG | — |
| `GRAPHS` | One nanopub; Head links one assertion, provenance and pubinfo graph; no statements outside them | nanopub structure |
| `NANOPUB_IRI` | The IRI is either a temporary `purl.org/nanopub/temp/` IRI or a w3id Trusty URI | — |
| `TEMP_PREFIX` | Unsigned: `this:` = `sub:`, both end in `/`, and the nanopub is `this:` | step 2 |
| `NO_HANDWRITTEN_SIGNATURE` | Unsigned: no `npx:signedBy`/`hasSignature`/`hasPublicKey`/`hasSignatureTarget` | hard rule 3 |
| `SIGNATURE_PRESENT`, `SIGNED_BY` | Signed: signature present, target is the nanopub, `signedBy` = declared ORCID | step 5 |
| `PUBINFO_TYPE` | `npx:hasNanopubType npfdo:FDORecord` | step 2 |
| `PUBINFO_IDENTITY` | Exactly one `npx:introduces` / `npx:describes`; `describes` names an external IRI | slot C5 |
| `PUBINFO_CONFORMS_TO` | Equals the spec record `#1` | `pinned.md` §1 |
| `PUBINFO_CREATED` | One `xsd:dateTime` in UTC | step 2 |
| `PUBINFO_CREATOR` | One ORCID IRI; equals `declaredOrcid` | steps 1, 2 |
| `PROV_ATTRIBUTION` | `sub:assertion prov:wasAttributedTo` includes the creator | step 2 |
| `PUBINFO_LICENSE` | The record has one `dct:license` | step 2 |
| `PUBINFO_TEMPLATES` | The three `nt:wasCreatedFrom…` links are exactly the pinned values | `pinned.md` §2 |
| `ASSERTION_TYPE` | Referent type is in the v0.1 list; `owl:Class` is reported as an extension | slot C1 |
| `ASSERTION_LABEL` | `rdfs:label` with a language tag | slot C2 |
| `MAT_TARGET`, `MAT_LICENSE` | Each `fdof:materializes` node points to the referent and has `dct:license` and `dcat:accessURL` | slot B, M1 |
| `MAT_DATATYPES` | IANA media-type IRI, `xsd:nonNegativeInteger` byte size, `xsd:date` issued | slot B |
| `MAT_CHECKSUM` | `spdx:Checksum` node, SHA-256 algorithm, 64-hex value | slot B |
| `MAT_DOWNLOAD_URL` | Warning: checksum without `dcat:downloadURL` | slot B |
| `FAIA_PLACEMENT`, `FAIA_DATATYPE`, `FAIA_VALUE` | Subject is referent / `prov:Activity` / `this:`; `xsd:anyURI` and `xsd:string` ranges; known flag and activity codes | step 3, `pinned.md` §4 |

**Not checked** (still done by the `nanopub` skill / jar): cryptographic signature and Trusty URI
hash verification, the template conformance checker, and recomputing checksums from the download URL.

## Run locally (stdio)

```sh
bun install
claude mcp add npfdo -- bun /absolute/path/to/nanopub-mcp/src/stdio.ts
```

Then ask Claude something like *"check this np-FDO record"* and give it a `.trig` file.

To try it interactively in the MCP Inspector:

```sh
bun run inspect
```

## Run as an HTTP server

```sh
bun run start            # http://localhost:3000/mcp, health check at /health
MCP_TOKEN=secret bun run start   # require "Authorization: Bearer secret"
```

The server uses stateless [Streamable HTTP](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports#streamable-http)
on `/mcp`.

| Env var | Default | |
|---|---|---|
| `PORT` | `3000` | Listen port |
| `MCP_TOKEN` | unset | When set, `/mcp` requires `Authorization: Bearer <token>`. `/health` is always open |

## Deploy on Dokploy

1. In Dokploy, create an **Application**. Point it at this repository and set **Build Type: Dockerfile** (the default path is `./Dockerfile`).
2. Under **Environment**, optionally set `MCP_TOKEN`.
3. Under **Domains**, add your domain with **Container Port `3000`** and turn on HTTPS (Let's Encrypt).
4. Deploy. The image has a `HEALTHCHECK` against `/health`.

Connect a client:

```sh
# Claude Code
claude mcp add --transport http npfdo https://npfdo.example.com/mcp \
  --header "Authorization: Bearer $MCP_TOKEN"
```

For a **claude.ai custom connector**, leave `MCP_TOKEN` unset. Connectors support only no auth or
OAuth, not static bearer tokens. The tool is read-only and holds no secrets, so running it without
auth is acceptable.

To build and run the image yourself:

```sh
docker build -t npfdo-mcp .
docker run -p 3000:3000 -e MCP_TOKEN=secret npfdo-mcp
```

## Development

```sh
bun test            # rules + MCP protocol tests (in-memory and real HTTP)
bun run typecheck
```

The tests cover:

- **Golden records:** all published records in [`npfdo-core/records`](https://github.com/easchultes/npfdo-core/tree/main/records), unsigned and signed, in `test/fixtures/golden/`. Records 04–08 must conform. Templates 02/03 must fail `PUBINFO_TYPE`.
- **Record 01 is a known exception.** It is the specification record itself, minted before templates #2/#3 existed, and it conforms to itself. It fails only `PUBINFO_CONFORMS_TO` (unsigned) and `PUBINFO_TEMPLATES`.
- **Synthetic full record:** `test/fixtures/synthetic/full-record.trig` has a materialisation and FAIA statements in all three graphs.
- **Mutants:** one per rule. Each breaks exactly one thing in a conforming record and asserts that only that rule fires.
- **Protocol:** a real MCP client over `InMemoryTransport` and over Streamable HTTP with bearer auth.

```
src/
  stdio.ts              local entrypoint
  http.ts               HTTP entrypoint (Bun.serve, /mcp, /health, bearer auth)
  server.ts             McpServer factory
  tools/check-record.ts tool registration, zod input/output schemas
  npfdo/parse.ts        TriG → four graphs (N3.js)
  npfdo/rules.ts        the rules
  npfdo/pinned.ts       values copied from the skill's reference/pinned.md
```

## Licence and attribution

Licensed under the [Apache License 2.0](LICENSE). Copyright 2026 Snip Innovations; see [`NOTICE`](NOTICE).

The pinned values and rules are taken from `npfdo-skills` (docs CC BY 4.0, code Apache-2.0) and
`npfdo-core` (CC BY 4.0), both by Erik Schultes. The golden fixtures are copies of the published records in `npfdo-core`.

Security problems: see [`SECURITY.md`](SECURITY.md).
