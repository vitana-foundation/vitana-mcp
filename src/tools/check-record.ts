import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { checkRecord } from "../npfdo/rules";

const orcid = z
  .string()
  .trim()
  .regex(/^(https:\/\/orcid\.org\/)?\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/, "Expected an ORCID iD, e.g. 0000-0001-8888-635X")
  .transform((v) => (v.startsWith("https://") ? v : `https://orcid.org/${v}`));

export const inputSchema = {
  trig: z.string().min(1).max(1_000_000).describe("The np-FDO record as TriG, unsigned or signed."),
  declaredOrcid: orcid
    .optional()
    .describe("The ORCID the user declared. When given, dct:creator (and npx:signedBy on a signed file) must equal it."),
};

const finding = z.object({
  rule: z.string(),
  severity: z.enum(["error", "warning", "extension"]),
  message: z.string(),
  graph: z.enum(["head", "assertion", "provenance", "pubinfo"]).optional(),
  subject: z.string().optional(),
});

export const outputSchema = {
  conforms: z.boolean().describe("True when there are no findings of severity error."),
  signed: z.boolean(),
  referent: z.string().nullable(),
  identity: z.enum(["introduces", "describes"]).nullable(),
  findings: z.array(finding),
};

export function registerCheckRecord(server: McpServer) {
  server.registerTool(
    "check_npfdo_record",
    {
      title: "Check np-FDO record",
      description:
        "Checks a nanopublication (TriG) against the np-FDO core v0.1 layer of the npfdo-mint skill: four-graph structure, " +
        "this:/sub: prefixes, pinned dct:conformsTo and template links, creator/ORCID, record licence, referent type and label, " +
        "materialisations (licence, datatypes, SHA-256 checksum node), and FAIA statements. Read-only: it does not sign, " +
        "publish, fetch URLs, verify signatures or run the template conformance checker. Findings of severity 'extension' " +
        "are permitted extensions, not faults.",
      inputSchema,
      outputSchema,
      annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
    },
    async ({ trig, declaredOrcid }) => {
      const result = checkRecord(trig, { declaredOrcid });
      return {
        structuredContent: { ...result },
        content: [{ type: "text", text: summarise(result) }],
      };
    },
  );
}

function summarise(r: ReturnType<typeof checkRecord>): string {
  const head = `${r.conforms ? "CONFORMS" : "DOES NOT CONFORM"} (${r.signed ? "signed" : "unsigned"}${r.referent ? `, ${r.identity} <${r.referent}>` : ""})`;
  const lines = r.findings.map((f) => `- [${f.severity}] ${f.rule}: ${f.message}`);
  return [head, ...lines].join("\n");
}
