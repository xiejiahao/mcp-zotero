import { describe, expect, it } from "vitest";
import { resolveLibrary, libraryApiPath, LibraryContext } from "./library-resolver.js";

const defaultUserLibrary: LibraryContext = { type: "user", id: "12345" };

describe("resolveLibrary", () => {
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

  it("rejects library_type only when it differs from the default type", () => {
    expect(() =>
      resolveLibrary({ library_type: "group" }, defaultUserLibrary)
    ).toThrow("library_id could not be resolved");
  });

  it("rejects invalid library_type", () => {
    expect(() =>
      resolveLibrary({ library_type: "project" }, defaultUserLibrary)
    ).toThrow("Invalid library_type 'project'");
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
