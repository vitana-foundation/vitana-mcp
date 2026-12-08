import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import pkg from "../package.json";
import { registerFepTools, type FepDeps } from "./tools/fep";

// The three MCP FAIR Endpoint tools. check_npfdo_record (src/tools/check-record.ts) is no longer listed: its
// September rules reject the live corpus, so they now run only inside fep_validate as tool-profile findings
// (information, never errors; MCP-FEP outline R7).
export function createServer(deps: FepDeps = {}): McpServer {
  const server = new McpServer({ name: "npfdo-mcp", version: pkg.version });
  registerFepTools(server, deps);
  return server;
}
