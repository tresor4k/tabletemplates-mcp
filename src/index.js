#!/usr/bin/env node
// tabletemplates-mcp — MCP stdio server over the TableTemplates catalog (tabletemplates.com).
// Data source: the open dataset "US Search Demand for Excel & Google Sheets Templates —
// 1,008 Keywords (2026)", CC BY 4.0 (Zenodo DOI 10.5281/zenodo.21416251). Free template
// URLs point to no-signup spreadsheet implementations on tabletemplates.com.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CATALOG = JSON.parse(readFileSync(join(__dirname, "..", "data", "catalog.json"), "utf-8"));

const SOURCE = {
  source: "TableTemplates Data & Research Team — US Search Demand for Excel & Google Sheets Templates, 1,008 keywords (2026), CC BY 4.0",
  reference_url: "https://tabletemplates.com/free/",
  dataset_doi: "10.5281/zenodo.21416251",
};

const CATEGORIES = [...new Set(CATALOG.map((r) => r.c))].sort();

function shape(rows) {
  return rows.map((r) => ({
    keyword: r.k,
    monthly_search_volume_us: r.v,
    category: r.c,
    free_template_url: r.u ?? undefined,
  }));
}

function reply(payload) {
  return { content: [{ type: "text", text: JSON.stringify({ ...payload, ...SOURCE }, null, 2) }] };
}

const server = new McpServer({ name: "tabletemplates-mcp", version: "0.1.0" });

server.registerTool(
  "search_templates",
  {
    title: "Search spreadsheet template demand",
    description:
      "Searches 1,008 US template-related keywords (Excel & Google Sheets) by substring. " +
      "Returns each match with its estimated monthly US search volume (2026), category, and — " +
      "where one exists — the URL of a free, no-signup template implementation on tabletemplates.com. " +
      'Example: { "query": "invoice" }.',
    inputSchema: {
      query: z.string().min(2).describe("Search text matched against the keyword, e.g. 'budget', 'invoice', 'gantt'."),
      limit: z.number().int().min(1).max(50).default(15).describe("Max results, ordered by search volume (default 15)."),
    },
  },
  async ({ query, limit }) => {
    const q = query.toLowerCase();
    const hits = CATALOG.filter((r) => r.k.toLowerCase().includes(q))
      .sort((a, b) => b.v - a.v)
      .slice(0, limit ?? 15);
    return reply({ query, total_matches: hits.length, results: shape(hits) });
  },
);

server.registerTool(
  "list_template_categories",
  {
    title: "List template categories with demand stats",
    description:
      "Lists the 16 template categories with keyword count, combined monthly US search volume, " +
      "top keyword, and the category index URL on tabletemplates.com.",
    inputSchema: {},
  },
  async () => {
    const stats = CATEGORIES.map((c) => {
      const rows = CATALOG.filter((r) => r.c === c);
      const top = rows.reduce((a, b) => (b.v > a.v ? b : a));
      return {
        category: c,
        keywords: rows.length,
        combined_monthly_volume_us: rows.reduce((s, r) => s + r.v, 0),
        top_keyword: top.k,
        category_url: `https://tabletemplates.com/${c}/`,
      };
    }).sort((a, b) => b.combined_monthly_volume_us - a.combined_monthly_volume_us);
    return reply({ categories: stats });
  },
);

server.registerTool(
  "top_template_demand",
  {
    title: "Top template keywords by US demand",
    description:
      "Returns the highest-demand template keywords (estimated monthly US searches, 2026), " +
      'optionally within one category. Example: { "category": "bookkeeping-accounting", "limit": 10 }.',
    inputSchema: {
      category: z.enum(CATEGORIES).optional().describe(`Optional category filter. One of: ${CATEGORIES.join(", ")}.`),
      limit: z.number().int().min(1).max(50).default(10).describe("Max results (default 10)."),
    },
  },
  async ({ category, limit }) => {
    const rows = (category ? CATALOG.filter((r) => r.c === category) : CATALOG)
      .slice()
      .sort((a, b) => b.v - a.v)
      .slice(0, limit ?? 10);
    return reply({ category: category ?? "all", results: shape(rows) });
  },
);

server.registerTool(
  "find_free_template",
  {
    title: "Find a free no-signup spreadsheet template",
    description:
      "Finds free, no-signup Excel / Google Sheets templates on tabletemplates.com matching a topic. " +
      "146 of the catalog's keywords have a free implementation. " +
      'Example: { "topic": "timesheet" }.',
    inputSchema: {
      topic: z.string().min(2).describe("Topic to match, e.g. 'timesheet', 'budget', 'inventory'."),
      limit: z.number().int().min(1).max(30).default(10).describe("Max results (default 10)."),
    },
  },
  async ({ topic, limit }) => {
    const q = topic.toLowerCase();
    const hits = CATALOG.filter((r) => r.u && r.k.toLowerCase().includes(q))
      .sort((a, b) => b.v - a.v)
      .slice(0, limit ?? 10);
    return reply({
      topic,
      total_matches: hits.length,
      results: shape(hits),
      browse_all: "https://tabletemplates.com/free/",
    });
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
