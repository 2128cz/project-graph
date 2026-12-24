import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  isWeb: false,
  session: null as null | { serverApiBaseUrl?: string },
  serverConfig: { apiBaseUrl: "https://hub.graphif.dev", collabBaseUrl: "" },
  appVersion: "4.3.8-rem8",
  fetchMock: vi.fn(),
}));

vi.mock("@/utils/platform", () => ({
  get isWeb() {
    return state.isWeb;
  },
}));
vi.mock("./AuthClient", () => ({
  accountServiceBaseUrl: "https://hub.graphif.dev",
  normalizeBaseUrl: (value: string) => value.trim().replace(/\/+$/, ""),
  isValidHttpUrl: (value: string) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  },
}));
vi.mock("./UserState", () => ({
  UserState: {
    getSession: vi.fn(async () => state.session),
    getServerConfig: vi.fn(async () => state.serverConfig),
  },
}));
vi.mock("@/utils/otherApi", () => ({
  getAppVersion: vi.fn(async () => state.appVersion),
}));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: state.fetchMock }));

import { canonicalVersion, checkSelfHostedUpdate, normalizeReleaseVersion } from "./SelfHostedUpdate";

function mockInfo(downloads: unknown[], extra: Record<string, unknown> = {}) {
  state.fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ serverName: "测试服务器", downloads, ...extra }),
  });
}

afterEach(() => {
  state.isWeb = false;
  state.session = null;
  state.serverConfig = { apiBaseUrl: "https://hub.graphif.dev", collabBaseUrl: "" };
  state.appVersion = "4.3.8-rem8";
  state.fetchMock.mockReset();
});

describe("SelfHostedUpdate helpers", () => {
  it("normalizes version prefixes and validates format", () => {
    expect(canonicalVersion(" v4.3.8-rem8 ")).toBe("4.3.8-rem8");
    expect(normalizeReleaseVersion("v4.3.8-rem8")).toBe("4.3.8-rem8");
    expect(normalizeReleaseVersion("4.3.8-rem8")).toBe("4.3.8-rem8");
    expect(normalizeReleaseVersion("../bad")).toBeNull();
    expect(normalizeReleaseVersion("bad version")).toBeNull();
    expect(normalizeReleaseVersion(undefined)).toBeNull();
  });
});

describe("checkSelfHostedUpdate", () => {
  it("skips on web, without session, or on the official server", async () => {
    state.isWeb = true;
    expect(await checkSelfHostedUpdate()).toEqual({ status: "unavailable" });
    expect(state.fetchMock).not.toHaveBeenCalled();

    state.isWeb = false;
    expect(await checkSelfHostedUpdate()).toEqual({ status: "unavailable" });
    expect(state.fetchMock).not.toHaveBeenCalled();

    state.session = { serverApiBaseUrl: "https://hub.graphif.dev/" };
    expect(await checkSelfHostedUpdate()).toEqual({ status: "unavailable" });
    expect(state.fetchMock).not.toHaveBeenCalled();
  });

  it("skips invalid server URLs", async () => {
    state.session = { serverApiBaseUrl: "not-a-url" };
    expect(await checkSelfHostedUpdate()).toEqual({ status: "unavailable" });
    expect(state.fetchMock).not.toHaveBeenCalled();
  });

  it("uses configured server URL when session has no base url and reports up-to-date", async () => {
    state.session = {};
    state.serverConfig = { apiBaseUrl: "http://192.168.1.10:3010/", collabBaseUrl: "" };
    mockInfo([{ name: "Project.Graph_4.3.8-rem8_x64-setup.exe", version: "v4.3.8-rem8", notes: "", updatedAt: 1 }]);
    const result = await checkSelfHostedUpdate();
    expect(state.fetchMock).toHaveBeenCalledWith(
      "http://192.168.1.10:3010/api/public/info",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result).toEqual({
      status: "up-to-date",
      serverName: "测试服务器",
      serverBaseUrl: "http://192.168.1.10:3010",
      appVersion: "4.3.8-rem8",
      latestVersion: "4.3.8-rem8",
    });
  });

  it("reports an update when versions differ and builds encoded download links", async () => {
    state.session = { serverApiBaseUrl: "http://192.168.1.10:3010" };
    const name = "Project Graph_4.3.9+测试_x64-setup.exe";
    mockInfo([
      { name, version: "4.3.9-rem9", notes: "修复若干问题", updatedAt: 123456 },
      { name: "old.exe", version: "4.0.0", updatedAt: 100 },
    ]);
    const result = await checkSelfHostedUpdate();
    expect(result).toMatchObject({
      status: "update",
      serverName: "测试服务器",
      serverBaseUrl: "http://192.168.1.10:3010",
      appVersion: "4.3.8-rem8",
      release: {
        name,
        version: "4.3.9-rem9",
        notes: "修复若干问题",
        publishedAt: 123456,
        pageUrl: "http://192.168.1.10:3010/downloads",
        downloadUrl: `http://192.168.1.10:3010/downloads/${encodeURIComponent(name)}`,
      },
    });
  });

  it("skips unavailable latest releases and falls back to the next available one", async () => {
    state.session = { serverApiBaseUrl: "http://192.168.1.10:3010" };
    mockInfo([
      { name: "new.exe", version: "5.0.0", updatedAt: 300, available: false },
      { name: "old.exe", version: "4.3.8-rem8", updatedAt: 200, available: true },
    ]);
    const result = await checkSelfHostedUpdate();
    expect(result.status).toBe("up-to-date");

    mockInfo([
      { name: "new.exe", version: "5.0.0", updatedAt: 300, available: false },
      { name: "older.exe", version: "4.0.0", updatedAt: 200, available: true },
    ]);
    const updateResult = await checkSelfHostedUpdate();
    expect(updateResult).toMatchObject({ status: "update", release: { name: "older.exe", version: "4.0.0" } });
  });

  it("does not fall back to older versions when the latest available release has no version", async () => {
    state.session = { serverApiBaseUrl: "http://192.168.1.10:3010" };
    mockInfo([
      { name: "latest.exe", updatedAt: 300, available: true },
      { name: "older.exe", version: "4.0.0", updatedAt: 200, available: true },
    ]);
    expect(await checkSelfHostedUpdate()).toEqual({ status: "unavailable" });
  });

  it("returns error on request or payload failures", async () => {
    state.session = { serverApiBaseUrl: "http://192.168.1.10:3010" };
    state.fetchMock.mockRejectedValueOnce(new Error("network"));
    expect(await checkSelfHostedUpdate()).toEqual({
      status: "error",
      serverBaseUrl: "http://192.168.1.10:3010",
    });

    state.fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    expect(await checkSelfHostedUpdate()).toMatchObject({ status: "error" });

    mockInfo([], { downloads: "not-an-array" });
    expect(await checkSelfHostedUpdate()).toMatchObject({ status: "error" });
  });
});
