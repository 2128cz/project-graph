import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("@/components/ui/input", () => ({ Input: () => null }));
vi.mock("@/core/service/AuthClient", () => ({
  accountServiceBaseUrl: "https://hub.graphif.dev",
  createAuthClientFor: vi.fn(() => ({})),
  isValidHttpUrl: (value: string) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  },
  normalizeBaseUrl: (value: string) => value.trim().replace(/\/+$/, ""),
}));
vi.mock("@/core/service/UserState", () => ({
  UserState: {
    getServerConfig: vi.fn(),
    setServerConfig: vi.fn(),
    setSession: vi.fn(),
    getSession: vi.fn(),
    clearSession: vi.fn(),
  },
}));
vi.mock("@/state", () => ({ currentUserAtom: {}, store: { set: vi.fn() } }));
vi.mock("@/utils/otherApi", () => ({
  getAppVersion: vi.fn(async () => "1.0.0"),
  getDeviceId: vi.fn(async () => "test-device"),
}));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("jotai", () => ({ useAtom: () => [null, vi.fn()] }));
vi.mock("lucide-react", () => ({
  Globe: () => null,
  LoaderCircle: () => null,
  LogIn: () => null,
  LogOut: () => null,
  Mail: () => null,
  PlugZap: () => null,
}));

import { deriveCollabBaseForConnection, formatAuthErrorMessage } from "./account";

describe("account server connection helpers", () => {
  it("derives collaboration base from API base using the same port rules as the client transport", () => {
    expect(deriveCollabBaseForConnection("http://192.168.0.36:3010")).toBe("http://192.168.0.36:3100");
    expect(deriveCollabBaseForConnection("http://192.168.0.36:3000/")).toBe("http://192.168.0.36:3100");
    expect(deriveCollabBaseForConnection("http://localhost:3000")).toBe("http://localhost:3100");
    expect(deriveCollabBaseForConnection("https://api.example.com")).toBe("https://collab.example.com");
    expect(deriveCollabBaseForConnection("https://example.com")).toBe("https://example.com");
  });

  it("maps auth errors to actionable Chinese messages with the target server", () => {
    const server = "http://192.168.0.36:3010";
    expect(formatAuthErrorMessage({ code: "USER_NOT_FOUND", status: 401 }, server, "login")).toContain(
      "未找到这个邮箱对应的账号",
    );
    expect(formatAuthErrorMessage({ code: "USER_NOT_FOUND", status: 401 }, server, "login")).toContain(server);
    expect(formatAuthErrorMessage({ status: 429 }, server, "login")).toContain("频繁");
    expect(formatAuthErrorMessage({ message: "Invalid password", status: 401 }, server, "login")).toContain(
      "邮箱或密码不正确",
    );
    expect(formatAuthErrorMessage({ message: "User not found", status: 401 }, server, "login")).toContain(
      "未找到这个邮箱对应的账号",
    );
  });
});
