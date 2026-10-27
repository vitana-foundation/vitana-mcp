import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { handle } from "../src/http";
import { createServer } from "../src/server";
import { outputSchema } from "../src/tools/check-record";

const golden = readFileSync(`${import.meta.dir}/fixtures/golden/08-conference-record.trig`, "utf8");
const broken = golden.replace("npx:hasNanopubType npfdo:FDORecord ;", "");
const output = z.object(outputSchema);

async function exercise(client: Client) {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name)).toEqual(["check_npfdo_record"]);
  expect(tools[0]!.annotations?.readOnlyHint).toBe(true);
  expect(tools[0]!.outputSchema).toBeDefined();

  const ok = await client.callTool({ name: "check_npfdo_record", arguments: { trig: golden, declaredOrcid: "0000-0001-8888-635X" } });
  expect(output.parse(ok.structuredContent).conforms).toBe(true);

  const bad = await client.callTool({ name: "check_npfdo_record", arguments: { trig: broken } });
  const parsed = output.parse(bad.structuredContent);
  expect(parsed.conforms).toBe(false);
  expect(parsed.findings.map((f) => f.rule)).toContain("PUBINFO_TYPE");

  const invalid = await client.callTool({ name: "check_npfdo_record", arguments: { trig: golden, declaredOrcid: "nope" } });
  expect(invalid.isError).toBe(true);
}

describe("MCP protocol", () => {
  test("in-memory transport", async () => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createServer().connect(serverSide);
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(clientSide);
    await exercise(client);
    await client.close();
  });

  describe("streamable HTTP", () => {
    const TOKEN = "test-token";
    let server: ReturnType<typeof Bun.serve>;
    let base: string;

    beforeAll(() => {
      server = Bun.serve({ port: 0, fetch: (req) => handle(req, TOKEN) });
      base = `http://localhost:${server.port}`;
    });
    afterAll(() => server.stop(true));

    test("health check needs no token", async () => {
      expect((await fetch(`${base}/health`)).status).toBe(200);
    });

    test("rejects requests without the bearer token", async () => {
      const res = await fetch(`${base}/mcp`, { method: "POST", body: "{}" });
      expect(res.status).toBe(401);
    });

    test("full client round-trip with the bearer token", async () => {
      const client = new Client({ name: "test", version: "0.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
          requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
        }),
      );
      await exercise(client);
      await client.close();
    });
  });
});
