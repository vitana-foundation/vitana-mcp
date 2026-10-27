import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import pkg from "../package.json";
import { registerCheckRecord } from "./tools/check-record";

export function createServer(): McpServer {
  const server = new McpServer({ name: "npfdo-mcp", version: pkg.version });
  registerCheckRecord(server);
  return server;
}
