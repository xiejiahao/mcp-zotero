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
    .describe(
      "Optional. Override the server-configured library for this call only " +
        "('user' or 'group'). When omitted, uses the server default."
    ),
  library_id: z
    .string()
    .min(1, "library_id must not be empty")
    .optional()
    .describe(
      "Optional. Numeric Zotero library ID (as a string). Required when " +
        "library_type differs from the server default and no matching default " +
        "ID is available."
    ),
} as const;

/**
 * Loose shape accepted by `resolveLibrary`.
 *
 * Kept loose (`string` for `library_type`) so handlers that invoke the
 * resolver before zod has had a chance to narrow the type still type-check,
 * and so defensive callers/tests can exercise the runtime validation.
 * Tool handlers should normally pass the zod-parsed result, which will
 * already conform to `LibraryType`.
 */
export interface LibraryArgs {
  library_type?: string;
  library_id?: string;
}

/**
 * Resolve the library a tool call should target.
 *
 * Precedence: per-call args > server defaults > ZOTERO_USER_ID env (only for
 * the user-override-against-group-default edge case).
 *
 * Throws a specific, actionable error when the args under-specify (e.g. a
 * group-type override without an id) rather than silently misrouting.
 */
export function resolveLibrary(
  args: LibraryArgs,
  defaults: LibraryContext
): LibraryContext {
  // Defensive (1): even though `defaults.type` is typed `LibraryType`, a
  // caller could bypass that by constructing the object loosely. Be loud.
  if (defaults.type !== "user" && defaults.type !== "group") {
    throw new Error(
      `Server defaults.type '${defaults.type}' is invalid — expected 'user' or 'group'.`
    );
  }

  // Defensive (2): caller may bypass zod and pass an invalid args.library_type.
  if (
    args.library_type !== undefined &&
    args.library_type !== "user" &&
    args.library_type !== "group"
  ) {
    throw new Error(
      `Invalid library_type '${args.library_type}'. Must be 'user' or 'group'.`
    );
  }

  const type: LibraryType = (args.library_type as LibraryType | undefined) ?? defaults.type;
  let id = args.library_id;

  if (!id) {
    if (type === defaults.type) {
      // Per-call type matches server default → fall back to default id.
      id = defaults.id;
    } else if (type === "user") {
      // User-typed override against a group-typed server default.
      // Allow falling back to ZOTERO_USER_ID so a group-default server can
      // still serve user-library calls via per-call override.
      const fallback = process.env.ZOTERO_USER_ID;
      if (!fallback) {
        throw new Error(
          "library_type='user' override requires library_id (or ZOTERO_USER_ID " +
            "env set on the server) when the server default targets a group library."
        );
      }
      id = fallback;
    } else {
      // Group-typed override against a user-typed default: caller must supply
      // the group ID — there is no sensible env fallback (group IDs are
      // distinct from user IDs).
      throw new Error(
        "library_type='group' override requires library_id — " +
          "group library IDs are distinct from user IDs and the server has no group default."
      );
    }
  }

  // Final guard: even after fallback, id must be non-empty.
  if (!id) {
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
