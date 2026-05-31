/**
 * Server-startup configuration tests.
 *
 * Exercises the constructor's env-validation logic so the four supported
 * deployment shapes are pinned by test, and misconfigurations fail with
 * actionable messages instead of silent misrouting.
 *
 * Note: instantiating `ZoteroServer` constructs an `McpServer` object but
 * does NOT bind to stdio — that's deferred to `start()`. So these tests run
 * fast and don't touch the network or filesystem.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ZoteroServer } from "./server.js";

const ORIGINAL_ENV = { ...process.env };

function setEnv(env: Record<string, string | undefined>) {
  // Start from a CLEAN slate (don't inherit host shell vars like ZOTERO_*).
  for (const k of Object.keys(process.env)) {
    if (k.startsWith("ZOTERO_")) delete process.env[k];
  }
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

beforeEach(() => {
  // wipe ZOTERO_* before each test for isolation
  setEnv({});
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("ZoteroServer constructor — env validation", () => {
  it("rejects when ZOTERO_API_KEY is missing", () => {
    setEnv({ ZOTERO_USER_ID: "111" });
    expect(() => new ZoteroServer()).toThrow(/ZOTERO_API_KEY/);
  });

  it("rejects when neither ZOTERO_USER_ID nor ZOTERO_LIBRARY_ID is set", () => {
    setEnv({ ZOTERO_API_KEY: "key" });
    expect(() => new ZoteroServer()).toThrow(/Missing library configuration/);
  });

  it("accepts a personal-library deployment (USER_ID only)", () => {
    setEnv({ ZOTERO_API_KEY: "key", ZOTERO_USER_ID: "111" });
    const server = new ZoteroServer();
    expect(server).toBeDefined();
  });

  it("accepts a group-library deployment (no USER_ID needed)", () => {
    setEnv({
      ZOTERO_API_KEY: "key",
      ZOTERO_LIBRARY_TYPE: "group",
      ZOTERO_LIBRARY_ID: "5866639",
    });
    const server = new ZoteroServer();
    expect(server).toBeDefined();
  });

  it("rejects ZOTERO_LIBRARY_TYPE=group without ZOTERO_LIBRARY_ID", () => {
    setEnv({
      ZOTERO_API_KEY: "key",
      ZOTERO_USER_ID: "111", // present, but irrelevant — group needs LIBRARY_ID
      ZOTERO_LIBRARY_TYPE: "group",
    });
    expect(() => new ZoteroServer()).toThrow(
      /ZOTERO_LIBRARY_TYPE=group requires ZOTERO_LIBRARY_ID/
    );
  });

  it("rejects an invalid ZOTERO_LIBRARY_TYPE value", () => {
    setEnv({
      ZOTERO_API_KEY: "key",
      ZOTERO_USER_ID: "111",
      ZOTERO_LIBRARY_TYPE: "project",
    });
    expect(() => new ZoteroServer()).toThrow(
      /Invalid ZOTERO_LIBRARY_TYPE 'project'/
    );
  });

  it("accepts USER_ID + group-library override (mixed deployment)", () => {
    setEnv({
      ZOTERO_API_KEY: "key",
      ZOTERO_USER_ID: "111",
      ZOTERO_LIBRARY_TYPE: "group",
      ZOTERO_LIBRARY_ID: "5866639",
    });
    const server = new ZoteroServer();
    expect(server).toBeDefined();
  });
});
