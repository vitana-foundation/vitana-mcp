// Hosted entrypoint: stateless Streamable HTTP on /mcp, for Dokploy or any reverse proxy.
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "./server";

const sha256 = (s: string) => createHash("sha256").update(s).digest();

export function authorised(req: Request, token: string | undefined): boolean {
  if (!token) return true;
  const header = req.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  return timingSafeEqual(sha256(given), sha256(token));
}

export async function handle(req: Request, token = process.env.MCP_TOKEN): Promise<Response> {
  const { pathname } = new URL(req.url);
  if (pathname === "/health") return Response.json({ ok: true });
  if (pathname !== "/mcp") return new Response("Not found", { status: 404 });
  if (!authorised(req, token)) {
    return new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }

  // Stateless: a fresh server and transport per request, no session IDs.
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const server = createServer();
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    await server.close();
  }
}

if (import.meta.main) {
  const server = Bun.serve({ port: Number(process.env.PORT ?? 3000), fetch: (req) => handle(req) });
  console.log(`npfdo-mcp listening on :${server.port}/mcp${process.env.MCP_TOKEN ? " (bearer token required)" : ""}`);
}
