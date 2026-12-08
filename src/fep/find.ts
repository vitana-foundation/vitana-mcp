// AUTHOR: Erik Schultes (ORCID: 0000-0001-8888-635X)
// SESSION: Making MAC FAIR/Dec 9 webinar preparations (5)
// DATE: 2026-12-08
// URL: https://claude.ai/chat/84c1e521-7107-440a-8ba1-6229af4f0c08
// CREATED_AT: P08/R08
// DESCRIPTION: fep_find_records core (v0.2.1: service lookup moved to a second query). Query Q1 of the agent pack §4 (marker, not an example, not invalidated by the
//   same key) with the admission rule of decision D4-7 (conformance to the root profile #14, latest version only),
//   scoped to the 34 live records for 9 December, plus optional filters on dct:accessRights and on type. For each
//   access service it reports the latest admitted record that introduces the service IRI, which may carry the prefix
//   of a superseded record (round S kept the referent IRIs).
import { ACCESS_RIGHT, DCAT, DCT, FDOF, FDO_RECORD, LIVE_SCOPE, NP, NPA, NPX, RDFS_LABEL, ROOT_PROFILE_RECORD } from "./config";
import type { Sparql } from "./net";

export type Access = "PUBLIC" | "RESTRICTED" | "NON_PUBLIC";

export interface FindInput { accessRights?: Access; type?: string; labelContains?: string; limit?: number }

export interface FoundRecord {
  record: string;
  referent: string;
  labels: string[];
  types: string[];
  materialisations: { file: string; accessRights: string | null; accessService: string | null; accessServiceRecord: string | null }[];
}

const iri = (s: string) => {
  if (!/^https?:\/\/[^\s<>"{}|\\^`]+$/.test(s)) throw new Error(`Not an IRI: ${s}`);
  return `<${s}>`;
};

/** Admission (core §7 and D4-7) as a reusable block over ?rec, its pubinfo ?ri and key ?rpk. */
const admitted = (rec: string, ri: string, rpk: string) => `
  GRAPH ?h_${rec} { ?${rec} np:hasPublicationInfo ?${ri} . }
  GRAPH ?${ri} { ?${rec} npx:hasNanopubType <${FDO_RECORD}> ; dct:conformsTo <${ROOT_PROFILE_RECORD}> . }
  FILTER NOT EXISTS { GRAPH ?${ri} { ?${rec} npx:hasNanopubType npx:ExampleNanopub . } }
  GRAPH npa:graph {
    ?${rec} npa:hasValidSignatureForPublicKey ?${rpk} .
    FILTER NOT EXISTS { ?inv_${rec} npx:invalidates ?${rec} ; npa:hasValidSignatureForPublicKey ?${rpk} . }
  }
  FILTER NOT EXISTS {
    GRAPH ?sup_${rec} { ?newer_${rec} npx:supersedes ?${rec} . }
    GRAPH npa:graph { ?newer_${rec} npa:hasValidSignatureForPublicKey ?${rpk} . }
  }`;

export function buildFindQuery(input: FindInput, scope: readonly string[] = LIVE_SCOPE): string {
  const filters: string[] = [];
  if (input.accessRights) filters.push(`FILTER EXISTS { GRAPH ?a { ?f2 <${FDOF}materializes> ?referent ; <${DCT}accessRights> <${ACCESS_RIGHT}${input.accessRights}> . } }`);
  if (input.type) filters.push(`FILTER EXISTS { GRAPH ?a { ?referent a ${iri(input.type)} . } }`);
  if (input.labelContains) filters.push(`FILTER (CONTAINS(LCASE(STR(?label)), ${JSON.stringify(input.labelContains.toLowerCase())}))`);
  return `PREFIX np: <${NP}>
PREFIX npx: <${NPX}>
PREFIX npa: <${NPA}>
PREFIX dct: <${DCT}>
SELECT DISTINCT ?record ?referent ?label ?type ?file ?access ?service WHERE {
  VALUES ?record { ${scope.map((s) => `<${s}>`).join(" ")} }
  GRAPH ?h { ?record np:hasAssertion ?a . }
  GRAPH ?i { ?record npx:introduces|npx:describes ?referent . }
  ${admitted("record", "i", "pk")}
  GRAPH ?a {
    ?referent <${RDFS_LABEL}> ?label .
    OPTIONAL { ?referent a ?type . }
    OPTIONAL { ?file <${FDOF}materializes> ?referent .
      OPTIONAL { ?file <${DCT}accessRights> ?access . }
      OPTIONAL { ?file <${DCAT}accessService> ?service . } }
  }
  ${filters.join("\n  ")}
}`;
}

/** Second query: the admitted records that introduce or describe the given service IRIs. Kept separate because, inside
 *  an OPTIONAL of the main query, rows without a service left the pattern unbound and made the endpoint scan every
 *  record on the network (HTTP 504 in the first live test, 8 December 2026). */
export function buildServiceQuery(services: readonly string[]): string {
  return `PREFIX np: <${NP}>
PREFIX npx: <${NPX}>
PREFIX npa: <${NPA}>
PREFIX dct: <${DCT}>
SELECT DISTINCT ?service ?serviceRecord WHERE {
  VALUES ?service { ${services.map(iri).join(" ")} }
  GRAPH ?si { ?serviceRecord npx:introduces|npx:describes ?service . }
  ${admitted("serviceRecord", "si", "spk")}
}`;
}

export async function findRecords(input: FindInput, sparql: Sparql, scope?: readonly string[]): Promise<{ query: string; records: FoundRecord[] }> {
  const query = buildFindQuery(input, scope);
  const rows = await sparql(query);
  const byRecord = new Map<string, FoundRecord>();
  for (const b of rows) {
    const record = b.record?.value, referent = b.referent?.value;
    if (!record || !referent) continue;
    const r = byRecord.get(record) ?? { record, referent, labels: [], types: [], materialisations: [] };
    byRecord.set(record, r);
    const label = b.label?.value, type = b.type?.value, file = b.file?.value;
    if (label && !r.labels.includes(label)) r.labels.push(label);
    if (type && !r.types.includes(type)) r.types.push(type);
    if (file) {
      let m = r.materialisations.find((x) => x.file === file);
      if (!m) { m = { file, accessRights: null, accessService: null, accessServiceRecord: null }; r.materialisations.push(m); }
      m.accessRights ??= b.access?.value ?? null;
      m.accessService ??= b.service?.value ?? null;
    }
  }
  const services = [...new Set([...byRecord.values()].flatMap((r) => r.materialisations.map((m) => m.accessService)).filter((v): v is string => !!v))];
  if (services.length) {
    const svcRows = await sparql(buildServiceQuery(services));
    const bySvc = new Map<string, string>();
    for (const b of svcRows) if (b.service?.value && b.serviceRecord?.value) bySvc.set(b.service.value, b.serviceRecord.value);
    for (const r of byRecord.values()) for (const m of r.materialisations) if (m.accessService) m.accessServiceRecord = bySvc.get(m.accessService) ?? null;
  }
  const records = [...byRecord.values()].sort((x, y) => (x.labels[0] ?? "").localeCompare(y.labels[0] ?? ""));
  return { query, records: input.limit ? records.slice(0, input.limit) : records };
}
