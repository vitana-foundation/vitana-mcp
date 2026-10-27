# Plan: np-FDO MCP server (first slice)

> **Status:** the first slice is implemented (see `README.md`). Changes from this plan:
> - Added rules `NANOPUB_IRI`, `SIGNATURE_PRESENT`, `MAT_TARGET` and `FAIA_EXTENSION`.
> - Record 01 turned out to be a bootstrap exception: it conforms to itself and uses pre-np-FDO templates.
> - Added a Streamable HTTP entrypoint and a Dockerfile for Dokploy.

Source skill: [`easchultes/npfdo-skills/skills/npfdo-mint`](https://github.com/easchultes/npfdo-skills/blob/main/skills/npfdo-mint/SKILL.md)
Spec and golden records: [`easchultes/npfdo-core`](https://github.com/easchultes/npfdo-core)

## 1. What the skill does, and where an MCP server helps

`npfdo-mint` is an 8-step procedure that the model runs:

| Step | What | Who does it today | Fit for a deterministic MCP tool |
|---|---|---|---|
| 1 Elicit | ORCID, type, label, identity, materialisations, FAIA | model asks the user | No. This is conversation and stays in the model |
| 2 Write TriG | fill the skeleton, pinned IRIs | model writes free text | Yes, later: `build_npfdo_record` |
| 3 FAIA placement | 3 possible graphs, literal typing | model | part of build and check |
| **4 Check** | jar `check` + Python template checker + **np-FDO rules the model checks by reading** | model reads the TriG | **Yes. First slice** |
| 5 Sign and verify | jar `sign`, `npx:signedBy == declared ORCID` | jar + model | Yes, later |
| 6 Stop | print the gate command | model | trivial |
| 7 Log | append to `MINTING_LOG.md` | model | maybe |
| 8 Supersede | `npx:supersedes` | model | part of build |

Most of the np-FDO-specific rules live only in prose: `this:`/`sub:` must be equal and end in `/`,
the pinned `dct:conformsTo` and template links must be exact, each materialisation needs its own
licence, FAIA literals need the right datatypes, and so on. Today they are checked by the model
reading its own output, which is the weakest link and caused the `//assertion` bug the skill
mentions. A deterministic checker gives the most value for the least code.

## 2. The one endpoint: `check_npfdo_record`

A **read-only** tool. It takes TriG and returns a structured list of findings against the np-FDO
layer (SKILL.md steps 2–5 and `reference/pinned.md`). It does not sign, publish or touch the
network or `~/.nanopub/`. This follows the skill's hard rules 1–3 by design: the server has no
code paths that could break them.

### Input (zod)

```ts
{
  trig: string,                 // the record, unsigned or signed
  declaredOrcid?: string,       // e.g. "https://orcid.org/0000-0001-8888-635X" (step 1 / step 5)
}
```

### Output (`structuredContent`, plus a short text summary)

```ts
{
  conforms: boolean,            // no findings of severity "error"
  signed: boolean,              // auto-detected: npx:hasSignature present
  referent: string | null,
  identity: "introduces" | "describes" | null,
  findings: Array<{
    rule: string,               // stable ID, e.g. "PUBINFO_CONFORMS_TO"
    severity: "error" | "warning" | "extension",
    message: string,
    graph?: "head" | "assertion" | "provenance" | "pubinfo",
    subject?: string,
  }>,
}
```

`extension` covers what the skill calls "expected unmatched items", for example FAIA statements,
`owl:Class` on term records, and type-specific slots. They are reported but never fail the check.

### Rules for the first slice

Each rule cites the SKILL.md passage it comes from.

**Structure**
- `PARSE`: valid TriG (N3.js).
- `GRAPHS`: exactly Head, assertion, provenance, pubinfo, and Head links all three.
- `TEMP_PREFIX` (unsigned only): `this:` and `sub:` are declared, equal, and end in `/` (step 2).
- `NO_HANDWRITTEN_SIGNATURE` (unsigned only): no `npx:signedBy|hasSignature|hasPublicKey|hasSignatureTarget` (hard rule 3).

**Pubinfo** (step 2)
- `PUBINFO_TYPE`: `npx:hasNanopubType npfdo:FDORecord`.
- `PUBINFO_IDENTITY`: exactly one of `npx:introduces` / `npx:describes`, and its object is the assertion's typed subject.
- `PUBINFO_CONFORMS_TO`: equals the pinned spec record `#1`.
- `PUBINFO_CREATED`: `xsd:dateTime` in UTC (`...Z`).
- `PUBINFO_CREATOR`: an ORCID IRI. If `declaredOrcid` is given, it must equal it.
- `PUBINFO_LICENSE`: present.
- `PUBINFO_TEMPLATES`: the three `nt:wasCreatedFrom…` predicates carry exactly the pinned IRIs.

**Provenance**
- `PROV_ATTRIBUTION`: `sub:assertion prov:wasAttributedTo <ORCID>` matches `dct:creator`.

**Assertion** (step 1, slots C1/C2/C5/B)
- `ASSERTION_TYPE`: referent type is in the v0.1 list (`bibo:Conference`, `bibo:Specification`, `skos:ConceptScheme`, `npfdo:SlideDeck`, `npfdo:Skill`). `owl:Class` is reported as an `extension` (term record).
- `ASSERTION_LABEL`: `rdfs:label` with a language tag.
- `MAT_LICENSE`: every `fdof:materializes` node has `dct:license` (slot M1) and `dcat:accessURL`.
- `MAT_DOWNLOAD_URL`: warning if there is a checksum but no `dcat:downloadURL`.
- `MAT_DATATYPES`: `dcat:mediaType` matches the IANA IRI pattern, `dcat:byteSize` is `xsd:nonNegativeInteger`, `dct:issued` is `xsd:date`.
- `MAT_CHECKSUM`: the node is an `spdx:Checksum` with `spdx:checksumAlgorithm_sha256` and a 64-hex value. Recomputing it from the download URL is **out of scope** (no network).

**FAIA** (step 3, `pinned.md` §4)
- `FAIA_DATATYPE`: `faiaFlag`/`activityCode` are `xsd:anyURI` literals and `systemAttribution`/`systemVersion` are `xsd:string`.
- `FAIA_VALUE`: flag ∈ {HCC, AAC, AIG}. The activity code is in the vocabulary (core 6 + STM-*).
- `FAIA_PLACEMENT`: the subject is the referent (assertion), `sub:activity` (provenance) or `this:` (pubinfo). Valid FAIA is reported as `extension`.

**Signed file only** (step 5)
- `SIGNED_BY`: if `declaredOrcid` is given, `npx:signedBy` must equal it.
- Cryptographic signature and Trusty URI verification are **not** in this slice (see §6).

**Not in this slice:** the template conformance checker (Python, upstream skill), the jar's
well-formedness check, and checksum recomputation.

## 3. Stack

**TypeScript + Bun is a good choice, and it's what I'd use.**

- The official **`@modelcontextprotocol/sdk`** (TS, v1.32.x) is the reference MCP SDK. It has the
  most examples, and `McpServer.registerTool` takes zod schemas for `inputSchema`/`outputSchema`
  directly. It runs on Bun without changes over stdio.
- **`n3`** (N3.js, v2.13.x) parses TriG with named graphs and reports prefixes, which `TEMP_PREFIX` needs.
- **`zod`** for input and output schemas. Pin a version the SDK supports.
- **`bun test`** for tests. No build step: `bun src/index.ts` runs directly.

**When Python would be the better choice:** Python with **FastMCP** (the official Python SDK) is
the other popular option, and its RDF ecosystem is stronger: `rdflib`, `pySHACL`, and
`nanopub-py`, which can sign and publish natively. The upstream template checker is also Python.
If the roadmap moves soon to SHACL validation, signing, or reusing `check-nanopub-conformance.py`,
Python would cost less code. For the first slice (parse + rule checks) N3.js is enough. Signing
can later shell out to the same Java jar the skill already uses, or use
[`@nanopub/sign`](https://www.npmjs.com/package/@nanopub/sign) (a WASM build of nanopub-rs). That
package is v0.2.0 with ~200 downloads a month, so treat it as young.

## 4. Layout

```
package.json            bun, deps: @modelcontextprotocol/sdk, n3, zod; dev: @types/n3, typescript
tsconfig.json
src/
  index.ts              McpServer + StdioServerTransport; registers the one tool
  tools/check-record.ts zod input/output schemas, handler: parse → run rules → result
  npfdo/parse.ts        N3 → { prefixes, graphs: { head, assertion, provenance, pubinfo }, signed }
  npfdo/rules.ts        one small function per rule ID, each returns Finding[]
  npfdo/pinned.ts       constants copied from reference/pinned.md (with source comment)
test/
  fixtures/golden/      unsigned + signed records 01, 04–08 from npfdo-core/records
  fixtures/broken/      one mutant per rule (see §5)
  rules.test.ts
  server.test.ts
```

The tool is registered with `annotations: { readOnlyHint: true, openWorldHint: false }`.

## 5. Verification

1. **Golden positives.** Every published FDO record in `npfdo-core/records/` (01, 04, 05, 06, 07,
   08, both unsigned and `-signed`) must return `conforms: true`. The real, published records are
   the ground truth. Term records (05–07) must show `owl:Class`/SKOS as `extension`, not `error`.
   With `declaredOrcid = https://orcid.org/0000-0001-8888-635X` they must still pass.
2. **Golden negatives.** Templates 02 and 03 are not FDO records and must fail `PUBINFO_TYPE`.
3. **Mutation tests.** For each rule, one fixture derived from `08-conference-record.trig` breaks
   exactly that rule, and the test asserts that rule and only that rule fires. Examples:
   `this:` without a trailing slash, `this:` ≠ `sub:`, a wrong `dct:conformsTo`, a missing
   materialisation licence, a FAIA flag as a plain string, a label without a language tag, a
   hand-written `npx:signedBy` in an unsigned file, a non-UTC `dct:created`, and a
   `declaredOrcid` mismatch.
4. **Protocol test.** `server.test.ts` connects a real SDK `Client` to the server over
   `InMemoryTransport`. It asserts `listTools` returns exactly `check_npfdo_record` with its
   schemas, and that a `callTool` on a golden and a broken fixture returns `structuredContent`
   that validates against the output schema.
5. **Manual smoke test.**
   - `bunx @modelcontextprotocol/inspector bun src/index.ts`, then paste a record.
   - `claude mcp add npfdo -- bun /abs/path/src/index.ts`, then ask Claude to check `08-conference-record.trig`.
6. **Optional cross-check** (only if `NP_JAR` is set locally). On signed golden files the jar's
   `check -v` and our tool should agree. This is a sanity check, not part of CI.

Done means: `bun test` is green on 1–4, and step 5 works in Claude Code.

## 6. Later (explicitly not now)

- `build_npfdo_record`: structured, elicited declarations in, unsigned TriG out (step 2). It writes the pinned values and prefixes, so the slash bug can't happen. Its output is run through `check_npfdo_record`.
- `inspect_materialisation`: fetches a download URL and returns SHA-256, byte size and server `Content-Type` (for information only, never used as the media type).
- `sign_record` / `verify_signed_record`: jar or `@nanopub/sign`, Trusty URI, file SHA-256, `signedBy` check (step 5), and the printed gate command (step 6).
- **Publishing stays out of the server.** The skill's hard rule 1 says a human runs `npfdo-gate-publish.sh`.
- Optionally wrap the pinned values as MCP **resources** (`npfdo://pinned`, `npfdo://skeleton`), so the model reads them rather than recalling them.

## 7. Open questions

1. Should the tool also accept a file `path`, or only a TriG string? The plan uses a string only, because the records are small and clients can read files.
2. Should a FAIA statement in the wrong place (for example the referent in pubinfo) be an `error` or a `warning`? The plan uses `error`.
3. Should the skill itself later call this tool in step 4 instead of only reading the TriG? That would need a change in `npfdo-skills`.
