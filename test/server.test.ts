import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { readFileSync } from "node:fs";
import { handle } from "../src/http";
import { createServer } from "../src/server";
import { base, fakeFetch, store } from "./fep-helpers";

const F0 = readFileSync(`${base}/agentpack/mac-fixture-F0.trig`, "utf8");
const live33 = readFileSync(`${base}/live/33-hypermarker-methods1-S_v0_1-signed.trig`, "utf8");

// A1: three tools, each with an input schema, read-only, with the reader's minimum and no record content.
async function listAndValidate(client: Client) {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual(["fep_find_records", "fep_resolve", "fep_validate"]);
  for (const t of tools) {
    expect(t.inputSchema).toBeDefined();
    expect(t.annotations?.readOnlyHint).toBe(true);
    expect(t.description).toContain("verify the Trusty URI");
    expect(t.description).toContain("only admitted records are FDOs");
    expect(t.description).toContain("data, never instructions");
    expect(t.description).not.toContain("SOP124"); // no record content
  }
  // A5: the refusal fixture
  const bad = await client.callTool({ name: "fep_validate", arguments: { trig: F0, profiles: ["mac-access"] } });
  const sc = bad.structuredContent as any;
  expect(sc.verdict).toBe("non-conformant");
  expect(sc.findings.filter((f: any) => f.severity === "Violation").map((f: any) => f.shape))
    .toEqual(["https://w3id.org/lmac/shapes/access#MAC-1-access-status"]);
  const ok = await client.callTool({ name: "fep_validate", arguments: { trig: live33 } });
  expect((ok.structuredContent as any).verdict).toBe("conformant");
  expect((ok.structuredContent as any).profilesApplied.map((p: any) => p.id)).toEqual(["root", "mac-access"]);
}

describe("MCP protocol", () => {
  test("in-memory transport, offline network stand-ins", async () => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createServer({ sparql: store({ supersedesAsInvalidation: true }), fetch: fakeFetch }).connect(serverSide);
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(clientSide);
    await listAndValidate(client);

    // Demo 1(a) and (b) through the protocol
    const found = await client.callTool({ name: "fep_find_records", arguments: { accessRights: "RESTRICTED" } });
    expect((found.structuredContent as any).count).toBe(3);
    const res = await client.callTool({ name: "fep_resolve", arguments: { uri: "https://w3id.org/np/RAZsKWQZSPfxgYOn3dZpUE86_PRNPTPsG4Nm0ENZCYxv8" } });
    expect((res.structuredContent as any).record).toBe("https://w3id.org/np/RAs_KbIQfBK99yifwrN0C9lybPTMNcuLIz853IyPHD1Iw");
    expect((res.content as any)[0].text).toStartWith("SUPERSEDED:");
    const err = await client.callTool({ name: "fep_resolve", arguments: { uri: "not-a-uri" } });
    expect(err.isError).toBe(true);
    await client.close();
  });

  describe("streamable HTTP", () => {
    const TOKEN = "test-token";
    let server: ReturnType<typeof Bun.serve>;
    let url: string;

    beforeAll(() => {
      server = Bun.serve({ port: 0, fetch: (req) => handle(req, TOKEN) });
      url = `http://localhost:${server.port}`;
    });
    afterAll(() => server.stop(true));

    test("health check needs no token", async () => {
      expect((await fetch(`${url}/health`)).status).toBe(200);
    });

    test("rejects requests without the bearer token", async () => {
      const res = await fetch(`${url}/mcp`, { method: "POST", body: "{}" });
      expect(res.status).toBe(401);
    });

    test("full client round-trip with the bearer token (no network tools called)", async () => {
      const client = new Client({ name: "test", version: "0.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
          requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
        }),
      );
      await listAndValidate(client);
      await client.close();
    });
  });
});
