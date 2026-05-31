import { z } from "zod";

export type LibraryType = "user" | "group";

export interface LibraryContext {
  type: LibraryType;
  id: string;
}

/** Zod fragment to spread into tool inputSchemas. */
export const libraryParamsSchema = {
  library_type: z
    .enum(["user", "group"])
    .optional()
    .describe(
      "Library to target: 'user' for personal library or 'group' for a Zotero group library. Defaults to the server's configured default (ZOTERO_LIBRARY_TYPE env, falls back to 'user')."
    ),
  library_id: z
    .string()
    .optional()
    .describe(
      "Numeric library ID as a string. For library_type='user' this is your Zotero user ID; for library_type='group' it's the group ID (list groups via the /users/<id>/groups Zotero API endpoint). Defaults to the server's configured default (ZOTERO_LIBRARY_ID env, falls back to ZOTERO_USER_ID)."
    ),
} as const;

export function resolveLibrary(
  args: { library_type?: string; library_id?: string },
  defaults: LibraryContext
): LibraryContext {
  if (
    args.library_type !== undefined &&
    args.library_type !== "user" &&
    args.library_type !== "group"
  ) {
    throw new Error(
      `Invalid library_type '${args.library_type}'. Must be 'user' or 'group'.`
    );
  }

  const type = (args.library_type ?? defaults.type) as LibraryType;
  let id = args.library_id;

  if (!id && (!args.library_type || args.library_type === defaults.type)) {
    id = defaults.id;
  }

  if (!id) {
    throw new Error(
      "library_id could not be resolved. Pass library_id explicitly, or set ZOTERO_LIBRARY_ID (or ZOTERO_USER_ID) env on the server."
    );
  }

  return { type, id };
}

/** For direct fetch() URL construction. Returns e.g. 'users/12345' or 'groups/5866639'. */
export function libraryApiPath(lib: LibraryContext): string {
  return `${lib.type}s/${lib.id}`;
}
