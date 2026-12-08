// AUTHOR: Erik Schultes (ORCID: 0000-0001-8888-635X)
// SESSION: Making MAC FAIR/Dec 9 webinar preparations (5)
// DATE: 2026-12-08
// URL: https://claude.ai/chat/84c1e521-7107-440a-8ba1-6229af4f0c08
// CREATED_AT: P08/R08
// DESCRIPTION: fep_validate core. A port of the reference harness npfdo_validate.py (npfdo-skills v0.1.1,
//   SHA-256 835c71a7...): graph-specific SHACL node shapes run on the three named graphs of a record, the harness
//   supplying the focus nodes (#assertion -> referent, #provenance -> assertion-graph IRI, #pubinfo -> nanopub IRI);
//   shapes with their own targets run on every graph. Shapes are loaded from pinned files, never from their IRIs.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Parser, type Quad } from "n3";
import rdf from "@zazuko/env/web.js";
import SHACLValidator from "rdf-validate-shacl";
import { DCT, FDO_RECORD, MAC_RECORDS, NP, NPX, RDF_TYPE, ROOT_PROFILE_RECORD, SH, SHAPES, type PinnedShape } from "./config";
import { checkRecord } from "../npfdo/rules";

export type Part = "assertion" | "provenance" | "pubinfo";
export type ProfileId = PinnedShape["id"];

export interface Finding {
  severity: "Violation" | "Warning" | "Info";
  graph: Part;
  focus: string;
  path: string | null;
  message: string;
  /** Source shape IRI; null when the shape is a blank node inside a named shape. */
  shape: string | null;
}

export interface ToolProfileFinding {
  rule: string;
  level: string;
  message: string;
}

export interface ValidationReport {
  verdict: "conformant" | "non-conformant";
  nanopub: string;
  referents: string[];
  profilesApplied: { id: ProfileId; iri: string; sha256: string; record: string | null }[];
  rootProfile: { record: string; linkedByRecord: boolean };
  isFdoRecord: boolean;
  findings: Finding[];
  /** September checks of check_npfdo_record: informational only, never errors (MCP-FEP outline R7). */
  toolProfile: ToolProfileFinding[];
}

const sha256 = (s: string | Uint8Array) => createHash("sha256").update(s).digest("hex");

interface LoadedShape { pinned: PinnedShape; quads: Quad[] }
const shapeCache = new Map<ProfileId, LoadedShape>();

/** Loads a pinned shape file and refuses it if its SHA-256 differs from the pinned value. */
export function loadShape(id: ProfileId): LoadedShape {
  const hit = shapeCache.get(id);
  if (hit) return hit;
  const pinned = SHAPES[id];
  const text = readFileSync(new URL(`./shapes/${pinned.file}`, import.meta.url), "utf8");
  const actual = sha256(text);
  if (actual !== pinned.sha256) {
    throw new Error(`Shape file ${pinned.file} has SHA-256 ${actual}, pinned ${pinned.sha256}; refusing to validate.`);
  }
  const loaded = { pinned, quads: new Parser({ format: "text/turtle" }).parse(text) };
  shapeCache.set(id, loaded);
  return loaded;
}

export class RecordError extends Error {}

interface RecordGraphs { nanopub: string; graphs: Record<Part, string>; quads: Quad[] }

function locate(quads: Quad[]): RecordGraphs {
  const heads = quads.filter((q) => q.predicate.value === `${NP}hasAssertion` && q.graph.termType === "NamedNode");
  if (heads.length === 0) throw new RecordError("No head graph: no statement with np:hasAssertion in a named graph.");
  const head = heads[0]!.graph.value;
  const np = quads.find((q) => q.graph.value === head && q.predicate.value === RDF_TYPE && q.object.value === `${NP}Nanopublication`);
  if (!np) throw new RecordError("The head graph types no np:Nanopublication.");
  const nanopub = np.subject.value;
  const one = (p: string) => {
    const v = quads.filter((q) => q.graph.value === head && q.subject.value === nanopub && q.predicate.value === p);
    if (v.length !== 1) throw new RecordError(`The head graph must link exactly one ${p.split("#")[1]}.`);
    return v[0]!.object.value;
  };
  return {
    nanopub,
    quads,
    graphs: { assertion: one(`${NP}hasAssertion`), provenance: one(`${NP}hasProvenance`), pubinfo: one(`${NP}hasPublicationInfo`) },
  };
}

export function parseRecord(trig: string): RecordGraphs {
  let quads: Quad[];
  try {
    quads = new Parser({ format: "application/trig" }).parse(trig);
  } catch (e) {
    throw new RecordError(`Not valid TriG: ${(e as Error).message}`);
  }
  return locate(quads);
}

const inGraph = (r: RecordGraphs, part: Part) => r.quads.filter((q) => q.graph.value === r.graphs[part]);

/** Which profiles apply: the root always; the MAC access profile for configured MAC records or on request. */
export function profilesFor(r: RecordGraphs, requested: ProfileId[] = []): ProfileId[] {
  const pub = inGraph(r, "pubinfo");
  const supersedes = pub.filter((q) => q.subject.value === r.nanopub && q.predicate.value === `${NPX}supersedes`).map((q) => q.object.value);
  const isMac = MAC_RECORDS.has(r.nanopub) || supersedes.some((s) => MAC_RECORDS.has(s));
  const ids = new Set<ProfileId>(["root", ...requested]);
  if (isMac) ids.add("mac-access");
  return [...ids];
}

export async function validateRecord(trig: string, requested: ProfileId[] = []): Promise<ValidationReport> {
  const r = parseRecord(trig);
  const ids = profilesFor(r, requested);
  const shapes = ids.map(loadShape);
  const shapeQuads = shapes.flatMap((s) => s.quads);

  const pub = inGraph(r, "pubinfo");
  let referents = [...new Set(pub
    .filter((q) => q.subject.value === r.nanopub && (q.predicate.value === `${NPX}introduces` || q.predicate.value === `${NPX}describes`))
    .map((q) => q.object.value))];
  // As in the reference harness: with more than one linked IRI, the assertion shapes target only those the
  // assertion graph describes (all of them if it describes none), so findings stay at their root cause (C5).
  if (referents.length > 1) {
    const described = referents.filter((ref) => inGraph(r, "assertion").some((q) => q.subject.value === ref));
    if (described.length) referents = described;
  }
  const focus: Record<Part, string[]> = { assertion: referents, provenance: [r.graphs.assertion], pubinfo: [r.nanopub] };

  const nodeShapes = [...new Set(shapeQuads
    .filter((q) => q.predicate.value === RDF_TYPE && q.object.value === `${SH}NodeShape` && q.subject.termType === "NamedNode")
    .map((q) => q.subject.value))];

  const findings: Finding[] = [];
  for (const part of ["assertion", "provenance", "pubinfo"] as Part[]) {
    const sg = rdf.dataset();
    for (const q of shapeQuads) sg.add(rdf.quad(q.subject, q.predicate, q.object));
    for (const s of nodeShapes) {
      if (!s.endsWith(`#${part}`)) continue;
      for (const f of focus[part]) sg.add(rdf.quad(rdf.namedNode(s), rdf.namedNode(`${SH}targetNode`), rdf.namedNode(f)));
    }
    const data = rdf.dataset();
    for (const q of inGraph(r, part)) data.add(rdf.quad(q.subject, q.predicate, q.object));
    const report = await new SHACLValidator(sg, { factory: rdf }).validate(data);
    for (const res of report.results) {
      const sev = (res.severity?.value ?? `${SH}Violation`).split("#")[1] as Finding["severity"];
      findings.push({
        severity: sev,
        graph: part,
        focus: res.focusNode?.value ?? "",
        path: res.path?.value ?? null,
        message: (res.message ?? []).map((m) => m.value).join(" "),
        shape: res.sourceShape?.termType === "NamedNode" ? res.sourceShape.value : null,
      });
    }
  }

  const conformsTo = pub.filter((q) => q.subject.value === r.nanopub && q.predicate.value === `${DCT}conformsTo`).map((q) => q.object.value);
  const isFdoRecord = pub.some((q) => q.subject.value === r.nanopub && q.predicate.value === `${NPX}hasNanopubType` && q.object.value === FDO_RECORD);

  const sept = checkRecord(trig, {});
  const toolProfile = sept.findings.map((f) => ({ rule: f.rule, level: f.severity, message: f.message }));

  return {
    verdict: findings.some((f) => f.severity === "Violation") ? "non-conformant" : "conformant",
    nanopub: r.nanopub,
    referents,
    profilesApplied: shapes.map((s) => ({ id: s.pinned.id, iri: s.pinned.iri, sha256: s.pinned.sha256, record: s.pinned.record })),
    rootProfile: { record: ROOT_PROFILE_RECORD, linkedByRecord: conformsTo.includes(ROOT_PROFILE_RECORD) },
    isFdoRecord,
    findings,
    toolProfile,
  };
}
