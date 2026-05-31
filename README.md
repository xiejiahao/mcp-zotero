# MCP Zotero

> **Note:** This is an unofficial community project and is not affiliated with, endorsed by, or supported by the Zotero team or the Corporation for Digital Scholarship. "Zotero" is a registered trademark of the Corporation for Digital Scholarship.

A Model Context Protocol server for Zotero integration. It gives any LLM full access to your Zotero library: search, organize, add papers by DOI, import PDFs, read full-text content, and inject live citations into Word documents.

> Originally based on [mcp-zotero](https://github.com/kaliaboi/mcp-zotero) by Abhishek Kalia.
> This project has since been extensively rewritten with a new architecture, 15 tools (up from 5), citation injection, PDF management, and Claude skill support.

## How it works

The server is designed to be **usable by any LLM without external documentation**. On connection, it sends workflow instructions via the MCP `instructions` field, and each tool description includes cross-references and usage guidance. An LLM that has never seen this server before can discover the full workflow — from adding papers to producing a cited Word document — directly from the tool listing.

For advanced use cases (PDF upload policy, citation style guidance, source transparency), a **Claude skill** is included for Claude.ai Projects. But the skill is optional: the MCP server is fully self-documenting.

## Local vs Remote LLMs

| Scenario | MCP server | Skill needed? |
|---|---|---|
| LLM with filesystem access (Claude Code, LM Studio, etc.) | All 15 tools | No |
| LLM without filesystem access (Claude.ai Projects, Claude Desktop) | API tools (search, add, metadata) | Yes, for citation injection |

LLMs with filesystem access can use all tools directly, including `inject_citations` which reads and writes `.docx` files on disk.

LLMs without filesystem access — including Claude Desktop, which connects to MCP but cannot generate files locally — can use the included **Claude skill** (`skills/zotero-skill-mcp-integrations/`), which runs citation injection entirely inside a sandbox. MCP tools handle all Zotero API operations; the skill handles document assembly.

### Claude Skill Setup (for Claude.ai Projects and Claude Desktop)

1. Download the skill `.zip` from the latest [GitHub Release](https://github.com/Xevos117/mcp-zotero/releases)
2. Extract it and upload the folder to your Claude.ai Project as a skill
3. The skill enables citation injection directly inside the sandbox, without requiring local filesystem access

## Setup

1. Get your Zotero credentials:

   ```bash
   # Create an API key at https://www.zotero.org/settings/keys
   # (enable library read/write + file access)
   # Then retrieve your user ID:
   curl -H "Zotero-API-Key: YOUR_API_KEY" https://api.zotero.org/keys/current
   ```

2. Set environment variables. Two supported deployment shapes:

   **Personal-library deployment** (most common):

   ```bash
   export ZOTERO_API_KEY="your-api-key"
   export ZOTERO_USER_ID="user-id-from-curl"
   export UNPAYWALL_EMAIL="your@email.edu"   # Optional: enables OA PDF lookup via Unpaywall
   export UNSAFE_OPERATIONS="none"           # Optional: "none" | "items" | "all" (see below)
   ```

   **Pure group-library deployment** (no personal-library access):

   ```bash
   export ZOTERO_API_KEY="your-api-key"
   export ZOTERO_LIBRARY_TYPE="group"
   export ZOTERO_LIBRARY_ID="your-group-id" # see "Finding your group ID" below
   ```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `ZOTERO_API_KEY` | Yes | API key for Zotero Web API v3. Create one at [zotero.org/settings/keys](https://www.zotero.org/settings/keys) with library read/write and file access permissions. |
| `ZOTERO_USER_ID` | Conditional | Your numeric Zotero user ID. **Required** for personal-library deployments. **Optional** when `ZOTERO_LIBRARY_ID` is set (pure-group deployments). Used by the `get_user_id` tool and as the fallback for user-library per-call overrides. Retrieve with `curl -H "Zotero-API-Key: KEY" https://api.zotero.org/keys/current`. |
| `ZOTERO_LIBRARY_TYPE` | No | Server's default library type for all tools: `user` or `group`. Defaults to `user`. |
| `ZOTERO_LIBRARY_ID` | Conditional | Server's default library ID. **Required** when `ZOTERO_LIBRARY_TYPE=group`. **Optional** otherwise (falls back to `ZOTERO_USER_ID`). For groups, this is the Zotero group ID (distinct from your user ID — see [Finding your group ID](#finding-your-group-id)). |
| `UNPAYWALL_EMAIL` | No | Email for Unpaywall API requests ([rate-limit policy](https://unpaywall.org/products/api)). Enables OA PDF lookup in `add_items_by_doi` and `find_and_attach_pdfs`. If not set, OA PDF features are silently skipped. |
| `UNSAFE_OPERATIONS` | No | Controls destructive operations (deletion). See [Unsafe Operations](#unsafe-operations) below. Default: `none` (all deletions blocked). |

### Group Libraries

The Zotero Web API exposes two library surfaces with identical endpoint shapes:

- `/users/<userId>/...` — your personal library (default)
- `/groups/<groupId>/...` — a shared group library

Every tool in this server can target either, controlled in two ways:

**Server-default mode** — set `ZOTERO_LIBRARY_TYPE` + `ZOTERO_LIBRARY_ID` once, and every call routes to that library:

```bash
export ZOTERO_LIBRARY_TYPE="group"
export ZOTERO_LIBRARY_ID="5866639"     # the group ID, NOT your user ID
```

> ⚠️ **Set both `LIBRARY_TYPE=group` and `LIBRARY_ID` together.** `ZOTERO_LIBRARY_TYPE=group` without `ZOTERO_LIBRARY_ID` is rejected at startup — group IDs are distinct numeric identifiers from user IDs, so silently substituting `ZOTERO_USER_ID` would make every call 4xx. `ZOTERO_USER_ID` itself is **optional** when targeting a group: only set it if you also want `get_user_id` to return a meaningful value or you need user-library per-call overrides to resolve.

**Per-call override mode** — leave the server on its default (or omit the env vars entirely) and pass `library_type` + `library_id` on individual tool calls. This lets a single MCP instance target multiple libraries without restart:

```json
{
  "tool": "add_items_by_doi",
  "args": {
    "dois": ["10.1103/RevModPhys.82.3045"],
    "library_type": "group",
    "library_id": "5866639",
    "collection_key": "8RGSXA2G"
  }
}
```

**Resolution precedence**: per-call args > server defaults > implicit defaults (`user`, `ZOTERO_USER_ID`).

#### Finding your group ID

```bash
curl -H "Zotero-API-Key: $ZOTERO_API_KEY" \
  https://api.zotero.org/users/$ZOTERO_USER_ID/groups \
  | python3 -m json.tool | grep -E '"id"|"name"'
```

Group IDs appear in the `id` field of each returned group. The API key must include `Group Permissions: Read/Write` for any group you intend to write to (configurable at [zotero.org/settings/keys](https://www.zotero.org/settings/keys)).

#### Storage note

Group libraries have storage quota separate from the owner's personal account quota — PDFs attached via `add_items_by_doi` or `import_pdf_to_zotero` count against the group owner's plan, not the API key holder's. Useful when a personal library is full but a collaborative group still has headroom.

### Unsafe Operations

By default, the MCP server **does not allow any deletion**. This is a safety measure to prevent an LLM from accidentally deleting items or collections from your library.

To enable deletion, set the `UNSAFE_OPERATIONS` environment variable to one of the following values:

| Value | `delete_items` | `delete_collection` | Use case |
|---|---|---|---|
| `none` (default) | Blocked | Blocked | Safe mode — no deletions possible |
| `items` | **Allowed** | Blocked | Allow deleting items but protect collection structure |
| `all` | **Allowed** | **Allowed** | Full access — items and collections can be deleted |

**Important notes:**

- If `UNSAFE_OPERATIONS` is not set, empty, or set to an unrecognized value, it defaults to `none`.
- The value is **case-insensitive** (e.g. `ALL`, `Items`, `NONE` all work).
- `delete_items` moves items to the Zotero trash (recoverable from the Zotero desktop client).
- `delete_collection` removes the collection (folder) only — items inside it are **not** deleted and remain in your library.
- The `all` value includes both item and collection deletion because managing collections inherently requires item-level access.

**Configuration example:**

```json
{
  "mcpServers": {
    "zotero": {
      "command": "npx",
      "args": ["-y", "@xevos117/mcp-zotero"],
      "env": {
        "ZOTERO_API_KEY": "YOUR_API_KEY",
        "ZOTERO_USER_ID": "YOUR_USER_ID",
        "UNSAFE_OPERATIONS": "items"
      }
    }
  }
}
```

## Integration with Claude Desktop

Add to your Claude Desktop configuration:

```json
{
  "mcpServers": {
    "zotero": {
      "command": "npx",
      "args": ["-y", "@xevos117/mcp-zotero"],
      "env": {
        "ZOTERO_API_KEY": "YOUR_API_KEY",
        "ZOTERO_USER_ID": "YOUR_USER_ID",
        "UNPAYWALL_EMAIL": "YOUR_EMAIL"
      }
    }
  }
}
```

## Integration with Claude Code

```bash
claude mcp add-json "zotero" '{"command":"npx","args":["tsx","src/server.ts"],"env":{"ZOTERO_API_KEY":"...","ZOTERO_USER_ID":"..."}}'
```

## Available Tools

### Library browsing

| Tool | Description |
|---|---|
| `get_collections` | List all collections (folders) with keys, names, and parent relationships |
| `get_collection_items` | Get items in a specific collection with keys, titles, authors, dates |
| `search_library` | Search by query, or list items sorted by field (date, title, etc.) |
| `get_items_details` | Batch metadata retrieval for multiple items — returns all type-specific fields (bookTitle, proceedingsTitle, university, etc.) |
| `get_item_fulltext` | Get full-text content of a PDF attachment via Zotero's fulltext index |

### Adding content

| Tool | Description |
|---|---|
| `add_items_by_doi` | Add papers by DOI with automatic metadata resolution. Auto-attaches OA PDFs via Unpaywall |
| `add_items` | Add items with direct metadata — supports all 37 Zotero item types (books, theses, reports, etc.), batch-capable |
| `create_collection` | Create a new collection, optionally nested under a parent |
| `import_pdf_to_zotero` | Download a PDF from URL, upload to Zotero storage, auto-index full text |
| `find_and_attach_pdfs` | Batch OA PDF lookup and auto-attach via Unpaywall (by item keys or collection) |
| `add_linked_url_attachment` | Attach a URL to an existing item or create a standalone link |

### Deleting content

| Tool | Description |
|---|---|
| `delete_items` | Delete up to 50 items per call (moves to Zotero trash). Requires `UNSAFE_OPERATIONS=items` or `all` |
| `delete_collection` | Delete a collection (folder). Items inside are kept. Requires `UNSAFE_OPERATIONS=all` |

### Citation & documents

| Tool | Description |
|---|---|
| `inject_citations` | Inject live Zotero citations into a Word document. Supports APA, IEEE, Vancouver, Harvard, Chicago. Output is saved in the same folder as the input file with a `_cited` suffix (e.g. `paper.docx` → `paper_cited.docx`) |
| `get_user_id` | Returns the configured Zotero user ID |

## Development

```bash
npm install
npm run build          # Compile TypeScript
npm test               # Run tests (vitest, 423 tests)
npx tsx src/server.ts  # Run directly without building
```

### Debug with MCP Inspector

```bash
npx @modelcontextprotocol/inspector npx tsx src/server.ts
```

## License

MIT - see [LICENSE](LICENSE) for details.

## Fork notes

This fork (`xiejiahao/mcp-zotero`, branch `feature/group-library-support`) adds Zotero group-library support on top of upstream [Xevos117/mcp-zotero](https://github.com/Xevos117/mcp-zotero) at tag-equivalent v1.0.9.

**What changed**:

- Every tool now accepts optional `library_type` + `library_id` args (see [Group Libraries](#group-libraries)).
- Two new env vars `ZOTERO_LIBRARY_TYPE` / `ZOTERO_LIBRARY_ID` configure the server default library.
- All `library("user", userId)` SDK calls and raw `users/<id>` URL templates are parameterized through a shared `LibraryContext` abstraction (`src/utils/library-resolver.ts`).
- 9 new tests covering precedence, defensive validation, and group-URL emission across `pdf-uploader`, `zotero-fulltext`, `injector`. Total: 432 passing.

**Back-compat**: zero behavior change for existing user-library deployments — old configs that only set `ZOTERO_API_KEY` + `ZOTERO_USER_ID` keep working, and the exported `handleToolCall` signature is preserved with new params appended optionally.

**Related upstream work**: a similar feature is proposed in upstream [PR #7](https://github.com/Xevos117/mcp-zotero/pull/7) by @chrisawai. The two implementations are architecturally close (env defaults + per-call override); this fork additionally fails fast on `ZOTERO_LIBRARY_TYPE=group` with no `ZOTERO_LIBRARY_ID`, surfaces a specific error for user-override-against-group-default, and adds direct URL-emission tests for group libraries.
