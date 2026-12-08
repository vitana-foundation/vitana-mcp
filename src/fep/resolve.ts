// AUTHOR: Erik Schultes (ORCID: 0000-0001-8888-635X)
// SESSION: Making MAC FAIR/Dec 9 webinar preparations (5)
// DATE: 2026-12-08
// URL: https://claude.ai/chat/84c1e521-7107-440a-8ba1-6229af4f0c08
// CREATED_AT: P08/R08
// DESCRIPTION: fep_resolve core. Trusty URI in; network fetch only from the allowlist; if the record is superseded,
//   follow to the latest version (decision D4-6) and report "superseded by"; return the latest record's bytes
//   unaltered, with their SHA-256, the referent and its type IRIs. The server does not recompute the Trusty URI:
//   the client does (agent pack §3.3).
import { createHash } from "node:crypto";
import { NP, NPA, NPX, RDF_TYPE, TRUSTY_CODE_RE, FDO_RECORD } from "./config";
import { fetchRecordBytes, type Fetch, type Sparql } from "./net";
import { parseRecord, RecordError } from "./validate";
import { ROUND_S_SUCCESSOR } from "./round-s";

const BASE = "https://w3id.org/np/";

export function normaliseTrustyUri(input: string): string {
  const s = input.trim();
  const code = s.startsWith(BASE) ? s.slice(BASE.length) : s;
  if (!TRUSTY_CODE_RE.test(code)) throw new RecordError(`Not a nanopublication Trusty URI: ${input}`);
  return BASE + code;
}

export interface ResolveResult {
  requested: string;
  record: string;
  superseded: boolean;
  /** The chain from the requested record to the latest version, oldest first. */
  chain: string[];
  successorSource: "query" | "configured" | "none" | "unknown";
  successorNote: string | null;
  /** True when every successor names its predecessor in npx:supersedes, as read from the returned bytes. */
  chainChecked: boolean;
  isFdoRecord: boolean;
  isExample: boolean;
  referents: { iri: string; link: "introduces" | "describes"; types: string[] }[];
  sha256: string;
  byteLength: number;
  contentType: string;
  trig: string;
}

const successorQuery = (old: string) => `PREFIX np: <${NP}>
PREFIX npx: <${NPX}>
PREFIX npa: <${NPA}>
SELECT DISTINCT ?newer WHERE {
  GRAPH ?h { ?newer np:hasPublicationInfo ?i . }
  GRAPH ?i { ?newer npx:supersedes <${old}> . }
  GRAPH npa:graph {
    <${old}> npa:hasValidSignatureForPublicKey ?pk .
    ?newer npa:hasValidSignatureForPublicKey ?pk .
    FILTER NOT EXISTS { ?inv npx:invalidates ?newer ; npa:hasValidSignatureForPublicKey ?pk . }
  }
}`;

async function findSuccessor(old: string, sparql: Sparql | null): Promise<{ next: string | null; source: ResolveResult["successorSource"]; note: string | null }> {
  if (sparql) {
    try {
      const rows = await sparql(successorQuery(old));
      const nexts = [...new Set(rows.map((b) => b.newer?.value).filter((v): v is string => !!v))];
      if (nexts.length > 1) return { next: null, source: "query", note: `More than one record supersedes ${old}: ${nexts.join(", ")}. Not followed.` };
      return { next: nexts[0] ?? null, source: nexts.length ? "query" : "none", note: null };
    } catch (e) {
      const configured = ROUND_S_SUCCESSOR[old] ?? null;
      return {
        next: configured,
        source: configured ? "configured" : "unknown",
        note: `Query service unavailable (${(e as Error).message}); ${configured ? "successor taken from the configured round S list of 7 December 2026" : "supersession could not be checked"}.`,
      };
    }
  }
  const configured = ROUND_S_SUCCESSOR[old] ?? null;
  return { next: configured, source: configured ? "configured" : "unknown", note: "No query service configured." };
}

export async function resolveRecord(input: string, opts: { fetch?: Fetch; sparql?: Sparql | null } = {}): Promise<ResolveResult> {
  const requested = normaliseTrustyUri(input);
  const chain = [requested];
  let source: ResolveResult["successorSource"] = "none";
  let note: string | null = null;
  for (let hop = 0; hop < 10; hop++) {
    const s = await findSuccessor(chain.at(-1)!, opts.sparql ?? null);
    if (s.note) note = s.note;
    if (!s.next) { if (hop === 0) source = s.source; break; }
    source = s.source;
    if (chain.includes(s.next)) { note = `Supersession cycle at ${s.next}; stopped.`; break; }
    chain.push(s.next);
  }
  const latest = chain.at(-1)!;
  const got = await fetchRecordBytes(latest, opts.fetch);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(got.bytes);
  const r = parseRecord(text);
  if (r.nanopub !== latest) throw new RecordError(`The network returned ${r.nanopub} for ${latest}.`);

  const pub = r.quads.filter((q) => q.graph.value === r.graphs.pubinfo && q.subject.value === r.nanopub);
  const asr = r.quads.filter((q) => q.graph.value === r.graphs.assertion);
  // Only the last hop can be read from the returned bytes; earlier hops rest on the query or the configured list.
  const chainChecked = chain.length === 1 || pub.some((q) => q.predicate.value === `${NPX}supersedes` && q.object.value === chain.at(-2));
  const referents = pub
    .filter((q) => q.predicate.value === `${NPX}introduces` || q.predicate.value === `${NPX}describes`)
    .map((q) => ({
      iri: q.object.value,
      link: (q.predicate.value.endsWith("introduces") ? "introduces" : "describes") as "introduces" | "describes",
      types: asr.filter((a) => a.subject.value === q.object.value && a.predicate.value === RDF_TYPE).map((a) => a.object.value),
    }));
  const types = pub.filter((q) => q.predicate.value === `${NPX}hasNanopubType`).map((q) => q.object.value);
  return {
    requested,
    record: latest,
    superseded: chain.length > 1,
    chain,
    successorSource: source,
    successorNote: note,
    chainChecked,
    isFdoRecord: types.includes(FDO_RECORD),
    isExample: types.includes(`${NPX}ExampleNanopub`),
    referents,
    sha256: createHash("sha256").update(got.bytes).digest("hex"),
    byteLength: got.bytes.byteLength,
    contentType: got.contentType,
    trig: text,
  };
}
