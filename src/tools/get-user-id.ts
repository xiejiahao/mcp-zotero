import { ZoteroApiInterface } from "../types/zotero-types.js";
import { LibraryContext } from "../utils/library-resolver.js";
import { formatErrorResponse } from "../utils/error-formatter.js";

export const toolConfig = {
  name: "get_user_id",
  description:
    "Returns the Zotero user ID configured in the server environment. Needed by the standalone inject-citations skill script (inject.js) to generate Zotero field code URIs. Not needed when using the inject_citations MCP tool, which reads the userId internally.",
  inputSchema: {},
} as const;

export async function handleGetUserId(
  _zoteroApi: ZoteroApiInterface,
  defaultLibrary: LibraryContext,
  _args: Record<string, unknown>
): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  const userId =
    defaultLibrary.type === "user" ? defaultLibrary.id : process.env.ZOTERO_USER_ID;

  if (!userId) {
    return formatErrorResponse(
      "Zotero user ID is not configured. Set ZOTERO_USER_ID even when the default library is a group."
    );
  }

  return {
    content: [
      { type: "text", text: JSON.stringify({ user_id: userId }) },
    ],
  };
}
