// Smoke test: spawn the server over stdio, list tools, call each tool once.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(__dirname, "..", "src", "index.js")],
});
const client = new Client({ name: "smoke", version: "0.0.0" });
await client.connect(transport);

const { tools } = await client.listTools();
if (tools.length !== 4) throw new Error(`expected 4 tools, got ${tools.length}`);

const calls = [
  ["search_templates", { query: "invoice" }],
  ["list_template_categories", {}],
  ["top_template_demand", { category: "bookkeeping-accounting", limit: 5 }],
  ["find_free_template", { topic: "budget" }],
];
for (const [name, args] of calls) {
  const res = await client.callTool({ name, arguments: args });
  const payload = JSON.parse(res.content[0].text);
  if (!payload.source || !payload.reference_url) throw new Error(`${name}: missing source/reference_url`);
  console.log(`${name}: OK (${(payload.results ?? payload.categories ?? []).length} rows)`);
}
await client.close();
console.log("SMOKE OK");
