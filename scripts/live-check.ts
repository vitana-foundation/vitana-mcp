// AUTHOR: Erik Schultes (ORCID: 0000-0001-8888-635X)
// SESSION: Making MAC FAIR/Dec 9 webinar preparations (5)
// DATE: 2026-12-08
// URL: https://claude.ai/chat/84c1e521-7107-440a-8ba1-6229af4f0c08
// CREATED_AT: P08/R08 (v0.2.1 at P30/R30: each step reports its time and failure, and the next step still runs)
// DESCRIPTION: First live test of the three tools against the real network (run on a machine with network access):
//   L1 which query endpoint answers; L2 whether the registry records npx:supersedes as an invalidation in npa:graph;
//   L3 A3 (RESTRICTED records); L4 A2/Demo 1(b) (old #33 URI); L5 #14 resolves to itself; L6 A7 (fep_validate on the
//   17 live MAC records as fetched). Read-only: no publication, no key used (A8). Usage: bun scripts/live-check.ts
import { createHash } from "node:crypto";
import { findRecords } from "../src/fep/find";
import { httpSparql, fetchRecordBytes } from "../src/fep/net";
import { resolveRecord } from "../src/fep/resolve";
import { validateRecord } from "../src/fep/validate";
import { LIVE_SCOPE, MAC_RECORDS, NPA, NPX, SPARQL_ENDPOINT } from "../src/fep/config";

const OLD33 = "https://w3id.org/np/RAZsKWQZSPfxgYOn3dZpUE86_PRNPTPsG4Nm0ENZCYxv8";
const say = (k: string, v: unknown) => console.log(`${k}\t${typeof v === "string" ? v : JSON.stringify(v)}`);

const sparql = httpSparql();
say("L1 endpoint", SPARQL_ENDPOINT);
try {
  const n = await sparql(`SELECT (COUNT(*) AS ?n) WHERE { GRAPH <${NPA}graph> { <${OLD33}> ?p ?o } }`);
  say("L1 npa:graph triples on old #33", n[0]?.n?.value ?? "0");
} catch (e) { say("L1 FAILED", (e as Error).message); process.exit(1); }

const inv = await sparql(`SELECT ?x WHERE { GRAPH <${NPA}graph> { ?x <${NPX}invalidates> <${OLD33}> } }`);
say("L2 supersedes recorded as invalidation", inv.length ? `yes (${inv.map((b) => b.x?.value).join(", ")})` : "no (the explicit supersession filter is needed)");

async function step(name: string, fn: () => Promise<void>) {
  const t0 = performance.now();
  try { await fn(); } catch (e) { say(`${name} FAILED`, (e as Error).message); }
  say(`${name} time`, `${Math.round(performance.now() - t0)} ms`);
}

await step("L3", async () => {
  const restricted = await findRecords({ accessRights: "RESTRICTED" }, sparql);
  say("L3 RESTRICTED count", restricted.records.length);
  for (const r of restricted.records) say("L3 record", { record: r.record, label: r.labels[0], m: r.materialisations });
});

await step("L4", async () => {
  const res = await resolveRecord(OLD33, { sparql });
  say("L4 old #33", { record: res.record, superseded: res.superseded, source: res.successorSource, chainChecked: res.chainChecked, sha256: res.sha256, note: res.successorNote });
});

await step("L5", async () => {
  const r14 = await resolveRecord("RAIM_wkbf71re7T6KNmwIDrIiqcHdLN2PUDJHhl81aLIM", { sparql });
  say("L5 #14", { superseded: r14.superseded, sha256: r14.sha256 });
});

await step("L6", async () => {
  let ok = 0;
  for (const uri of LIVE_SCOPE.filter((u) => MAC_RECORDS.has(u))) {
    const got = await fetchRecordBytes(uri);
    const v = await validateRecord(new TextDecoder().decode(got.bytes));
    if (v.verdict === "conformant" && v.findings.length === 0) ok++;
    else say("L6 finding", { uri, verdict: v.verdict, findings: v.findings });
    say("L6 fetched", `${uri} ${createHash("sha256").update(got.bytes).digest("hex")}`);
  }
  say("L6 live MAC records conformant with 0 findings", `${ok} of 17`);
});
