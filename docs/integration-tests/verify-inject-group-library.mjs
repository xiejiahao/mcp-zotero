// End-to-end inject_citations against a group library item.
// DOD #8: prove the fork can take a real .docx + group library item key,
// inject Zotero field codes referencing the group URI (not user URI).
import { handleToolCall } from "/Users/xjh/code/mcp-zotero/build/tools/index.js";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const zoteroApiFactory = require(
  "/Users/xjh/code/mcp-zotero/node_modules/zotero-api-client/lib/main-node.cjs"
).default;

const API_KEY = process.env.ZOTERO_API_KEY;
const USER_ID = process.env.ZOTERO_USER_ID;
const TOLEDO_GROUP_ID = "5866639";
const INPUT_DOCX = "/tmp/zotero-mcp-fork-test.docx";
const EXPECTED_OUTPUT = "/tmp/zotero-mcp-fork-test_cited.docx";

if (!API_KEY || !USER_ID) {
  console.error("FATAL: ZOTERO_API_KEY and ZOTERO_USER_ID must be set");
  process.exit(1);
}

const api = zoteroApiFactory(API_KEY);

console.log(`Input docx: ${INPUT_DOCX}`);
console.log(`Target: group ${TOLEDO_GROUP_ID}, item 5Z25K6RR (Mong et al 2011)`);
console.log(`Expected output: ${EXPECTED_OUTPUT}`);
console.log();

const result = await handleToolCall(
  "inject_citations",
  {
    file_path: INPUT_DOCX,
    style: "apa",
    library_type: "group",
    library_id: TOLEDO_GROUP_ID,
  },
  api,
  USER_ID,
  "items",
  // also pass defaultLibrary explicitly to exercise the 6-arg signature
  { type: "group", id: TOLEDO_GROUP_ID }
);

console.log("=== inject_citations result ===");
console.log(result.content[0].text);
console.log();

// Quick sanity: output file exists
const { existsSync, statSync } = await import("node:fs");
if (!existsSync(EXPECTED_OUTPUT)) {
  console.error(`FAIL: expected output ${EXPECTED_OUTPUT} not created`);
  process.exit(1);
}
console.log(`Output written: ${EXPECTED_OUTPUT} (${statSync(EXPECTED_OUTPUT).size} bytes)`);
