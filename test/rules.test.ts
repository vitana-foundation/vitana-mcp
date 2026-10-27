import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { checkRecord, type CheckResult } from "../src/npfdo/rules";

const ORCID = "https://orcid.org/0000-0001-8888-635X";
const golden = (name: string) => readFileSync(`${import.meta.dir}/fixtures/golden/${name}.trig`, "utf8");
const full = readFileSync(`${import.meta.dir}/fixtures/synthetic/full-record.trig`, "utf8");

const errorRules = (r: CheckResult) => [...new Set(r.findings.filter((f) => f.severity === "error").map((f) => f.rule))].sort();

describe("golden records from npfdo-core", () => {
  const records = ["04-example-record", "05-term-FDORecord", "06-term-SlideDeck", "07-term-Skill", "08-conference-record"];
  for (const name of records) {
    for (const variant of ["", "-signed"]) {
      test(`${name}${variant} conforms`, () => {
        const r = checkRecord(golden(`${name}${variant}`), { declaredOrcid: ORCID });
        expect(errorRules(r)).toEqual([]);
        expect(r.conforms).toBe(true);
        expect(r.signed).toBe(variant === "-signed");
        expect(r.identity).toBe("introduces");
      });
    }
  }

  test("term records report owl:Class as an extension, not an error", () => {
    const r = checkRecord(golden("05-term-FDORecord"));
    expect(r.findings).toContainEqual(expect.objectContaining({ rule: "ASSERTION_TYPE", severity: "extension" }));
  });

  // Record #1 was minted before templates #2/#3 existed and conforms to itself, so it cannot meet
  // the pinned rules that later records follow. Its signed form resolves this: to record #1.
  test("01 specification record fails only the bootstrap rules", () => {
    expect(errorRules(checkRecord(golden("01-specification-record")))).toEqual(["PUBINFO_CONFORMS_TO", "PUBINFO_TEMPLATES"]);
    expect(errorRules(checkRecord(golden("01-specification-record-signed")))).toEqual(["PUBINFO_TEMPLATES"]);
  });

  for (const name of ["02-assertion-template", "03-pubinfo-template"]) {
    test(`${name} is not an FDO record`, () => {
      const r = checkRecord(golden(name));
      expect(r.conforms).toBe(false);
      expect(errorRules(r)).toContain("PUBINFO_TYPE");
    });
  }
});

describe("synthetic full record", () => {
  test("conforms, with FAIA reported as extensions in all three graphs", () => {
    const r = checkRecord(full, { declaredOrcid: ORCID });
    expect(errorRules(r)).toEqual([]);
    const faia = r.findings.filter((f) => f.rule === "FAIA_EXTENSION").map((f) => f.graph);
    expect(faia.sort()).toEqual(["assertion", "provenance", "pubinfo"]);
  });
});

// Each mutant breaks exactly one rule of a conforming record; only that rule may fire.
const mutants: Array<{ name: string; base: string; from: string | RegExp; to: string; rule: string; orcid?: string }> = [
  { name: "unparseable TriG", base: full, from: "sub:Head {", to: "sub:Head {{", rule: "PARSE" },
  {
    name: "this: without trailing slash puts graphs outside the nanopub",
    base: full,
    from: "@prefix this: <http://purl.org/nanopub/temp/npfdo-full/>",
    to: "@prefix this: <http://purl.org/nanopub/temp/npfdo-full>",
    rule: "TEMP_PREFIX",
  },
  {
    name: "sub: without trailing slash",
    base: full,
    from: "@prefix sub: <http://purl.org/nanopub/temp/npfdo-full/>",
    to: "@prefix sub: <http://purl.org/nanopub/temp/npfdo-full>",
    rule: "TEMP_PREFIX",
  },
  { name: "missing provenance link", base: full, from: "np:hasProvenance sub:provenance ;", to: "", rule: "GRAPHS" },
  {
    name: "hand-written signature",
    base: full,
    from: "dct:license <https://creativecommons.org/licenses/by/4.0/> ;\n    nt:",
    to: "dct:license <https://creativecommons.org/licenses/by/4.0/> ;\n    npx:signedBy orcid:0000-0001-8888-635X ;\n    nt:",
    rule: "NO_HANDWRITTEN_SIGNATURE",
  },
  { name: "missing FDORecord type", base: full, from: "npx:hasNanopubType npfdo:FDORecord ;", to: "", rule: "PUBINFO_TYPE" },
  {
    name: "both introduces and describes",
    base: full,
    from: "npx:introduces sub:deck ;",
    to: "npx:introduces sub:deck ;\n    npx:describes <https://example.org/x> ;",
    rule: "PUBINFO_IDENTITY",
  },
  {
    name: "wrong dct:conformsTo",
    base: full,
    from: "RAYTT7oW0dbPdx3PqIA1m9XBLRGYVqmAhzLY7vLTMG1GI",
    to: "RAYTT7oW0dbPdx3PqIA1m9XBLRGYVqmAhzLY7vLTMG1GX",
    rule: "PUBINFO_CONFORMS_TO",
  },
  { name: "non-UTC dct:created", base: full, from: "2026-10-27T12:00:00Z", to: "2026-10-27T12:00:00+01:00", rule: "PUBINFO_CREATED" },
  { name: "dct:created as plain string", base: full, from: '"2026-10-27T12:00:00Z"^^xsd:dateTime', to: '"2026-10-27T12:00:00Z"', rule: "PUBINFO_CREATED" },
  {
    // Creator and attribution agree with each other, but not with what the user declared.
    name: "creator differs from declared ORCID",
    base: full,
    from: /orcid:0000-0001-8888-635X/g,
    to: "orcid:0000-0002-1825-0097",
    rule: "PUBINFO_CREATOR",
    orcid: ORCID,
  },
  {
    name: "attribution differs from creator",
    base: full,
    from: "sub:assertion prov:wasAttributedTo orcid:0000-0001-8888-635X",
    to: "sub:assertion prov:wasAttributedTo orcid:0000-0002-1825-0097",
    rule: "PROV_ATTRIBUTION",
  },
  {
    name: "missing record licence",
    base: full,
    from: "dct:license <https://creativecommons.org/licenses/by/4.0/> ;\n    nt:",
    to: "nt:",
    rule: "PUBINFO_LICENSE",
  },
  {
    name: "missing pubinfo template link",
    base: full,
    from: ", <https://w3id.org/np/RACJ58Gvyn91LqCKIO9zu1eijDQIeEff28iyDrJgjSJF8>",
    to: "",
    rule: "PUBINFO_TEMPLATES",
  },
  { name: "type outside the choice list", base: full, from: "sub:deck a npfdo:SlideDeck", to: "sub:deck a <https://schema.org/Book>", rule: "ASSERTION_TYPE" },
  { name: "label without language tag", base: full, from: '"Example: np-FDO in five slides"@en', to: '"Example: np-FDO in five slides"', rule: "ASSERTION_LABEL" },
  {
    name: "materialisation without licence",
    base: full,
    from: "dcat:downloadURL <https://example.org/deck.pdf> ;\n    dct:license <https://creativecommons.org/licenses/by/4.0/> ;",
    to: "dcat:downloadURL <https://example.org/deck.pdf> ;",
    rule: "MAT_LICENSE",
  },
  {
    name: "materialisation of another object",
    base: full,
    from: "sub:file fdof:materializes sub:deck",
    to: "sub:file fdof:materializes <https://example.org/other>",
    rule: "MAT_TARGET",
  },
  {
    name: "media type as a string",
    base: full,
    from: "<http://www.iana.org/assignments/media-types/application/pdf>",
    to: '"application/pdf"',
    rule: "MAT_DATATYPES",
  },
  { name: "byteSize untyped", base: full, from: '"12345"^^xsd:nonNegativeInteger', to: '"12345"', rule: "MAT_DATATYPES" },
  { name: "checksum too short", base: full, from: '"fde7fc201133b7eaa340fc90ebb9ed8ff5eb96529f198229759a385cd4a8c140"', to: '"fde7fc20"', rule: "MAT_CHECKSUM" },
  { name: "checksum with md5", base: full, from: "spdx:checksumAlgorithm_sha256", to: "spdx:checksumAlgorithm_md5", rule: "MAT_CHECKSUM" },
  {
    name: "FAIA flag as plain string",
    base: full,
    from: 'faia_ont:faiaFlag "https://w3id.org/faia-framework/faia_vocab/HCC"^^xsd:anyURI',
    to: 'faia_ont:faiaFlag "https://w3id.org/faia-framework/faia_vocab/HCC"',
    rule: "FAIA_DATATYPE",
  },
  {
    name: "unknown FAIA flag",
    base: full,
    from: "faia_vocab/HCC",
    to: "faia_vocab/XYZ",
    rule: "FAIA_VALUE",
  },
  {
    name: "FAIA on the wrong subject",
    base: full,
    from: "sub:deck a npfdo:SlideDeck ;",
    to: 'sub:file faia_ont:faiaFlag "https://w3id.org/faia-framework/faia_vocab/AIG"^^xsd:anyURI .\n  sub:deck a npfdo:SlideDeck ;',
    rule: "FAIA_PLACEMENT",
  },
  { name: "FAIA activity not typed prov:Activity", base: full, from: "sub:activity a prov:Activity ;", to: "sub:activity", rule: "FAIA_PLACEMENT" },
  {
    name: "signed record signed by someone else",
    base: golden("08-conference-record-signed"),
    from: "npx:signedBy orcid:0000-0001-8888-635X",
    to: "npx:signedBy orcid:0000-0002-1825-0097",
    rule: "SIGNED_BY",
    orcid: ORCID,
  },
  {
    name: "signed record with a malformed nanopub IRI",
    base: golden("08-conference-record-signed"),
    from: /RAwBRuyJaw0ogGwUTxl8woy3nHPcFvDGCXBUXSQJfhZVc/g,
    to: "not-a-trusty-uri",
    rule: "NANOPUB_IRI",
  },
];

describe("mutants", () => {
  for (const m of mutants) {
    test(`${m.name} → ${m.rule}`, () => {
      const mutated = m.base.replace(m.from, m.to);
      expect(mutated).not.toBe(m.base);
      const r = checkRecord(mutated, { declaredOrcid: m.orcid });
      expect(r.conforms).toBe(false);
      expect(errorRules(r)).toEqual([m.rule]);
    });
  }

  test("checksum without download URL is a warning, not an error", () => {
    const r = checkRecord(full.replace("dcat:downloadURL <https://example.org/deck.pdf> ;", ""));
    expect(r.conforms).toBe(true);
    expect(r.findings).toContainEqual(expect.objectContaining({ rule: "MAT_DOWNLOAD_URL", severity: "warning" }));
  });
});
