/**
 * Library targeting for Zotero API calls.
 *
 * Every Zotero Web API endpoint is rooted at either `/users/{id}/...` (the
 * caller's personal library) or `/groups/{id}/...` (a shared group library).
 * This module gives both surfaces a single representation (`LibraryContext`)
 * and the rules for resolving which library a tool call targets.
 *
 * Resolution order for any tool call:
 *   per-call `library_type` + `library_id` args > server defaults (env)
 *
 * Server defaults are built once at startup in `server.ts` from
 *   ZOTERO_LIBRARY_TYPE ("user" | "group", default "user")
 *   ZOTERO_LIBRARY_ID   (falls back to ZOTERO_USER_ID for "user" libraries)
 *
 * A single MCP instance can therefore target multiple libraries without
 * restart by passing `library_type` / `library_id` on individual tool calls.
 */
import { z } from "zod";

export type LibraryType = "user" | "group";

export interface LibraryContext {
  type: LibraryType;
  id: string;
}

/** Per-call library override args. Spread into any tool's inputSchema. */
export const libraryParamsSchema = {
  library_type: z
    .enum(["user", "group"])
    .optional()
    .describe("Optional library type override ('user' or 'group')."),
  library_id: z
    .string()
    .min(1, "library_id must not be empty")
    .optional()
    .describe("Optional library ID override (numeric string)."),
} as const;

/**
 * Per-call overrides accepted by `resolveLibrary`. Tool handlers always pass
 * the zod-parsed result of `Schema.parse(args)`, so the type here is tight
 * rather than `string` — there is no caller path that bypasses zod.
 */
export interface LibraryArgs {
  library_type?: LibraryType;
  library_id?: string;
}

/**
 * Compute the effective library ID when the caller didn't supply one.
 *
 *   (type, defaults.type)        →  result
 *   ────────────────────────────────────────────────────────────────
 *   same                         →  defaults.id
 *   user, group                  →  ZOTERO_USER_ID env, else throw
 *   group, user                  →  always throw (no group-id fallback)
 */
function resolveIdFallback(type: LibraryType, defaults: LibraryContext): string {
  if (type === defaults.type) {
    return defaults.id;
  }
  if (type === "user") {
    const envUserId = process.env.ZOTERO_USER_ID;
    if (envUserId) return envUserId;
    throw new Error(
      "library_type='user' override requires library_id (or ZOTERO_USER_ID env " +
        "set on the server) when the server default targets a group library."
    );
  }
  // type === "group" and defaults.type === "user"
  throw new Error(
    "library_type='group' override requires library_id — group library IDs are " +
      "distinct from user IDs and the server has no group default."
  );
}

/**
 * Resolve the library a tool call should target.
 *
 * Precedence: per-call args > server defaults > ZOTERO_USER_ID env (only for
 * the user-override-against-group-default edge case, handled in
 * `resolveIdFallback`).
 *
 * Throws a specific, actionable error when the args under-specify rather than
 * silently misrouting.
 */
export function resolveLibrary(
  args: LibraryArgs,
  defaults: LibraryContext
): LibraryContext {
  // `defaults` is constructed in server.ts from raw env (no zod). Guard
  // against a regression in that builder silently misrouting every call.
  if (defaults.type !== "user" && defaults.type !== "group") {
    throw new Error(
      `Server defaults.type '${defaults.type}' is invalid — expected 'user' or 'group'.`
    );
  }
  const type: LibraryType = args.library_type ?? defaults.type;
  const id = args.library_id ?? resolveIdFallback(type, defaults);
  if (!id) {
    // Unreachable in normal flow — server.ts rejects an empty defaults.id at
    // startup. Guard kept for callers that construct LibraryContext loosely.
    throw new Error(
      "library_id could not be resolved. Pass library_id explicitly, or set " +
        "ZOTERO_LIBRARY_ID (or ZOTERO_USER_ID) env on the server."
    );
  }
  return { type, id };
}

/**
 * Construct the URL path fragment for direct fetch() use.
 *
 * @example
 *   libraryApiPath({ type: "user",  id: "12345"   }) // "users/12345"
 *   libraryApiPath({ type: "group", id: "5866639" }) // "groups/5866639"
 */
export function libraryApiPath(lib: LibraryContext): string {
  return `${lib.type}s/${lib.id}`;
}

/**
 * Convenience: parse a tool's args with zod and resolve the library in one step.
 *
 * The 14 tool handlers all share the same preamble — `Schema.parse(args)`,
 * then `resolveLibrary(parsed, defaultLibrary)`. This helper consolidates the
 * pattern so adding a new tool needs one line instead of two and the contract
 * lives in one place.
 */
export function parseLibraryArgs<T extends LibraryArgs>(
  schema: z.ZodType<T>,
  args: Record<string, unknown>,
  defaults: LibraryContext
): { parsed: T; lib: LibraryContext } {
  const parsed = schema.parse(args);
  return { parsed, lib: resolveLibrary(parsed, defaults) };
}
