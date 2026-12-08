// AUTHOR: Erik Schultes (ORCID: 0000-0001-8888-635X)
// SESSION: Making MAC FAIR/Dec 9 webinar preparations (5)
// DATE: 2026-12-08
// URL: https://claude.ai/chat/84c1e521-7107-440a-8ba1-6229af4f0c08
// CREATED_AT: P08/R08
// DESCRIPTION: Regression: fep_validate must give the reference validator's verdict and findings on the 34 live
//   records, the 32 superseded originals and the 11 agent-pack fixtures (reference JSON produced with
//   npfdo_validate.py, pyshacl 0.40.2, rdflib 7.6.0, on 8 December 2026).
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { validateRecord, type ProfileId } from "../src/fep/validate";

const base = `${import.meta.dir}/fixtures/fep`;
const key = (f: { graph: string; severity: string; focus: string; path: string | null; shape: string | null }) =>
  [f.graph, f.severity, f.focus, f.path ?? "", f.shape && f.shape.startsWith("http") ? f.shape : "(blank)"].join(" | ");

for (const set of ["live", "superseded", "agentpack"]) {
  describe(`reference agreement: ${set}`, () => {
    for (const file of readdirSync(`${base}/${set}`).filter((f) => f.endsWith(".trig"))) {
      test(file, async () => {
        const ref = JSON.parse(readFileSync(`${base}/reference/${set}/${file.replace(/\.trig$/, ".json")}`, "utf8"));
        const requested: ProfileId[] = file.startsWith("mac-fixture-") ? ["mac-access"] : [];
        const out = await validateRecord(readFileSync(`${base}/${set}/${file}`, "utf8"), requested);
        expect(out.verdict).toBe(ref.verdict);
        const refFindings = ref.findings.map((f: any) => ({ ...f, path: f.path === "None" ? null : f.path }));
        expect(out.findings.map(key).sort()).toEqual(refFindings.map(key).sort());
      });
    }
  });
}

describe("profile selection and report fields", () => {
  test("the MAC access profile is applied to all 34 MAC records, live and superseded, and to no other record", async () => {
    let mac = 0;
    for (const set of ["live", "superseded"]) {
      for (const file of readdirSync(`${base}/${set}`).filter((f) => f.endsWith(".trig"))) {
        const out = await validateRecord(readFileSync(`${base}/${set}/${file}`, "utf8"));
        const applied = out.profilesApplied.map((p) => p.id);
        const expectMac = /^(19|2\d|3[0-6])-/.test(file);
        expect(applied.includes("mac-access")).toBe(expectMac);
        if (expectMac) mac++;
      }
    }
    expect(mac).toBe(34);
  });

  test("messages equal the reference where the shape states one", async () => {
    const out = await validateRecord(readFileSync(`${base}/agentpack/mac-fixture-F0.trig`, "utf8"), ["mac-access"]);
    const ref = JSON.parse(readFileSync(`${base}/reference/agentpack/mac-fixture-F0.json`, "utf8"));
    expect(out.findings.map((f) => f.message)).toEqual(ref.findings.map((f: any) => f.message));
    expect(out.findings[0]!.shape).toBe("https://w3id.org/lmac/shapes/access#MAC-1-access-status"); // A5
  });

  test("the report names #14 and whether the record links it", async () => {
    const live = await validateRecord(readFileSync(`${base}/live/33-hypermarker-methods1-S_v0_1-signed.trig`, "utf8"));
    expect(live.rootProfile).toEqual({ record: "https://w3id.org/np/RAIM_wkbf71re7T6KNmwIDrIiqcHdLN2PUDJHhl81aLIM", linkedByRecord: true });
    const old = await validateRecord(readFileSync(`${base}/superseded/33-hypermarker-methods1-signed.trig`, "utf8"));
    expect(old.rootProfile.linkedByRecord).toBe(false);
    expect(old.isFdoRecord).toBe(true);
  });

  test("September checks appear only as tool-profile findings and never change the verdict", async () => {
    const out = await validateRecord(readFileSync(`${base}/live/R4-kernel-check-CR-4_v0_1-S_v0_1-signed.trig`, "utf8"));
    expect(out.verdict).toBe("conformant");
    expect(out.toolProfile.length).toBeGreaterThan(0);
  });
});
