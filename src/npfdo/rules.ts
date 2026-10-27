import type { Literal, Quad, Term } from "n3";
import { parseNanopub, type GraphRole, type ParsedNanopub } from "./parse";
import {
  FAIA,
  FAIA_ACTIVITY_CODES,
  FAIA_FLAGS,
  FAIA_STM_CODE_RE,
  IANA_MEDIA_TYPE_RE,
  NS,
  ORCID_RE,
  REFERENT_TYPES,
  SIGNATURE_PREDICATES,
  SPEC_RECORD,
  TEMP_NANOPUB_BASE,
  TEMPLATE_LINKS,
  TERM_RECORD_TYPE,
  TRUSTY_NANOPUB_RE,
} from "./pinned";

export type Severity = "error" | "warning" | "extension";

export interface Finding {
  rule: string;
  severity: Severity;
  message: string;
  graph?: GraphRole;
  subject?: string;
}

export interface CheckResult {
  conforms: boolean;
  signed: boolean;
  referent: string | null;
  identity: "introduces" | "describes" | null;
  findings: Finding[];
}

export interface CheckOptions {
  /** Full ORCID IRI the user declared (SKILL.md step 1), checked in step 5. */
  declaredOrcid?: string;
}

interface Ctx extends ParsedNanopub {
  declaredOrcid?: string;
  referent: string | null;
}

const XSD = (t: string) => `${NS.xsd}${t}`;

export function checkRecord(trig: string, opts: CheckOptions = {}): CheckResult {
  const parsed = parseNanopub(trig);
  if (!parsed.ok) {
    return {
      conforms: false,
      signed: false,
      referent: null,
      identity: null,
      findings: [{ rule: parsed.rule, severity: "error", message: parsed.message }],
    };
  }

  const { identity, referent, findings: identityFindings } = identityOf(parsed.np);
  const ctx: Ctx = { ...parsed.np, declaredOrcid: opts.declaredOrcid, referent };

  const findings = [
    ...nanopubIri(ctx),
    ...tempPrefix(ctx),
    ...signature(ctx),
    ...pubinfoType(ctx),
    ...identityFindings,
    ...pubinfoConformsTo(ctx),
    ...pubinfoCreated(ctx),
    ...pubinfoCreatorAndAttribution(ctx),
    ...pubinfoLicense(ctx),
    ...pubinfoTemplates(ctx),
    ...assertionReferent(ctx),
    ...materialisations(ctx),
    ...faia(ctx),
  ];

  return {
    conforms: !findings.some((f) => f.severity === "error"),
    signed: ctx.signed,
    referent,
    identity,
    findings,
  };
}

// --- helpers ---------------------------------------------------------------

function inGraph(ctx: ParsedNanopub, role: GraphRole): Quad[] {
  return ctx.quads.filter((q) => q.graph.value === ctx.graphs[role]);
}

function objects(ctx: ParsedNanopub, role: GraphRole, subject: string, predicate: string): Term[] {
  return inGraph(ctx, role)
    .filter((q) => q.subject.value === subject && q.predicate.value === predicate)
    .map((q) => q.object);
}

function isTypedLiteral(t: Term, datatype: string): t is Literal {
  return t.termType === "Literal" && (t as Literal).datatype.value === datatype;
}

function show(t: Term): string {
  if (t.termType !== "Literal") return `<${t.value}>`;
  const l = t as Literal;
  if (l.language) return `"${l.value}"@${l.language}`;
  return `"${l.value}"^^<${l.datatype.value}>`;
}

const err = (rule: string, message: string, graph?: GraphRole, subject?: string): Finding => ({
  rule,
  severity: "error",
  message,
  ...(graph && { graph }),
  ...(subject && { subject }),
});

// --- structure -------------------------------------------------------------

function nanopubIri(ctx: Ctx): Finding[] {
  if (!ctx.signed || TRUSTY_NANOPUB_RE.test(ctx.nanopub)) return [];
  return [
    err(
      "NANOPUB_IRI",
      `Nanopub IRI <${ctx.nanopub}> is neither a temporary ${TEMP_NANOPUB_BASE} IRI (unsigned) nor a w3id Trusty URI (signed).`,
      "head",
    ),
  ];
}

// SKILL.md step 2: this: and sub: must be equal and end in a slash.
function tempPrefix(ctx: Ctx): Finding[] {
  if (ctx.signed) return [];
  const { this: thisNs, sub } = ctx.prefixes;
  if (thisNs === undefined || sub === undefined) {
    return [err("TEMP_PREFIX", "Both the this: and sub: prefixes must be declared.")];
  }
  const out: Finding[] = [];
  if (thisNs !== sub) out.push(err("TEMP_PREFIX", `this: <${thisNs}> and sub: <${sub}> must be equal.`));
  if (!thisNs.endsWith("/") || !sub.endsWith("/")) {
    out.push(err("TEMP_PREFIX", "this: and sub: must end in a slash."));
  }
  if (ctx.nanopub !== thisNs) {
    out.push(err("TEMP_PREFIX", `The nanopub IRI <${ctx.nanopub}> must be this: <${thisNs}>.`, "head"));
  }
  return out;
}

// Hard rule 3 (unsigned), SKILL.md step 5 (signed).
function signature(ctx: Ctx): Finding[] {
  const sigQuads = ctx.quads.filter((q) => SIGNATURE_PREDICATES.includes(q.predicate.value));
  if (!ctx.signed) {
    return sigQuads.length === 0
      ? []
      : [
          err(
            "NO_HANDWRITTEN_SIGNATURE",
            `Unsigned record contains ${sigQuads.length} signature triple(s). Never hand-write npx:signedBy, npx:hasSignature, npx:hasPublicKey or npx:hasSignatureTarget; signing produces them.`,
          ),
        ];
  }

  const pubinfo = inGraph(ctx, "pubinfo");
  const signedBy = pubinfo.filter((q) => q.predicate.value === `${NS.npx}signedBy`).map((q) => q.object.value);
  const targets = pubinfo.filter((q) => q.predicate.value === `${NS.npx}hasSignatureTarget`);
  const out: Finding[] = [];
  if (!pubinfo.some((q) => q.predicate.value === `${NS.npx}hasSignature`)) {
    out.push(err("SIGNATURE_PRESENT", "Signed record has no npx:hasSignature in pubinfo.", "pubinfo"));
  }
  if (targets.length !== 1 || targets[0]!.object.value !== ctx.nanopub) {
    out.push(err("SIGNATURE_PRESENT", "npx:hasSignatureTarget must point to the nanopub itself.", "pubinfo"));
  }
  if (signedBy.length !== 1) {
    out.push(err("SIGNED_BY", `Expected exactly one npx:signedBy, found ${signedBy.length}.`, "pubinfo"));
  } else if (ctx.declaredOrcid && signedBy[0] !== ctx.declaredOrcid) {
    out.push(
      err("SIGNED_BY", `npx:signedBy <${signedBy[0]}> does not equal the declared ORCID <${ctx.declaredOrcid}>.`, "pubinfo"),
    );
  }
  return out;
}

// --- pubinfo (SKILL.md step 2) ---------------------------------------------

function pubinfoType(ctx: Ctx): Finding[] {
  const types = objects(ctx, "pubinfo", ctx.nanopub, `${NS.npx}hasNanopubType`).map((t) => t.value);
  return types.includes(`${NS.npfdo}FDORecord`)
    ? []
    : [err("PUBINFO_TYPE", "Missing npx:hasNanopubType npfdo:FDORecord on the nanopub.", "pubinfo")];
}

function identityOf(np: ParsedNanopub): {
  identity: CheckResult["identity"];
  referent: string | null;
  findings: Finding[];
} {
  const introduces = objects(np, "pubinfo", np.nanopub, `${NS.npx}introduces`);
  const describes = objects(np, "pubinfo", np.nanopub, `${NS.npx}describes`);
  if (introduces.length + describes.length !== 1) {
    return {
      identity: null,
      referent: null,
      findings: [
        err(
          "PUBINFO_IDENTITY",
          `Expected exactly one npx:introduces or npx:describes, found ${introduces.length + describes.length}.`,
          "pubinfo",
        ),
      ],
    };
  }
  const identity = introduces.length === 1 ? "introduces" : "describes";
  const referent = (introduces[0] ?? describes[0])!.value;
  const findings: Finding[] = [];
  const local = np.prefixes.sub ?? `${np.nanopub}/`;
  if (identity === "describes" && referent.startsWith(local)) {
    findings.push(
      err("PUBINFO_IDENTITY", `npx:describes must name an existing external IRI, not a local sub: IRI <${referent}>.`, "pubinfo"),
    );
  }
  return { identity, referent, findings };
}

function pubinfoConformsTo(ctx: Ctx): Finding[] {
  const values = objects(ctx, "pubinfo", ctx.nanopub, `${NS.dct}conformsTo`).map((t) => t.value);
  if (values.length === 1 && values[0] === SPEC_RECORD) return [];
  return [
    err(
      "PUBINFO_CONFORMS_TO",
      `dct:conformsTo must be exactly the np-FDO v0.1 specification record <${SPEC_RECORD}>, found ${values.map((v) => `<${v}>`).join(", ") || "none"}.`,
      "pubinfo",
    ),
  ];
}

function pubinfoCreated(ctx: Ctx): Finding[] {
  const values = objects(ctx, "pubinfo", ctx.nanopub, `${NS.dct}created`);
  const ok =
    values.length === 1 &&
    isTypedLiteral(values[0]!, XSD("dateTime")) &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(values[0]!.value);
  return ok
    ? []
    : [
        err(
          "PUBINFO_CREATED",
          `dct:created must be one xsd:dateTime in UTC (ending in Z), found ${values.map(show).join(", ") || "none"}.`,
          "pubinfo",
        ),
      ];
}

function pubinfoCreatorAndAttribution(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  const creators = objects(ctx, "pubinfo", ctx.nanopub, `${NS.dct}creator`).map((t) => t.value);
  const creator = creators.length === 1 && ORCID_RE.test(creators[0]!) ? creators[0]! : null;
  if (!creator) {
    out.push(err("PUBINFO_CREATOR", `dct:creator must be one ORCID IRI, found ${creators.map((c) => `<${c}>`).join(", ") || "none"}.`, "pubinfo"));
  } else if (ctx.declaredOrcid && creator !== ctx.declaredOrcid) {
    out.push(err("PUBINFO_CREATOR", `dct:creator <${creator}> does not equal the declared ORCID <${ctx.declaredOrcid}>.`, "pubinfo"));
  }

  const attributed = objects(ctx, "provenance", ctx.graphs.assertion, `${NS.prov}wasAttributedTo`).map((t) => t.value);
  if (attributed.length === 0) {
    out.push(err("PROV_ATTRIBUTION", "Provenance must state sub:assertion prov:wasAttributedTo <ORCID>.", "provenance"));
  } else if (creator && !attributed.includes(creator)) {
    out.push(
      err("PROV_ATTRIBUTION", `prov:wasAttributedTo ${attributed.map((a) => `<${a}>`).join(", ")} does not include dct:creator <${creator}>.`, "provenance"),
    );
  }
  return out;
}

function pubinfoLicense(ctx: Ctx): Finding[] {
  const values = objects(ctx, "pubinfo", ctx.nanopub, `${NS.dct}license`);
  return values.length === 1 && values[0]!.termType === "NamedNode"
    ? []
    : [err("PUBINFO_LICENSE", "The record itself must carry exactly one dct:license IRI.", "pubinfo")];
}

function pubinfoTemplates(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  for (const [predicate, expected] of Object.entries(TEMPLATE_LINKS)) {
    const got = objects(ctx, "pubinfo", ctx.nanopub, predicate).map((t) => t.value);
    const missing = expected.filter((e) => !got.includes(e));
    const extra = got.filter((g) => !expected.includes(g));
    if (missing.length || extra.length) {
      const name = predicate.slice(NS.nt.length);
      out.push(
        err(
          "PUBINFO_TEMPLATES",
          `nt:${name} must be exactly the pinned value(s).${missing.length ? ` Missing: ${missing.map((m) => `<${m}>`).join(", ")}.` : ""}${extra.length ? ` Unexpected: ${extra.map((x) => `<${x}>`).join(", ")}.` : ""}`,
          "pubinfo",
        ),
      );
    }
  }
  return out;
}

// --- assertion (SKILL.md step 1, slots C1/C2/B) ----------------------------

function assertionReferent(ctx: Ctx): Finding[] {
  if (!ctx.referent) return [];
  const r = ctx.referent;
  const out: Finding[] = [];

  const types = objects(ctx, "assertion", r, `${NS.rdf}type`).map((t) => t.value);
  const listed = types.filter((t) => REFERENT_TYPES.includes(t));
  if (listed.length === 0 && types.includes(TERM_RECORD_TYPE)) {
    out.push({
      rule: "ASSERTION_TYPE",
      severity: "extension",
      message: "owl:Class: a vocabulary-term record. Outside the v0.1 type choice list; permitted extension.",
      graph: "assertion",
      subject: r,
    });
  } else if (listed.length !== 1) {
    out.push(
      err(
        "ASSERTION_TYPE",
        `The referent must have exactly one type from the v0.1 choice list (bibo:Conference, bibo:Specification, skos:ConceptScheme, npfdo:SlideDeck, npfdo:Skill), found ${types.map((t) => `<${t}>`).join(", ") || "none"}. Any other type is a design question: stop and ask.`,
        "assertion",
        r,
      ),
    );
  }

  const labels = objects(ctx, "assertion", r, `${NS.rdfs}label`);
  if (labels.length === 0) {
    out.push(err("ASSERTION_LABEL", "The referent has no rdfs:label.", "assertion", r));
  } else if (!labels.every((l) => l.termType === "Literal" && (l as Literal).language)) {
    out.push(err("ASSERTION_LABEL", `rdfs:label must carry a language tag, found ${labels.map(show).join(", ")}.`, "assertion", r));
  }
  return out;
}

function materialisations(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  const nodes = inGraph(ctx, "assertion").filter((q) => q.predicate.value === `${NS.fdof}materializes`);

  for (const q of nodes) {
    const m = q.subject.value;
    const one = (p: string) => objects(ctx, "assertion", m, p);
    const fail = (rule: string, message: string) => out.push(err(rule, message, "assertion", m));

    if (ctx.referent && q.object.value !== ctx.referent) {
      fail("MAT_TARGET", `fdof:materializes points to <${q.object.value}>, not to the referent.`);
    }
    if (one(`${NS.dct}license`).length === 0) fail("MAT_LICENSE", "Materialisation has no dct:license (slot M1, required per node).");
    if (one(`${NS.dcat}accessURL`).length === 0) fail("MAT_LICENSE", "Materialisation has no dcat:accessURL.");

    for (const t of one(`${NS.dcat}mediaType`)) {
      if (t.termType !== "NamedNode" || !IANA_MEDIA_TYPE_RE.test(t.value)) {
        fail("MAT_DATATYPES", `dcat:mediaType must be an IANA media-type IRI (http://www.iana.org/assignments/media-types/<type>/<subtype>), found ${show(t)}.`);
      }
    }
    for (const t of one(`${NS.dcat}byteSize`)) {
      if (!isTypedLiteral(t, XSD("nonNegativeInteger")) || !/^\d+$/.test(t.value)) {
        fail("MAT_DATATYPES", `dcat:byteSize must be an xsd:nonNegativeInteger, found ${show(t)}.`);
      }
    }
    for (const t of one(`${NS.dct}issued`)) {
      if (!isTypedLiteral(t, XSD("date")) || !/^\d{4}-\d{2}-\d{2}$/.test(t.value)) {
        fail("MAT_DATATYPES", `dct:issued must be an xsd:date, found ${show(t)}.`);
      }
    }

    const checksums = one(`${NS.spdx}checksum`);
    if (checksums.length > 0 && one(`${NS.dcat}downloadURL`).length === 0) {
      out.push({
        rule: "MAT_DOWNLOAD_URL",
        severity: "warning",
        message: "A checksum is given but there is no dcat:downloadURL; the checksum must be computed from the bytes served there.",
        graph: "assertion",
        subject: m,
      });
    }
    for (const c of checksums) {
      const types = objects(ctx, "assertion", c.value, `${NS.rdf}type`).map((t) => t.value);
      const algorithms = objects(ctx, "assertion", c.value, `${NS.spdx}algorithm`).map((t) => t.value);
      const values = objects(ctx, "assertion", c.value, `${NS.spdx}checksumValue`);
      if (!types.includes(`${NS.spdx}Checksum`)) fail("MAT_CHECKSUM", `<${c.value}> is not typed spdx:Checksum.`);
      if (algorithms.length !== 1 || algorithms[0] !== `${NS.spdx}checksumAlgorithm_sha256`) {
        fail("MAT_CHECKSUM", "spdx:algorithm must be spdx:checksumAlgorithm_sha256.");
      }
      if (values.length !== 1 || values[0]!.termType !== "Literal" || !/^[0-9a-fA-F]{64}$/.test(values[0]!.value)) {
        fail("MAT_CHECKSUM", "spdx:checksumValue must be one 64-character hex SHA-256 literal.");
      }
    }
  }
  return out;
}

// --- FAIA (SKILL.md step 3, pinned.md §4) ----------------------------------

function faia(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  const predicates: string[] = Object.values(FAIA);
  const roles = ["assertion", "provenance", "pubinfo"] as const;
  const activities = objects(ctx, "provenance", ctx.graphs.assertion, `${NS.prov}wasGeneratedBy`).map((t) => t.value);

  for (const role of roles) {
    const quads = inGraph(ctx, role).filter((q) => predicates.includes(q.predicate.value));
    const valid = new Map<string, number>();

    for (const q of quads) {
      const s = q.subject.value;
      const fail = (rule: string, message: string) => out.push(err(rule, message, role, s));
      const before = out.length;

      // Without a known referent (PUBINFO_IDENTITY already failed) assertion placement can't be judged.
      const allowedSubject =
        role === "assertion"
          ? !ctx.referent || s === ctx.referent
          : role === "provenance"
            ? activities.includes(s)
            : s === ctx.nanopub;
      if (!allowedSubject) {
        const expected = {
          assertion: "the referent",
          provenance: "the activity linked by sub:assertion prov:wasGeneratedBy",
          pubinfo: "the nanopub (this:)",
        }[role];
        fail("FAIA_PLACEMENT", `FAIA statement on <${s}> in the ${role} graph; the subject there must be ${expected}.`);
      }

      const name = q.predicate.value.slice(NS.faiaOnt.length);
      if (q.predicate.value === FAIA.flag || q.predicate.value === FAIA.activityCode) {
        if (!isTypedLiteral(q.object, XSD("anyURI"))) {
          fail("FAIA_DATATYPE", `faia_ont:${name} takes the concept IRI as an xsd:anyURI literal, found ${show(q.object)}.`);
        } else if (q.predicate.value === FAIA.flag && !FAIA_FLAGS.includes(q.object.value)) {
          fail("FAIA_VALUE", `Unknown FAIA flag ${show(q.object)}; expected HCC, AAC or AIG.`);
        } else if (
          q.predicate.value === FAIA.activityCode &&
          !FAIA_ACTIVITY_CODES.includes(q.object.value) &&
          !FAIA_STM_CODE_RE.test(q.object.value)
        ) {
          fail("FAIA_VALUE", `Unknown FAIA activity code ${show(q.object)}.`);
        }
      } else if (!isTypedLiteral(q.object, XSD("string"))) {
        fail("FAIA_DATATYPE", `faia_ont:${name} takes an xsd:string literal, found ${show(q.object)}.`);
      }

      if (out.length === before) valid.set(s, (valid.get(s) ?? 0) + 1);
    }

    if (role === "provenance" && valid.size > 0) {
      for (const a of valid.keys()) {
        const types = objects(ctx, "provenance", a, `${NS.rdf}type`).map((t) => t.value);
        if (!types.includes(`${NS.prov}Activity`)) {
          out.push(err("FAIA_PLACEMENT", `<${a}> carries FAIA statements but is not typed prov:Activity.`, role, a));
        }
      }
    }
    for (const [s, n] of valid) {
      out.push({
        rule: "FAIA_EXTENSION",
        severity: "extension",
        message: `${n} FAIA statement(s) in the ${role} graph. FAIA is an extension under v0.1 and is not checked by the template conformance checker.`,
        graph: role,
        subject: s,
      });
    }
  }
  return out;
}
