// Verify fork's group-library support against real Zotero API
// Tests Toledo博后相关 (group 5866639), user is xiejiahao (5272053)
import { handleToolCall } from "/Users/xjh/code/mcp-zotero/build/tools/index.js";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const zoteroApiFactory = require(
  "/Users/xjh/code/mcp-zotero/node_modules/zotero-api-client/lib/main-node.cjs"
).default;

const API_KEY = process.env.ZOTERO_API_KEY;
const USER_ID = process.env.ZOTERO_USER_ID;
const TOLEDO_GROUP_ID = "5866639";

if (!API_KEY || !USER_ID) {
  console.error("FATAL: ZOTERO_API_KEY and ZOTERO_USER_ID must be set");
  process.exit(1);
}

const api = zoteroApiFactory(API_KEY);

function unwrap(r) {
  return r.content?.[0]?.text || JSON.stringify(r);
}

let testNum = 0;
async function test(name, fn) {
  testNum++;
  process.stdout.write(`[${testNum}] ${name} ... `);
  try {
    const result = await fn();
    console.log("PASS");
    return result;
  } catch (e) {
    console.log("FAIL");
    console.error(`    Error: ${e.message}`);
    if (e.stack) console.error(`    Stack: ${e.stack.split("\n").slice(1, 3).join("\n")}`);
    process.exit(1);
  }
}

console.log(`Verifying fork build at /Users/xjh/code/mcp-zotero/build/`);
console.log(`Target: Toledo group ${TOLEDO_GROUP_ID}`);
console.log();

// Regression: user library still works (DOD #4 implicit)
await test("Regression: get_collections on USER library (no override)", async () => {
  const r = await handleToolCall("get_collections", {}, api, USER_ID, "items");
  const cols = JSON.parse(unwrap(r));
  if (!Array.isArray(cols) || cols.length < 100) {
    throw new Error(`Expected 100+ collections, got ${cols?.length}`);
  }
  return cols.length;
});

// Core T6: group library read
const groupCols = await test(
  `T6.1: get_collections(group ${TOLEDO_GROUP_ID})`,
  async () => {
    const r = await handleToolCall(
      "get_collections",
      { library_type: "group", library_id: TOLEDO_GROUP_ID },
      api,
      USER_ID,
      "items"
    );
    const cols = JSON.parse(unwrap(r));
    if (!Array.isArray(cols)) throw new Error("Not an array");
    return cols;
  }
);
console.log(`    → Toledo group has ${groupCols.length} collections (top 3 names: ${groupCols.slice(0, 3).map(c => c.data?.name || c.name).join(", ")})`);

// Core T6: group library write — create test collection
const newCol = await test(
  `T6.2: create_collection("MCP-Fork-Test") in group ${TOLEDO_GROUP_ID}`,
  async () => {
    const r = await handleToolCall(
      "create_collection",
      {
        name: "MCP-Fork-Test",
        library_type: "group",
        library_id: TOLEDO_GROUP_ID,
      },
      api,
      USER_ID,
      "items"
    );
    const parsed = JSON.parse(unwrap(r));
    if (!parsed.collection_key) throw new Error(`No collection_key in: ${unwrap(r)}`);
    return parsed;
  }
);
console.log(`    → Created collection_key=${newCol.collection_key}`);

// Core T6: add item by DOI to group collection
const addResult = await test(
  `T6.3: add_items_by_doi (Hasan-Kane TI review) into group collection`,
  async () => {
    const r = await handleToolCall(
      "add_items_by_doi",
      {
        dois: ["10.1103/PhysRevB.83.205101"], // Mong & Moore 2011 — different from earlier test
        collection_key: newCol.collection_key,
        tags: ["mcp-fork-smoke-test"],
        library_type: "group",
        library_id: TOLEDO_GROUP_ID,
      },
      api,
      USER_ID,
      "items"
    );
    const parsed = JSON.parse(unwrap(r));
    if (!parsed.success || parsed.success.length === 0) {
      throw new Error(`No success in: ${unwrap(r).slice(0, 300)}`);
    }
    return parsed;
  }
);
console.log(`    → Added item_key=${addResult.success[0].item_key} title="${addResult.success[0].title}"`);

// Verify item shows up in collection
const items = await test(
  `T6.4: get_collection_items(${newCol.collection_key}) shows the item`,
  async () => {
    const r = await handleToolCall(
      "get_collection_items",
      {
        collectionKey: newCol.collection_key,
        library_type: "group",
        library_id: TOLEDO_GROUP_ID,
      },
      api,
      USER_ID,
      "items"
    );
    const parsed = JSON.parse(unwrap(r));
    if (!parsed.items || parsed.items.length === 0) {
      throw new Error(`Empty items: ${unwrap(r).slice(0, 300)}`);
    }
    return parsed;
  }
);
console.log(`    → Collection has ${items.total_items} items (${items.items.length} non-attachment shown)`);

// Test get_user_id with group default (the naming wart from PR #7)
await test(`T6.5: get_user_id behavior with group library context`, async () => {
  const r = await handleToolCall(
    "get_user_id",
    { library_type: "group", library_id: TOLEDO_GROUP_ID },
    api,
    USER_ID,
    "items"
  );
  const txt = unwrap(r);
  console.log(`    → get_user_id returned: ${txt}`);
  return txt;
});

console.log();
console.log("=== ALL TESTS PASSED ===");
console.log("DOD #4 (Toledo group read/write end-to-end) ✅");
