// AUTHOR: Erik Schultes (ORCID: 0000-0001-8888-635X)
// SESSION: Making MAC FAIR/Dec 9 webinar preparations (5)
// DATE: 2026-12-08
// URL: https://claude.ai/chat/84c1e521-7107-440a-8ba1-6229af4f0c08
// CREATED_AT: P08/R08
// DESCRIPTION: Offline tests of fep_find_records and fep_resolve. The 66 signed records are loaded into an in-memory
//   SPARQL store (oxigraph) with a simulated npa:graph (each record's valid signature for its public key), standing
//   in for Nanopub Query; a fake fetch serves the signed files by Trusty URI. These tests check the query logic and
//   the resolve procedure; they do not show what the live services do (that is the first live test, on the Mac).
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { findRecords } from "../src/fep/find";
import { resolveRecord } from "../src/fep/resolve";
import type { Sparql } from "../src/fep/net";
import { LIVE_SCOPE } from "../src/fep/config";
import { files, store, fakeFetch } from "./fep-helpers";

const NPB = "https://w3id.org/np/";
const RESTRICTED_LIVE = [ // successors of #32, #33, #34 (roundS-signed.tsv)
  NPB + "RAu8Jda2fRN8_E2MrPD3yTQShWTUJkGwXRw8udxA87o3c",
  NPB + "RAs_KbIQfBK99yifwrN0C9lybPTMNcuLIz853IyPHD1Iw",
  NPB + "RAMtO4fGf0gadX9Ry2cYM7uZ2mpab25a7aqQokDv2Nnxg",
];
const SERVICE = NPB + "RAEz9UbqLY89iJyQRgfkeqfNzGcL8yqJO7bYElyJ0A5j0/repository";
const SERVICE_RECORD = NPB + "RAR9l9tTakb55b4bZZKIRh54uRBjA2y-VdoalPOXOUseY";

for (const variant of [false, true]) {
  describe(`fep_find_records (supersession as invalidation: ${variant})`, () => {
    const sparql = store({ supersedesAsInvalidation: variant });

    test("A3: RESTRICTED gives exactly the successors of #32, #33, #34, each with service #36's referent and its live record", async () => {
      const { records } = await findRecords({ accessRights: "RESTRICTED" }, sparql);
      expect(records.map((r) => r.record).sort()).toEqual([...RESTRICTED_LIVE].sort());
      for (const r of records) {
        expect(r.materialisations.length).toBeGreaterThan(0);
        for (const m of r.materialisations) {
          expect(m.accessRights).toBe("http://publications.europa.eu/resource/authority/access-right/RESTRICTED");
          expect(m.accessService).toBe(SERVICE);
          expect(m.accessServiceRecord).toBe(SERVICE_RECORD);
        }
      }
    });

    test("A4 and D4-7: with every record in scope, only live records that link #14 are admitted", async () => {
      const all = files.map((f) => f.np);
      const { records } = await findRecords({}, sparql, all);
      const got = new Set(records.map((r) => r.record));
      for (const r of got) expect(LIVE_SCOPE).toContain(r);
      expect(got.has(NPB + "RAYTT7oW0dbPdx3PqIA1m9XBLRGYVqmAhzLY7vLTMG1GI")).toBe(false); // #1: no link to #14
      expect(got.has(NPB + "RAZsKWQZSPfxgYOn3dZpUE86_PRNPTPsG4Nm0ENZCYxv8")).toBe(false); // original #33
      expect(got.has(NPB + "RA3QZ-UDvKHmdr0hx7g18l6qo_3hFO5ix091C4EUSZgTI")).toBe(false); // #4 successor: an example
      expect(got.size).toBe(32);
    });

    test("type filter: the FAIR Math kernel check is found by its type IRI", async () => {
      const { records } = await findRecords({ type: "https://w3id.org/fairmath/terms/KernelCheck" }, sparql);
      expect(records.map((r) => r.record)).toEqual([NPB + "RAHkQnFJSe_F934KDFLX_xW9h-6v0EIOtyBUUytCYE7Mw"]);
    });
  });
}

describe("fep_resolve", () => {
  const sparql = store({ supersedesAsInvalidation: true });

  test("A2 and Demo 1(b): the old #33 URI is followed to its successor; bytes unaltered", async () => {
    const r = await resolveRecord(NPB + "RAZsKWQZSPfxgYOn3dZpUE86_PRNPTPsG4Nm0ENZCYxv8", { fetch: fakeFetch, sparql });
    expect(r.superseded).toBe(true);
    expect(r.record).toBe(NPB + "RAs_KbIQfBK99yifwrN0C9lybPTMNcuLIz853IyPHD1Iw");
    expect(r.successorSource).toBe("query");
    expect(r.chainChecked).toBe(true);
    const file = files.find((f) => f.np === r.record)!;
    expect(r.trig).toBe(file.text);
    expect(r.sha256).toBe("0a97b2f5e26003b7d6fa0a1363429de4e14748480d4def76ff9d852211323f6c"); // roundS-signed.tsv, row 33
    expect(r.referents[0]!.link).toBe("describes"); // as in the signed file
  });

  test("a live record resolves to itself", async () => {
    const r = await resolveRecord("RAIM_wkbf71re7T6KNmwIDrIiqcHdLN2PUDJHhl81aLIM", { fetch: fakeFetch, sparql });
    expect(r.superseded).toBe(false);
    expect(r.sha256).toBe("461ee7aaef2c52aea1bc03321bc064074a87f7f41dc0b4a734e144de0ea52739");
  });

  test("without the query service, the configured round S list is used and said so", async () => {
    const failing: Sparql = async () => { throw new Error("offline"); };
    const r = await resolveRecord(NPB + "RAZsKWQZSPfxgYOn3dZpUE86_PRNPTPsG4Nm0ENZCYxv8", { fetch: fakeFetch, sparql: failing });
    expect(r.successorSource).toBe("configured");
    expect(r.successorNote).toContain("Query service unavailable");
  });

  test("hosts outside the allowlist are refused", async () => {
    const evil = async () => new Response(null, { status: 302, headers: { location: "https://example.org/x" } });
    await expect(resolveRecord("RAIM_wkbf71re7T6KNmwIDrIiqcHdLN2PUDJHhl81aLIM", { fetch: evil, sparql })).rejects.toThrow("allowlist");
  });

  test("malformed identifiers are refused before any network call", async () => {
    await expect(resolveRecord("https://example.org/RAxyz", { fetch: fakeFetch, sparql })).rejects.toThrow("Trusty URI");
  });

  test("the sha256 in the result is the hash of the returned bytes", async () => {
    const r = await resolveRecord(NPB + "RAgyh_gyrpGotSBPBPp6lQl8S4pWIhA6f87Og6e-DQoKU", { fetch: fakeFetch, sparql });
    expect(createHash("sha256").update(r.trig).digest("hex")).toBe(r.sha256);
  });
});

describe("FEP_EXTRA_SCOPE", () => {
  test("well-formed Trusty URIs are appended to the scope, malformed ones dropped", async () => {
    const proc = Bun.spawnSync(["bun", "-e",
      `const c = await import("${import.meta.dir}/../src/fep/config.ts"); console.log(c.LIVE_SCOPE.length, c.LIVE_SCOPE.at(-1));`],
      { env: { ...process.env, FEP_EXTRA_SCOPE: "RAIM_wkbf71re7T6KNmwIDrIiqcHdLN2PUDJHhl81aLIM, not-a-uri" } });
    expect(proc.stdout.toString().trim()).toBe("35 https://w3id.org/np/RAIM_wkbf71re7T6KNmwIDrIiqcHdLN2PUDJHhl81aLIM");
  });
});
