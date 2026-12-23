import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  accountServiceBaseUrl,
  createAuthClientFor,
  isValidHttpUrl,
  normalizeBaseUrl,
} from "@/core/service/AuthClient";
import { UserState, type ServerConfig } from "@/core/service/UserState";
import type { AuthUser } from "@/state";
import { currentUserAtom, store } from "@/state";
import { getAppVersion, getDeviceId } from "@/utils/otherApi";
import { fetch } from "@tauri-apps/plugin-http";
import { useAtom } from "jotai";
import { Globe, LoaderCircle, LogIn, LogOut, Mail, PlugZap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

type PublicServerInfo = {
  name?: string;
  serverName?: string;
  registrationOpen?: boolean;
  apiBaseUrl?: string;
  collabBaseUrl?: string;
};

async function appHeaders() {
  return {
    "x-app-name": "Project Graph",
    "x-app-version": await getAppVersion(),
    "x-device-id": await getDeviceId(),
  };
}

export function deriveCollabBaseForConnection(apiBaseUrl: string): string {
  const api = normalizeBaseUrl(apiBaseUrl);
  if (!api) return "";
  try {
    const url = new URL(api);
    if (url.port === "3000" || url.port === "3010") {
      url.port = "3100";
      return url.origin;
    }
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      url.port = "3100";
      return url.origin;
    }
    if (url.hostname.startsWith("hub.") || url.hostname.startsWith("api.")) {
      url.hostname = url.hostname.replace(/^(hub|api)\./, "collab.");
      return url.origin;
    }
    return url.origin;
  } catch {
    return api;
  }
}

function buildCollabWsProbeUrl(collabBaseUrl: string): string {
  const url = new URL(collabBaseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws";
  url.search = "";
  return url.toString();
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function formatConnectionError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "AbortError") return "连接超时";
    return error.message || error.name;
  }
  return String(error);
}

function probeWebSocket(url: string, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ws = new WebSocket(url);
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        // 握手探测结束后关闭连接失败无需处理
      }
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error("连接超时")), timeoutMs);
    ws.onopen = () => finish();
    ws.onerror = () => finish(new Error("WebSocket 连接失败"));
    ws.onclose = (event) => finish(new Error(`连接已关闭（${event.code}）`));
  });
}

export function formatAuthErrorMessage(error: unknown, serverUrl: string, action: "login" | "register"): string {
  const value = typeof error === "object" && error ? (error as Record<string, unknown>) : {};
  const message = typeof value.message === "string" ? value.message : "";
  const code = typeof value.code === "string" ? value.code : "";
  const status = typeof value.status === "number" ? value.status : undefined;
  if (status === 429 || code === "TOO_MANY_REQUESTS" || /too many|rate limit/i.test(message)) {
    return `登录尝试过于频繁，请等待几秒后重试（服务器：${serverUrl}）`;
  }
  if (code === "USER_NOT_FOUND" || /user not found/i.test(message)) {
    return `该服务器上未找到这个邮箱对应的账号，请确认服务器地址和邮箱是否正确（服务器：${serverUrl}）`;
  }
  if (
    code === "INVALID_EMAIL_OR_PASSWORD" ||
    code === "INVALID_PASSWORD" ||
    /invalid password|invalid email or password/i.test(message)
  ) {
    return `邮箱或密码不正确（服务器：${serverUrl}）`;
  }
  if (message) return `${message}（服务器：${serverUrl}）`;
  return action === "register" ? "注册失败，请检查填写内容" : "登录失败，请检查邮箱和密码";
}

export default function AccountTab() {
  const [user] = useAtom(currentUserAtom);
  const [serverConfig, setServerConfig] = useState<ServerConfig | null>(null);
  const persistQueueRef = useRef(Promise.resolve());

  const handleServerConfigChange = (config: ServerConfig): Promise<void> => {
    setServerConfig(config);
    const next = persistQueueRef.current.catch(() => undefined).then(() => UserState.setServerConfig(config));
    persistQueueRef.current = next.catch(() => undefined);
    return next;
  };

  useEffect(() => {
    let cancelled = false;
    UserState.getServerConfig().then((config) => {
      if (!cancelled) setServerConfig(config);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!serverConfig) {
    return (
      <div className="text-muted-foreground flex h-full items-center justify-center text-sm">
        <LoaderCircle className="mr-2 size-4 animate-spin" />
        正在读取账户配置...
      </div>
    );
  }

  if (user) {
    return (
      <UserInfo
        user={user}
        serverConfig={serverConfig}
        onSignOut={async () => {
          try {
            const session = await UserState.getSession();
            const baseUrl = session?.serverApiBaseUrl || serverConfig.apiBaseUrl;
            const client = createAuthClientFor(baseUrl);
            if (client) {
              await client.signOut();
            }
          } catch (error) {
            toast.error(
              `服务器退出登录失败：${error instanceof Error ? error.message : String(error)}，已清除本地登录`,
            );
          } finally {
            await UserState.clearSession();
            store.set(currentUserAtom, null);
            toast.success("已退出登录");
          }
        }}
      />
    );
  }

  return (
    <LoginForm
      serverConfig={serverConfig}
      onServerConfigChange={handleServerConfigChange}
      onLogin={(u) => store.set(currentUserAtom, u as AuthUser)}
    />
  );
}

function ServerSettings({
  config,
  editable,
  onChange,
}: {
  config: ServerConfig;
  editable: boolean;
  onChange: (config: ServerConfig) => void;
}) {
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState("");
  const isOfficial = normalizeBaseUrl(config.apiBaseUrl) === normalizeBaseUrl(accountServiceBaseUrl);

  const testConnection = async (target: ServerConfig) => {
    const apiBase = normalizeBaseUrl(target.apiBaseUrl);
    if (!isValidHttpUrl(apiBase)) {
      setStatus("服务地址无效，请输入 http(s):// 开头的地址");
      return;
    }
    setTesting(true);
    setStatus("正在检测连接...");
    const lines: string[] = [];
    try {
      let info: PublicServerInfo;
      try {
        const response = await fetchWithTimeout(`${apiBase}/api/public/info`);
        if (!response.ok) {
          lines.push(`API：失败（HTTP ${response.status}，${apiBase}）`);
          return;
        }
        info = (await response.json()) as PublicServerInfo;
        lines.push(
          `API：成功（${info.serverName || info.name || "协作服务器"}，${apiBase}，${info.registrationOpen === false ? "暂未开放注册" : "开放注册"}）`,
        );
      } catch (error) {
        lines.push(`API：失败（${formatConnectionError(error)}，${apiBase}）`);
        return;
      }

      const derivedCollab = deriveCollabBaseForConnection(apiBase);
      const serverCollab =
        typeof info.collabBaseUrl === "string" && info.collabBaseUrl.trim() ? normalizeBaseUrl(info.collabBaseUrl) : "";
      const explicitCollab = normalizeBaseUrl(target.collabBaseUrl);
      let collabBase = explicitCollab;
      let collabSource = "手动配置";
      let discoveredCollab = "";
      if (!collabBase) {
        if (serverCollab && serverCollab !== derivedCollab) {
          collabBase = serverCollab;
          discoveredCollab = serverCollab;
          collabSource = "服务器返回，已自动填入";
        } else if (derivedCollab) {
          collabBase = derivedCollab;
          collabSource = "自动推导";
        } else if (serverCollab) {
          collabBase = serverCollab;
          collabSource = "服务器返回";
        }
      }
      if (!collabBase || !isValidHttpUrl(collabBase)) {
        lines.push("协作 HTTP：失败（协作地址无效，请填写协作服务地址）");
        lines.push("WebSocket：未测试");
        return;
      }
      if (discoveredCollab) {
        onChange({ ...target, collabBaseUrl: discoveredCollab });
      }

      try {
        const response = await fetchWithTimeout(`${collabBase}/api/collab/rooms?scope=public`);
        if (response.ok || response.status === 401) {
          lines.push(`协作 HTTP：成功（${collabBase}，${collabSource}）`);
        } else {
          lines.push(`协作 HTTP：失败（HTTP ${response.status}，${collabBase}，${collabSource}）`);
          lines.push("WebSocket：未测试");
          return;
        }
      } catch (error) {
        lines.push(`协作 HTTP：失败（${formatConnectionError(error)}，${collabBase}，${collabSource}）`);
        lines.push("WebSocket：未测试");
        return;
      }

      const wsUrl = buildCollabWsProbeUrl(collabBase);
      try {
        await probeWebSocket(wsUrl);
        lines.push(`WebSocket：成功（${wsUrl}）`);
      } catch (error) {
        lines.push(`WebSocket：失败（${formatConnectionError(error)}，${wsUrl}）`);
        lines.push("请检查防火墙、VPN、代理、端口映射，或确认服务器已放行协作端口与 WebSocket。");
      }
    } finally {
      setStatus(lines.join("\n") || "连接检测未完成");
      setTesting(false);
    }
  };

  return (
    <section className="w-full space-y-2 rounded-md border p-3">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Globe className="size-4" />
        账户服务器
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={isOfficial ? "default" : "outline"}
          disabled={!editable}
          onClick={() => onChange({ apiBaseUrl: accountServiceBaseUrl, collabBaseUrl: "" })}
        >
          官方 Graphif
        </Button>
        <Button
          size="sm"
          variant={!isOfficial ? "default" : "outline"}
          disabled={!editable}
          onClick={() => onChange({ apiBaseUrl: "", collabBaseUrl: "" })}
        >
          自建服务器
        </Button>
      </div>
      <div className="space-y-1">
        <label className="text-muted-foreground text-xs">账户服务地址（API）</label>
        <Input
          value={config.apiBaseUrl}
          disabled={!editable || isOfficial}
          placeholder="http://192.168.1.10:3000"
          onChange={(e) => onChange({ ...config, apiBaseUrl: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <label className="text-muted-foreground text-xs">协作服务地址（可选，留空自动推导）</label>
        <Input
          value={config.collabBaseUrl}
          disabled={!editable || isOfficial}
          placeholder="http://192.168.1.10:3100"
          onChange={(e) => onChange({ ...config, collabBaseUrl: e.target.value })}
        />
      </div>
      <div className="flex items-start gap-2">
        <Button size="sm" variant="outline" disabled={testing || !editable} onClick={() => void testConnection(config)}>
          {testing ? <LoaderCircle className="animate-spin" /> : <PlugZap />}
          测试连接
        </Button>
        {status && (
          <pre className="text-muted-foreground max-w-full font-sans text-xs leading-relaxed break-words whitespace-pre-wrap">
            {status}
          </pre>
        )}
      </div>
    </section>
  );
}

function LoginForm({
  serverConfig,
  onServerConfigChange,
  onLogin,
}: {
  serverConfig: ServerConfig;
  onServerConfigChange: (config: ServerConfig) => Promise<void>;
  onLogin: (user: AuthUser) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<ServerConfig>(serverConfig);
  const draftRef = useRef<ServerConfig>(serverConfig);
  const normalizedApiBase = normalizeBaseUrl(draft.apiBaseUrl);

  const updateDraft = (config: ServerConfig) => {
    draftRef.current = config;
    setDraft(config);
    void onServerConfigChange(config).catch((saveError) => {
      toast.error(`保存服务器配置失败：${formatConnectionError(saveError)}`);
    });
  };

  const submit = async (action: "login" | "register") => {
    if (loading) return;
    if (!email.trim()) {
      setError("请输入邮箱");
      return;
    }
    if (!password) {
      setError("请输入密码");
      return;
    }
    if (action === "register" && !name.trim()) {
      setError("请输入昵称");
      return;
    }
    const config: ServerConfig = {
      apiBaseUrl: normalizeBaseUrl(draftRef.current.apiBaseUrl),
      collabBaseUrl: normalizeBaseUrl(draftRef.current.collabBaseUrl),
    };
    if (!isValidHttpUrl(config.apiBaseUrl)) {
      setError("请输入有效的服务器地址（http:// 或 https:// 开头）");
      return;
    }
    if (config.collabBaseUrl && !isValidHttpUrl(config.collabBaseUrl)) {
      setError("协作服务地址无效，请输入 http:// 或 https:// 开头的地址，或留空自动推导");
      return;
    }
    draftRef.current = config;
    setDraft(config);
    setLoading(true);
    setError("");
    try {
      await onServerConfigChange(config);
      const client = createAuthClientFor(config.apiBaseUrl);
      if (!client) {
        setError("账户服务地址无效");
        return;
      }
      const headers = await appHeaders();
      if (action === "register") {
        const { error: signUpError } = await client.signUp.email(
          { name: name.trim(), email: email.trim(), password },
          { headers },
        );
        if (signUpError) {
          setError(formatAuthErrorMessage(signUpError, config.apiBaseUrl, "register"));
          return;
        }
      }
      const { data, error: authError } = await client.signIn.email({ email: email.trim(), password }, { headers });
      if (authError) {
        const message = formatAuthErrorMessage(authError, config.apiBaseUrl, "login");
        setError(action === "register" ? `注册成功，但自动登录失败：${message}` : message);
        return;
      }
      if (!data?.user || !data.token) {
        setError("登录未完成，账户服务没有返回有效会话，请重试");
        return;
      }
      await UserState.setSession({
        user: data.user as AuthUser,
        token: data.token,
        serverApiBaseUrl: config.apiBaseUrl,
      });
      onLogin(data.user as AuthUser);
      toast.success(action === "register" ? "注册成功" : "登录成功");
    } catch (e) {
      setError(`${formatConnectionError(e)}（服务器：${config.apiBaseUrl}）`);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") void submit(mode);
  };

  return (
    <div className="mx-auto flex h-full max-w-sm flex-col items-center justify-center gap-4 overflow-auto py-4">
      <ServerSettings config={draft} editable={!loading} onChange={updateDraft} />

      <div className="space-y-1 text-center">
        <LogIn className="mx-auto size-8 opacity-50" />
        <h2 className="text-lg font-medium">{mode === "login" ? "登录" : "注册"}</h2>
        <p className="text-muted-foreground text-xs">
          {isOfficialServer(normalizedApiBase)
            ? "使用 Graphif 官方账户"
            : `账户服务器：${normalizedApiBase || "未填写"}`}
        </p>
      </div>

      <div className="flex w-full gap-2">
        <Button
          size="sm"
          className="flex-1"
          variant={mode === "login" ? "default" : "outline"}
          onClick={() => setMode("login")}
        >
          登录
        </Button>
        <Button
          size="sm"
          className="flex-1"
          variant={mode === "register" ? "default" : "outline"}
          onClick={() => setMode("register")}
        >
          注册
        </Button>
      </div>

      <div className="w-full space-y-3">
        {mode === "register" && (
          <div className="space-y-1">
            <label className="text-muted-foreground text-xs">昵称</label>
            <Input
              placeholder="你的昵称"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={handleKeyDown}
            />
          </div>
        )}
        <div className="space-y-1">
          <label className="text-muted-foreground text-xs">邮箱</label>
          <Input
            placeholder="your@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={handleKeyDown}
            autoFocus
          />
        </div>
        <div className="space-y-1">
          <label className="text-muted-foreground text-xs">密码</label>
          <Input
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </div>
      </div>

      {error && <p className="text-destructive text-sm">{error}</p>}

      <Button className="w-full" onClick={() => void submit(mode)} disabled={loading}>
        {loading ? <LoaderCircle className="animate-spin" /> : <LogIn />}
        {loading ? "处理中..." : mode === "login" ? "登录" : "注册并登录"}
      </Button>
    </div>
  );
}

function isOfficialServer(apiBaseUrl: string): boolean {
  return normalizeBaseUrl(apiBaseUrl) === normalizeBaseUrl(accountServiceBaseUrl);
}

function UserInfo({
  user,
  serverConfig,
  onSignOut,
}: {
  user: AuthUser;
  serverConfig: ServerConfig;
  onSignOut: () => Promise<void>;
}) {
  const avatarChar = (user.name || user.email || "").charAt(0).toUpperCase();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <div className="mx-auto flex h-full max-w-sm flex-col items-center justify-center gap-6">
      <div className="bg-primary/15 flex size-16 items-center justify-center rounded-full text-2xl font-medium">
        {avatarChar}
      </div>

      <div className="space-y-2 text-center">
        {user.name && <h2 className="text-lg font-medium">{user.name}</h2>}
        <div className="text-muted-foreground flex items-center justify-center gap-1.5 text-sm">
          <Mail className="size-3.5" />
          {user.email}
        </div>
        <div className="text-muted-foreground flex items-center justify-center gap-1.5 text-xs">
          <Globe className="size-3.5" />
          服务器：{isOfficialServer(serverConfig.apiBaseUrl) ? "官方 Graphif" : serverConfig.apiBaseUrl}
        </div>
        {user.emailVerified && (
          <span className="inline-block rounded-full bg-green-500/15 px-2.5 py-0.5 text-xs text-green-600">已验证</span>
        )}
      </div>

      <Button
        variant="outline"
        className="w-full"
        disabled={signingOut}
        onClick={async () => {
          setSigningOut(true);
          try {
            await onSignOut();
          } finally {
            setSigningOut(false);
          }
        }}
      >
        {signingOut ? <LoaderCircle className="mr-1.5 animate-spin" /> : <LogOut className="mr-1.5 size-4" />}
        退出登录
      </Button>
    </div>
  );
}
