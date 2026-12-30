import type {
  AlertSettings,
  BatchSummary,
  CommandTypeValue,
  DemoScenario,
  DeviceStatePayload,
  TelemetryPoint,
} from "../../shared/types";

const SESSION_KEY = "arawmatic_session_token";
const DEMO_KEY = "arawmatic_demo_token";

export function getStoredSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(SESSION_KEY, token);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getStoredDemoToken(): string | null {
  try {
    return localStorage.getItem(DEMO_KEY);
  } catch {
    return null;
  }
}

export function setStoredDemoToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(DEMO_KEY, token);
    else localStorage.removeItem(DEMO_KEY);
  } catch {
    // ignore
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  includeDemo = false
): Promise<T> {
  const headers = new Headers(options.headers);
  const session = getStoredSessionToken();
  if (session) {
    headers.set("Authorization", `Bearer ${session}`);
  }
  if (includeDemo) {
    const demo = getStoredDemoToken();
    if (demo) headers.set("X-Demo-Token", demo);
  }
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 8000);
  let resp: Response;
  try {
    resp = await fetch(`/api${path}`, {
      ...options,
      headers,
      cache: "no-store",
      signal: options.signal ?? controller.signal,
    });
  } finally {
    window.clearTimeout(timeoutId);
  }
  if (!resp.ok) {
    let code = `http_${resp.status}`;
    try {
      const data = (await resp.json()) as { error?: string };
      if (data.error) code = data.error;
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(resp.status, code);
  }
  return (await resp.json()) as T;
}

export async function verifyPairingToken(token: string) {
  return apiFetch<{
    ok: boolean;
    sessionToken: string;
    unitId: string;
    unitName: string;
    farmName: string;
  }>("/pair/verify", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

export async function fetchDeviceState() {
  return apiFetch<DeviceStatePayload>("/state");
}

export async function sendDryerCommand(cmdType: CommandTypeValue) {
  return apiFetch<{ ok: boolean; id: string; cmdName: string; simulated: boolean }>("/command", {
    method: "POST",
    body: JSON.stringify({ cmd_type: cmdType }),
  });
}

export async function acknowledgeAlerts() {
  return apiFetch<{ ok: boolean }>("/alerts/ack", { method: "POST" });
}

export async function clearAllAlerts() {
  return apiFetch<{ ok: boolean }>("/alerts", { method: "DELETE" });
}

export async function fetchBatches() {
  return apiFetch<{ batches: BatchSummary[] }>("/batches");
}

export async function fetchBatchHistory(batchId: number) {
  return apiFetch<{ batchId: number; points: TelemetryPoint[] }>(`/batches/${batchId}/history`);
}

export async function downloadBatchCsv(batchId: number): Promise<void> {
  const session = getStoredSessionToken();
  const resp = await fetch(`/api/batches/${batchId}/csv`, {
    headers: session ? { Authorization: `Bearer ${session}` } : {},
  });
  if (!resp.ok) throw new ApiError(resp.status, "csv_export_failed");
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `arawmatic-batch-${String(batchId).padStart(2, "0")}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function updateSettings(patch: Partial<AlertSettings>) {
  return apiFetch<{
    ok: boolean;
    settings: AlertSettings;
    emailProviderConfigured: boolean;
  }>("/settings", {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function fetchVapidPublicKey() {
  return apiFetch<{ publicKey: string | null; configured: boolean }>("/vapid-public-key");
}

export async function savePushSubscription(sub: PushSubscriptionJSON) {
  return apiFetch<{ ok: boolean }>("/push/subscribe", {
    method: "POST",
    body: JSON.stringify(sub),
  });
}

export async function deletePushSubscription(endpoint: string) {
  return apiFetch<{ ok: boolean }>("/push/subscribe", {
    method: "DELETE",
    body: JSON.stringify({ endpoint }),
  });
}

export async function sendTestAlert() {
  return apiFetch<{
    ok: boolean;
    id: string;
    delivery: {
      pushResult: { attempted: number; delivered: number; errors: string[] };
      emailResult: { sent: boolean; provider?: string; reason?: string };
    };
  }>("/push/test", { method: "POST" });
}

export async function verifyDemoPin(pin: string) {
  return apiFetch<{ ok: boolean; unlocked: boolean; demoToken: string }>("/demo/verify-pin", {
    method: "POST",
    body: JSON.stringify({ pin }),
  });
}

export async function triggerDemoScenario(scenario: DemoScenario) {
  return apiFetch<{ ok: boolean; scenario: DemoScenario; mode: number }>(
    "/demo/trigger",
    {
      method: "POST",
      body: JSON.stringify({ scenario }),
    },
    true
  );
}
