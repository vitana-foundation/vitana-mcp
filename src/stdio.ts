// Local entrypoint: the MCP client starts this as a subprocess.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server";

await createServer().connect(new StdioServerTransport());
