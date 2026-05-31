#!/usr/bin/env node
import dotenv from "dotenv";
dotenv.config({ quiet: true });
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createRequire } from "module";
import { pathToFileURL } from "url";
import { ZoteroApiInterface } from "./types/zotero-types.js";
import { registerAllTools } from "./tools/index.js";
import { logger } from "./utils/logger.js";
import { parseUnsafeOperations, UnsafeOperationsMode } from "./utils/unsafe-operations.js";
import { LibraryContext } from "./utils/library-resolver.js";

// Re-export for backward compatibility with existing tests
export { formatErrorResponse } from "./utils/error-formatter.js";
export { handleToolCall } from "./tools/index.js";

export interface ZoteroServerOptions {
  userId?: string;
  apiKey?: string;
  zoteroApi?: ZoteroApiInterface;
  defaultLibrary?: LibraryContext;
}

// Exported for tests; the bin entrypoint is `main()` at the bottom of this file.
export class ZoteroServer {
  private server: McpServer;
  private zoteroApi: ZoteroApiInterface;
  private userId: string;
  private defaultLibrary: LibraryContext;
  private unsafeOps: UnsafeOperationsMode;

  constructor(options: ZoteroServerOptions = {}) {
    this.server = new McpServer(
      { name: "zotero", version: "1.0.0" },
      {
        capabilities: { tools: {} },
        instructions: [
          "Zotero library management and citation injection for Word documents.",
          "",
          "CITATION WORKFLOW:",
          "1. Collect item keys: use add_items_by_doi for items with DOIs, add_items for items without DOIs (or search_library for existing items)",
          "2. Generate .docx: create a Word document with <zcite keys=\"ITEMKEY\"/> placeholders where citations should appear. Each <zcite> must be in its own TextRun.",
          "3. Call inject_citations with the .docx file path — it fetches metadata from Zotero automatically.",
          "4. Tell the user to open in Word with Zotero plugin → click Zotero → Refresh.",
          "",
          "KEY NOTES:",
          "- add_items_by_doi auto-attaches OA PDFs via Unpaywall at no cost. Do not disable auto_attach_pdf unless it causes errors.",
          "- For IEEE/Vancouver (numbered) citation styles, every <zcite> MUST include a num attribute. num is the citation number assigned in order of first appearance in the text (first cited = num=\"1\", second = num=\"2\", etc.). For multi-item citations use comma-separated values: keys=\"KEY1,KEY2\" num=\"1,2\". Without num, citations render as [?].",
          "- get_user_id is only needed by the standalone skill script (inject.js), not by the inject_citations tool.",
        ].join("\n"),
      }
    );

    this.unsafeOps = parseUnsafeOperations(process.env.UNSAFE_OPERATIONS);

    if (options.zoteroApi) {
      // Test branch: env validation is skipped, callers must provide defaults.
      this.userId = options.userId || "";
      this.zoteroApi = options.zoteroApi;
    } else {
      this.userId = process.env.ZOTERO_USER_ID || "";
      const apiKey = process.env.ZOTERO_API_KEY || "";
      if (!apiKey) {
        throw new Error("Missing ZOTERO_API_KEY environment variable.");
      }
      const require = createRequire(import.meta.url);
      const zoteroApiFactory = require("zotero-api-client/lib/main-node.cjs").default;
      this.zoteroApi = zoteroApiFactory(apiKey) as ZoteroApiInterface;
    }

    const envLibraryType = process.env.ZOTERO_LIBRARY_TYPE ?? "user";
    if (envLibraryType !== "user" && envLibraryType !== "group") {
      throw new Error(
        `Invalid ZOTERO_LIBRARY_TYPE '${envLibraryType}'. Must be 'user' or 'group'.`
      );
    }
    const envLibraryId = process.env.ZOTERO_LIBRARY_ID;

    // Reject the silent-misrouting trap before falling through to the generic
    // "missing library configuration" error — when a user explicitly opts into
    // group mode, the actionable error names that mistake specifically.
    if (envLibraryType === "group" && !envLibraryId && !options.defaultLibrary) {
      throw new Error(
        "ZOTERO_LIBRARY_TYPE=group requires ZOTERO_LIBRARY_ID. Group library IDs " +
          "are distinct from user IDs; list yours via " +
          "https://api.zotero.org/users/<your-user-id>/groups."
      );
    }

    this.defaultLibrary = options.defaultLibrary ?? {
      type: envLibraryType,
      id: envLibraryId ?? this.userId,
    };

    if (!this.defaultLibrary.id) {
      throw new Error(
        "Missing library configuration. Set ZOTERO_USER_ID for a personal-library " +
          "deployment, or ZOTERO_LIBRARY_ID (with ZOTERO_LIBRARY_TYPE=group) for a " +
          "group-library deployment."
      );
    }
  }

  private setupHandlers() {
    registerAllTools(this.server, this.zoteroApi, this.defaultLibrary, this.unsafeOps);
  }

  async start() {
    this.setupHandlers();
    const transport = new StdioServerTransport();
    logger.info("Starting Zotero MCP Server", { transport: "stdio" });
    try {
      await this.server.connect(transport);
      logger.info("Server connected");
    } catch (error) {
      logger.error("Connection failed", { error: String(error) });
      throw error;
    }
  }
}

async function main() {
  try {
    const server = new ZoteroServer();
    await server.start();
  } catch (error) {
    logger.error("Fatal error", { error: String(error) });
    process.exit(1);
  }
}

// Auto-start only when this file is the process entrypoint (i.e. invoked as
// `node build/server.js`), not when imported by tests or other modules.
const isDirectInvocation =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectInvocation) {
  main();
}
