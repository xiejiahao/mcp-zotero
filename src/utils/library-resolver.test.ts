import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { resolveLibrary, libraryApiPath, LibraryContext } from "./library-resolver.js";

const defaultUserLibrary: LibraryContext = { type: "user", id: "12345" };
const defaultGroupLibrary: LibraryContext = { type: "group", id: "5866639" };

describe("resolveLibrary", () => {
  // Snapshot + restore ZOTERO_USER_ID so the user-against-group fallback tests
  // are deterministic regardless of the host shell environment.
  let savedUserId: string | undefined;
  beforeEach(() => {
    savedUserId = process.env.ZOTERO_USER_ID;
  });
  afterEach(() => {
    if (savedUserId === undefined) delete process.env.ZOTERO_USER_ID;
    else process.env.ZOTERO_USER_ID = savedUserId;
  });

  it("falls back to the configured default library", () => {
    expect(resolveLibrary({}, defaultUserLibrary)).toEqual(defaultUserLibrary);
  });

  it("uses explicit library_type and library_id overrides", () => {
    expect(
      resolveLibrary(
        { library_type: "group", library_id: "5866639" },
        defaultUserLibrary
      )
    ).toEqual({ type: "group", id: "5866639" });
  });

  it("allows library_type only when it matches the default type", () => {
    expect(resolveLibrary({ library_type: "user" }, defaultUserLibrary)).toEqual(
      defaultUserLibrary
    );
  });

  it("rejects group-type override without library_id (no group default)", () => {
    expect(() =>
      resolveLibrary({ library_type: "group" }, defaultUserLibrary)
    ).toThrow(/library_type='group' override requires library_id/);
  });

  it("user-type override against group default falls back to ZOTERO_USER_ID", () => {
    process.env.ZOTERO_USER_ID = "999";
    expect(resolveLibrary({ library_type: "user" }, defaultGroupLibrary)).toEqual({
      type: "user",
      id: "999",
    });
  });

  it("user-type override against group default errors without ZOTERO_USER_ID", () => {
    delete process.env.ZOTERO_USER_ID;
    expect(() =>
      resolveLibrary({ library_type: "user" }, defaultGroupLibrary)
    ).toThrow(/ZOTERO_USER_ID/);
  });

  it("group-default + group-override uses override id, not default id", () => {
    expect(
      resolveLibrary(
        { library_type: "group", library_id: "9999999" },
        defaultGroupLibrary
      )
    ).toEqual({ type: "group", id: "9999999" });
  });

  it("rejects invalid library_type (defensive runtime check)", () => {
    expect(() =>
      resolveLibrary({ library_type: "project" }, defaultUserLibrary)
    ).toThrow("Invalid library_type 'project'");
  });

  it("rejects invalid defaults.type (defensive runtime check)", () => {
    expect(() =>
      // @ts-expect-error — deliberately passing an invalid type
      resolveLibrary({}, { type: "project", id: "1" })
    ).toThrow(/Server defaults\.type 'project' is invalid/);
  });

  it("rejects missing library_id when no default id is configured", () => {
    expect(() =>
      resolveLibrary({}, { type: "user", id: "" })
    ).toThrow("library_id could not be resolved");
  });

  it("builds Zotero API path fragments", () => {
    expect(libraryApiPath({ type: "user", id: "12345" })).toBe("users/12345");
    expect(libraryApiPath({ type: "group", id: "5866639" })).toBe(
      "groups/5866639"
    );
  });
});
