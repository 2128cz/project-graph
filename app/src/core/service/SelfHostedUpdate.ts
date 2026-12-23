import { accountServiceBaseUrl, isValidHttpUrl, normalizeBaseUrl } from "@/core/service/AuthClient";
import { UserState } from "@/core/service/UserState";
import { getAppVersion } from "@/utils/otherApi";
import { isWeb } from "@/utils/platform";
import { fetch } from "@tauri-apps/plugin-http";

export interface SelfHostedRelease {
  name: string;
  version: string;
  notes: string;
  publishedAt: number | null;
  pageUrl: string;
  downloadUrl: string;
}

export type SelfHostedUpdateResult =
  | { status: "unavailable" }
  | {
      status: "up-to-date";
      serverName: string;
      serverBaseUrl: string;
      appVersion: string;
      latestVersion: string;
    }
  | {
      status: "update";
      serverName: string;
      serverBaseUrl: string;
      appVersion: string;
      release: SelfHostedRelease;
    }
  | { status: "error"; serverName?: string; serverBaseUrl?: string };

const REQUEST_TIMEOUT_MS = 8000;
const RELEASE_VERSION_RE = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$/;

interface RawRelease {
  name: string;
  version: string | null;
  notes: string;
  publishedAt: number | null;
  available: boolean;
}

export function canonicalVersion(value: string): string {
  return value.trim().replace(/^[vV]/, "");
}

export function normalizeReleaseVersion(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = canonicalVersion(value);
  if (!normalized || !RELEASE_VERSION_RE.test(normalized)) return null;
  return normalized;
}

function parseDownloads(value: unknown): RawRelease[] | null {
  if (!Array.isArray(value)) return null;
  const releases: RawRelease[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (typeof record.name !== "string" || !record.name.trim()) continue;
    const updatedAt = record.updatedAt;
    releases.push({
      name: record.name,
      version: normalizeReleaseVersion(record.version),
      notes: typeof record.notes === "string" ? record.notes : "",
      publishedAt: typeof updatedAt === "number" && Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : null,
      available: record.available !== false,
    });
  }
  return releases;
}

async function fetchPublicInfo(baseUrl: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  try {
    const response = await fetch(`${baseUrl}/api/public/info`, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const body = (await response.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("invalid public info");
    }
    return body as Record<string, unknown>;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onExternalAbort);
  }
}

function resolveServerName(info: Record<string, unknown>, baseUrl: string): string {
  for (const key of ["serverName", "name"] as const) {
    const value = info[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

export async function checkSelfHostedUpdate(options: { signal?: AbortSignal } = {}): Promise<SelfHostedUpdateResult> {
  if (isWeb) return { status: "unavailable" };

  let session;
  try {
    session = await UserState.getSession();
  } catch {
    return { status: "error" };
  }
  if (!session) return { status: "unavailable" };

  let rawBaseUrl = session.serverApiBaseUrl;
  if (!rawBaseUrl) {
    try {
      rawBaseUrl = (await UserState.getServerConfig()).apiBaseUrl;
    } catch {
      return { status: "error" };
    }
  }
  const serverBaseUrl = normalizeBaseUrl(rawBaseUrl || "");
  if (!isValidHttpUrl(serverBaseUrl)) return { status: "unavailable" };
  if (serverBaseUrl === normalizeBaseUrl(accountServiceBaseUrl)) return { status: "unavailable" };

  let info: Record<string, unknown>;
  try {
    info = await fetchPublicInfo(serverBaseUrl, options.signal);
  } catch {
    return { status: "error", serverBaseUrl };
  }

  const downloads = parseDownloads(info.downloads);
  if (!downloads) return { status: "error", serverBaseUrl };
  const serverName = resolveServerName(info, serverBaseUrl);
  const latestAvailable = [...downloads]
    .sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0))
    .find((release) => release.available);
  if (!latestAvailable || !latestAvailable.version) {
    return { status: "unavailable" };
  }

  let appVersion: string;
  try {
    appVersion = await getAppVersion();
  } catch {
    return { status: "error", serverName, serverBaseUrl };
  }
  if (canonicalVersion(appVersion) === latestAvailable.version) {
    return {
      status: "up-to-date",
      serverName,
      serverBaseUrl,
      appVersion,
      latestVersion: latestAvailable.version,
    };
  }

  return {
    status: "update",
    serverName,
    serverBaseUrl,
    appVersion,
    release: {
      name: latestAvailable.name,
      version: latestAvailable.version,
      notes: latestAvailable.notes,
      publishedAt: latestAvailable.publishedAt,
      pageUrl: `${serverBaseUrl}/downloads`,
      downloadUrl: `${serverBaseUrl}/downloads/${encodeURIComponent(latestAvailable.name)}`,
    },
  };
}
