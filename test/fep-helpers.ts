// AUTHOR: Erik Schultes (ORCID: 0000-0001-8888-635X)
// SESSION: Making MAC FAIR/Dec 9 webinar preparations (5)
// DATE: 2026-12-08
// URL: https://claude.ai/chat/84c1e521-7107-440a-8ba1-6229af4f0c08
// CREATED_AT: P08/R08
// DESCRIPTION: Offline stand-ins for the network: the 66 signed records in an in-memory SPARQL store with a simulated
//   npa:graph (in place of Nanopub Query), and a fetch that serves the signed files by Trusty URI.
import { readdirSync, readFileSync } from "node:fs";
import * as ox from "oxigraph";
import { Parser } from "n3";
import type { Binding, Sparql } from "../src/fep/net";
import { NPA, NPX } from "../src/fep/config";

export const base = `${import.meta.dir}/fixtures/fep`;
export const files: { path: string; text: string; np: string; key: string }[] = [];
for (const set of ["live", "superseded"]) {
  for (const f of readdirSync(`${base}/${set}`).filter((x) => x.endsWith(".trig"))) {
    const text = readFileSync(`${base}/${set}/${f}`, "utf8");
    const quads = new Parser({ format: "application/trig" }).parse(text);
    const np = quads.find((q) => q.predicate.value.endsWith("nschema#hasAssertion"))!.subject.value;
    const key = quads.find((q) => q.predicate.value === `${NPX}hasPublicKey`)!.object.value;
    files.push({ path: `${base}/${set}/${f}`, text, np, key });
  }
}

export function store(opts: { supersedesAsInvalidation: boolean }): Sparql {
  const s = new ox.Store();
  for (const f of files) {
    s.load(f.text, { format: "application/trig" });
    s.load(`<${f.np}> <${NPA}hasValidSignatureForPublicKey> ${JSON.stringify(f.key)} <${NPA}graph> .`, { format: "application/n-quads" });
  }
  if (opts.supersedesAsInvalidation) {
    // The registry may record a supersession as an invalidation in npa:graph; simulate that variant too.
    const rows = s.query(`SELECT ?n ?o WHERE { GRAPH ?g { ?n <${NPX}supersedes> ?o } }`) as Map<string, ox.Term>[];
    for (const r of rows) s.load(`<${r.get("n")!.value}> <${NPX}invalidates> <${r.get("o")!.value}> <${NPA}graph> .`, { format: "application/n-quads" });
  }
  return async (q) => (s.query(q) as Map<string, ox.Term>[]).map((m) => {
    const b: Binding = {};
    for (const [k, v] of m) b[k] = { type: v.termType === "NamedNode" ? "uri" : "literal", value: v.value };
    return b;
  });
}

export const fakeFetch = async (url: string) => {
  const f = files.find((x) => x.np === url);
  return f ? new Response(f.text, { status: 200, headers: { "content-type": "application/trig" } }) : new Response("no", { status: 404 });
};

