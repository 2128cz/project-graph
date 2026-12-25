import { checkSelfHostedUpdate, type SelfHostedUpdateResult } from "@/core/service/SelfHostedUpdate";
import { open } from "@tauri-apps/plugin-shell";
import { Download, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

export type SelfHostedUpdateState = { status: "loading" } | SelfHostedUpdateResult;

export function useSelfHostedUpdate(refreshKey?: number): SelfHostedUpdateState {
  const [state, setState] = useState<SelfHostedUpdateState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setState({ status: "loading" });
    checkSelfHostedUpdate({ signal: controller.signal })
      .then((result) => {
        if (!cancelled) setState(result);
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [refreshKey]);

  return state;
}

export function SelfHostedUpdateNotice({
  state,
  variant,
}: {
  state: SelfHostedUpdateState;
  variant: "welcome" | "about";
}) {
  const { t } = useTranslation("welcome");

  if (state.status === "loading") {
    if (variant !== "about") return null;
    return (
      <div className="text-muted-foreground flex items-center gap-2 text-xs">
        <RefreshCw className="size-3.5 animate-spin" />
        {t("selfHostedUpdate.checking")}
      </div>
    );
  }

  if (state.status === "up-to-date") {
    if (variant !== "about") return null;
    return (
      <div className="text-muted-foreground text-xs">
        {t("selfHostedUpdate.upToDate", { serverName: state.serverName, version: state.latestVersion })}
      </div>
    );
  }

  if (state.status !== "update") return null;
  const release = state.release;

  const openLink = async (url: string) => {
    try {
      await open(url);
    } catch {
      toast.error(t("selfHostedUpdate.openFailed"));
    }
  };

  return (
    <article className="bg-card/60 mt-2 rounded-lg border p-3 shadow-sm">
      <div className="flex items-start gap-3">
        <Download className="text-primary mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium">{t("selfHostedUpdate.title", { version: release.version })}</h2>
          <p className="text-muted-foreground mt-0.5 text-xs">
            {t("selfHostedUpdate.sourceAndVersion", {
              serverName: state.serverName,
              current: state.appVersion,
              latest: release.version,
            })}
            {release.publishedAt
              ? ` · ${t("selfHostedUpdate.publishedAt", {
                  time: new Date(release.publishedAt).toLocaleString(),
                  // i18next 默认转义会把日期里的 / 变成 &#x2F;，React 已负责文本转义
                  interpolation: { escapeValue: false },
                })}`
              : ""}
          </p>
          {release.notes ? (
            <p className="mt-2 max-h-40 max-w-2xl overflow-auto text-sm leading-5 wrap-break-word whitespace-pre-wrap">
              {release.notes}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void openLink(release.pageUrl)}
              className="hover:bg-muted cursor-pointer rounded-md border px-2 py-1 text-xs transition-colors"
            >
              {t("selfHostedUpdate.openDownloadPage")}
            </button>
            <button
              type="button"
              onClick={() => void openLink(release.downloadUrl)}
              className="hover:bg-muted cursor-pointer rounded-md border px-2 py-1 text-xs transition-colors"
            >
              {t("selfHostedUpdate.downloadInstaller")}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
