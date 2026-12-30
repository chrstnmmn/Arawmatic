import { Hono } from "hono";
import {
  AlertType,
  COMMAND_NAMES,
  CommandType,
  DEMO_SCENARIO_ARGS,
  getAcidityStatus,
  type AlertSettings,
  type AlertTypeValue,
  type AppLanguage,
  type BatchSummary,
  type CommandTypeValue,
  type DemoScenario,
  type DryerModeValue,
  type TelemetryPoint,
} from "../shared/types";
import { buildDemoScenario } from "./demo";
import { DryerHub } from "./dryer-hub";
import {
  extractBearer,
  signScopedToken,
  timingSafeEqualString,
  verifyScopedToken,
  type WorkerRuntimeEnv,
} from "./security";
import {
  getSettings,
  ingestTelemetry,
  insertAlertByType,
  logErr,
  logJson,
  queueCommand,
  recordAndFanOutAlert,
  type TelemetryIngestBody,
} from "./service";

export { DryerHub };

type AppEnv = {
  Bindings: WorkerRuntimeEnv;
};

interface BatchRow {
  id: number;
  label: string;
  status: string;
  started_at: number;
  ended_at: number | null;
  duration_sec: number;
  start_moisture_pct: number;
  final_moisture_pct: number;
  peak_temp_c: number;
  avg_temp_c: number;
  cloud_rest_count: number;
  acidity_label: string;
}

interface TelemetryRow {
  id: number;
  batch_id: number;
  recorded_at: number;
  elapsed_sec: number;
  mode: number;
  temp_c: number;
  humidity_rh: number;
  moisture_pct: number;
  gas_res_ohm: number;
  thermal_max_c: number;
}

const app = new Hono<AppEnv>().basePath("/api");

app.use("*", async (c, next) => {
  await next();
  if (c.res.status !== 101) {
    c.header("Cache-Control", "no-store");
  }
});

function getHubStub(env: WorkerRuntimeEnv) {
  return env.DRYER_HUB.getByName(env.UNIT_ID);
}

async function requireClient(c: {
  req: { header: (name: string) => string | undefined };
  env: WorkerRuntimeEnv;
}): Promise<boolean> {
  const secret = c.env.PAIRING_TOKEN;
  if (!secret) return false;
  const bearer = extractBearer(c.req.header("Authorization"));
  const claims = await verifyScopedToken(secret, bearer, "client");
  return claims !== null && claims.unitId === c.env.UNIT_ID;
}

async function requireDevice(c: {
  req: { header: (name: string) => string | undefined };
  env: WorkerRuntimeEnv;
}): Promise<boolean> {
  const expected = c.env.DEVICE_API_KEY;
  const provided = c.req.header("X-Device-Key");
  if (!expected || !provided) return false;
  return timingSafeEqualString(expected, provided);
}

app.get("/health", (c) => {
  return c.json({
    ok: true,
    unitId: c.env.UNIT_ID,
    unitName: c.env.UNIT_NAME,
    farmName: c.env.FARM_NAME,
    now: Math.floor(Date.now() / 1000),
  });
});

/* WebSocket upgrade endpoints routed to DryerHub Durable Object */
app.get("/ws/device", async (c) => {
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
    return c.json({ error: "expected_websocket" }, 426);
  }
  const expected = c.env.DEVICE_API_KEY;
  const provided = c.req.header("X-Device-Key") ?? c.req.query("key");
  if (!expected || !provided || !(await timingSafeEqualString(expected, provided))) {
    return c.json({ error: "unauthorized_device" }, 401);
  }
  const headers = new Headers(c.req.raw.headers);
  headers.set("X-WS-Role", "device");
  const forwardReq = new Request(c.req.raw.url, { headers });
  return getHubStub(c.env).fetch(forwardReq);
});

app.get("/ws/client", async (c) => {
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
    return c.json({ error: "expected_websocket" }, 426);
  }
  const token = c.req.query("token") ?? extractBearer(c.req.header("Authorization"));
  const claims = await verifyScopedToken(c.env.PAIRING_TOKEN ?? "", token, "client");
  if (!claims || claims.unitId !== c.env.UNIT_ID) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const headers = new Headers(c.req.raw.headers);
  headers.set("X-WS-Role", "client");
  const forwardReq = new Request(c.req.raw.url, { headers });
  return getHubStub(c.env).fetch(forwardReq);
});

app.post("/pair/verify", async (c) => {
  const expected = c.env.PAIRING_TOKEN;
  if (!expected) {
    return c.json({ error: "pairing_not_configured" }, 500);
  }

  let body: { token?: string };
  try {
    body = await c.req.json<{ token?: string }>();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const provided = (body.token ?? "").trim();
  if (!provided) {
    return c.json({ error: "token_required" }, 400);
  }

  const ok = await timingSafeEqualString(expected, provided);
  if (!ok) {
    logJson("pair_failed", { unitId: c.env.UNIT_ID });
    return c.json({ error: "invalid_pairing_token" }, 401);
  }

  const sessionToken = await signScopedToken(expected, "client", c.env.UNIT_ID, 90 * 86400);
  logJson("pair_success", { unitId: c.env.UNIT_ID });
  return c.json({
    ok: true,
    sessionToken,
    unitId: c.env.UNIT_ID,
    unitName: c.env.UNIT_NAME,
    farmName: c.env.FARM_NAME,
  });
});

app.get("/state", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const payload = await getHubStub(c.env).getLiveState();
  return c.json(payload);
});

app.post("/telemetry", async (c) => {
  if (!(await requireDevice(c))) {
    return c.json({ error: "unauthorized_device" }, 401);
  }

  let body: TelemetryIngestBody;
  try {
    body = await c.req.json<TelemetryIngestBody>();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  if (typeof body.mode !== "number" || typeof body.temp_c !== "number") {
    return c.json({ error: "missing_required_fields" }, 400);
  }

  const res = await ingestTelemetry(c.env, body);
  c.executionCtx.waitUntil(getHubStub(c.env).onHttpTelemetry());

  return c.json({
    ok: true,
    server_time: res.now,
    command: res.command,
  });
});

app.post("/command", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }

  let body: { cmd_type?: number };
  try {
    body = await c.req.json<{ cmd_type?: number }>();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const cmdType = body.cmd_type as CommandTypeValue | undefined;
  if (!cmdType || !(cmdType in COMMAND_NAMES) || cmdType === CommandType.DEMO_EVENT) {
    return c.json({ error: "invalid_command" }, 400);
  }

  const stub = getHubStub(c.env);
  const { devices } = await stub.getConnectionCounts();
  const deviceConnected = devices > 0;

  if (deviceConnected) {
    const cmdId = crypto.randomUUID();
    const cmdName = COMMAND_NAMES[cmdType];
    const nowSec = Math.floor(Date.now() / 1000);
    const pushed = await stub.pushCommand({
      id: cmdId,
      cmd_type: cmdType,
      cmd_name: cmdName,
      created_at: nowSec,
    });
    c.executionCtx.waitUntil(
      queueCommand(c.env, cmdType, true, cmdId).then(() => stub.invalidateAndBroadcast())
    );
    return c.json({
      ok: true,
      id: cmdId,
      cmdName,
      simulated: false,
      wsDelivered: pushed.delivered,
    });
  }

  const queued = await queueCommand(c.env, cmdType, false);
  if (queued.simulated) {
    c.executionCtx.waitUntil(stub.ensureDemoTicker());
  }
  c.executionCtx.waitUntil(stub.invalidateAndBroadcast());

  return c.json({
    ok: true,
    id: queued.id,
    cmdName: queued.cmdName,
    simulated: queued.simulated,
    wsDelivered: 0,
  });
});

app.post("/alert", async (c) => {
  if (!(await requireDevice(c))) {
    return c.json({ error: "unauthorized_device" }, 401);
  }

  let body: { alert_type?: number; value_c?: number; detail?: string };
  try {
    body = await c.req.json<{ alert_type?: number; value_c?: number; detail?: string }>();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const alertType = (body.alert_type ?? AlertType.FAULT) as AlertTypeValue;
  const val = typeof body.value_c === "number" ? body.value_c : null;
  const stub = getHubStub(c.env);
  const skipPush = await stub.hasForegroundClient();
  const { id } = await insertAlertByType(c.env, alertType, val, body.detail, { skipPush });
  c.executionCtx.waitUntil(stub.invalidateAndBroadcast());
  return c.json({ ok: true, id });
});

app.post("/alerts/ack", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  await c.env.DB.prepare("UPDATE alerts_log SET acknowledged = 1 WHERE unit_id = ?")
    .bind(c.env.UNIT_ID)
    .run();
  c.executionCtx.waitUntil(getHubStub(c.env).invalidateAndBroadcast());
  return c.json({ ok: true });
});

app.delete("/alerts", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  await c.env.DB.prepare("DELETE FROM alerts_log WHERE unit_id = ?")
    .bind(c.env.UNIT_ID)
    .run();
  c.executionCtx.waitUntil(getHubStub(c.env).invalidateAndBroadcast());
  return c.json({ ok: true });
});

app.get("/batches", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const rows = await c.env.DB.prepare("SELECT * FROM batches ORDER BY id DESC").all<BatchRow>();
  const batches: BatchSummary[] = (rows.results ?? []).map((r) => ({
    id: r.id,
    label: r.label,
    status: r.status,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationSec: r.duration_sec,
    startMoisturePct: r.start_moisture_pct,
    finalMoisturePct: r.final_moisture_pct,
    peakTempC: r.peak_temp_c,
    avgTempC: r.avg_temp_c,
    cloudRestCount: r.cloud_rest_count,
    acidityLabel: r.acidity_label,
  }));
  return c.json({ batches });
});

app.get("/batches/:id/history", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const batchId = Number(c.req.param("id"));
  if (!Number.isInteger(batchId) || batchId <= 0) {
    return c.json({ error: "invalid_batch_id" }, 400);
  }
  const rows = await c.env.DB.prepare(
    "SELECT * FROM telemetry_history WHERE batch_id = ? ORDER BY elapsed_sec ASC"
  )
    .bind(batchId)
    .all<TelemetryRow>();

  const points: TelemetryPoint[] = (rows.results ?? []).map((r) => ({
    id: r.id,
    batchId: r.batch_id,
    recordedAt: r.recorded_at,
    elapsedSec: r.elapsed_sec,
    mode: r.mode as DryerModeValue,
    tempC: r.temp_c,
    humidityRh: r.humidity_rh,
    moisturePct: r.moisture_pct,
    gasResOhm: r.gas_res_ohm,
    thermalMaxC: r.thermal_max_c,
  }));
  return c.json({ batchId, points });
});

app.get("/batches/:id/csv", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const batchId = Number(c.req.param("id"));
  if (!Number.isInteger(batchId) || batchId <= 0) {
    return c.json({ error: "invalid_batch_id" }, 400);
  }
  const rows = await c.env.DB.prepare(
    "SELECT * FROM telemetry_history WHERE batch_id = ? ORDER BY elapsed_sec ASC"
  )
    .bind(batchId)
    .all<TelemetryRow>();

  const lines = [
    "elapsed_sec,mode,temp_c,humidity_rh,moisture_pct,acidity,thermal_max_c",
    ...(rows.results ?? []).map((r) => {
      const acidity = getAcidityStatus(r.mode, r.gas_res_ohm);
      return [
        r.elapsed_sec,
        r.mode,
        r.temp_c.toFixed(1),
        r.humidity_rh.toFixed(1),
        r.moisture_pct.toFixed(1),
        acidity,
        r.thermal_max_c.toFixed(1),
      ].join(",");
    }),
  ];

  return new Response(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="arawmatic-batch-${String(batchId).padStart(2, "0")}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});

app.get("/vapid-public-key", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  return c.json({
    publicKey: c.env.VAPID_PUBLIC_KEY ?? null,
    configured: Boolean(c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY),
  });
});

app.post("/push/subscribe", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }

  let body: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const endpoint = body.endpoint?.trim();
  const p256dh = body.keys?.p256dh?.trim();
  const auth = body.keys?.auth?.trim();
  if (!endpoint || !p256dh || !auth) {
    return c.json({ error: "invalid_subscription" }, 400);
  }

  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth`
  )
    .bind(endpoint, p256dh, auth, Math.floor(Date.now() / 1000))
    .run();

  return c.json({ ok: true });
});

app.delete("/push/subscribe", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  let body: { endpoint?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  if (body.endpoint) {
    await c.env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?")
      .bind(body.endpoint)
      .run();
  }
  return c.json({ ok: true });
});

app.post("/push/test", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  let delaySec = 0;
  try {
    const body = await c.req.json<{ delaySec?: number }>();
    if (typeof body?.delaySec === "number" && Number.isFinite(body.delaySec)) {
      delaySec = Math.max(0, Math.min(10, Math.round(body.delaySec)));
    }
  } catch {
    // empty body is valid
  }

  const sendNow = () =>
    recordAndFanOutAlert(
      c.env,
      {
        alertType: AlertType.BATCH_COMPLETE,
        severity: "info",
        titleEn: "Test Alert — Arawmatic #01",
        bodyEn: "Your alerts are working. Hotspot, fault, and finish alerts will arrive here.",
        titleTl: "Test Alert — Arawmatic #01",
        bodyTl: "Gumagana ang iyong alert. Dito darating ang babala sa hotspot, sira, at tapos na batch.",
        valueC: null,
        url: "/#settings",
        tag: `arawmatic-test-${Date.now()}`,
      },
      { skipPush: false }
    );

  if (delaySec > 0) {
    c.executionCtx.waitUntil(
      (async () => {
        await new Promise((resolve) => setTimeout(resolve, delaySec * 1000));
        await sendNow();
        await getHubStub(c.env).invalidateAndBroadcast();
      })()
    );
    return c.json({ ok: true, scheduled: true, delaySec });
  }

  const { id, delivery } = await sendNow();
  c.executionCtx.waitUntil(getHubStub(c.env).invalidateAndBroadcast());
  return c.json({ ok: true, id, delivery });
});

app.get("/settings", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const settings = await getSettings(c.env.DB, c.env.UNIT_ID);
  return c.json({ settings });
});

app.put("/settings", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  let body: Partial<AlertSettings>;
  try {
    body = await c.req.json<Partial<AlertSettings>>();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const current = await getSettings(c.env.DB, c.env.UNIT_ID);
  const pushEnabled = typeof body.pushEnabled === "boolean" ? body.pushEnabled : current.pushEnabled;
  const language: AppLanguage =
    body.language === "tl_en" ? "tl_en" : body.language === "en" ? "en" : current.language;
  const now = Math.floor(Date.now() / 1000);

  await c.env.DB.prepare(
    `INSERT INTO alert_settings (unit_id, push_enabled, email_enabled, backup_email, language, updated_at)
     VALUES (?, ?, 0, '', ?, ?)
     ON CONFLICT(unit_id) DO UPDATE SET
       push_enabled = excluded.push_enabled,
       language = excluded.language,
       updated_at = excluded.updated_at`
  )
    .bind(c.env.UNIT_ID, pushEnabled ? 1 : 0, language, now)
    .run();

  c.executionCtx.waitUntil(getHubStub(c.env).invalidateAndBroadcast());
  return c.json({
    ok: true,
    settings: { pushEnabled, language, updatedAt: now },
  });
});

app.post("/demo/verify-pin", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const expectedPin = c.env.DEMO_PIN;
  if (!expectedPin || !c.env.PAIRING_TOKEN) {
    return c.json({ error: "demo_pin_not_configured" }, 500);
  }

  let body: { pin?: string };
  try {
    body = await c.req.json<{ pin?: string }>();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const provided = (body.pin ?? "").trim();
  const ok = await timingSafeEqualString(expectedPin, provided);
  if (!ok) {
    logJson("demo_pin_rejected", { unitId: c.env.UNIT_ID });
    return c.json({ error: "invalid_demo_pin" }, 401);
  }

  const demoToken = await signScopedToken(c.env.PAIRING_TOKEN, "demo", c.env.UNIT_ID, 4 * 3600);
  logJson("demo_unlocked", { unitId: c.env.UNIT_ID });
  return c.json({ ok: true, unlocked: true, demoToken });
});

app.post("/demo/trigger", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const demoHeader = c.req.header("X-Demo-Token");
  const claims = await verifyScopedToken(c.env.PAIRING_TOKEN ?? "", demoHeader, "demo");
  if (!claims || claims.unitId !== c.env.UNIT_ID) {
    return c.json({ error: "demo_locked" }, 403);
  }

  let body: { scenario?: DemoScenario };
  try {
    body = await c.req.json<{ scenario?: DemoScenario }>();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const allowed: DemoScenario[] = [
    "idle",
    "preflight",
    "sun_baking",
    "hotspot",
    "aeration",
    "complete",
    "cooldown",
    "fault",
    "recovery",
    "offline",
    "exit",
  ];
  const scenario = body.scenario;
  if (!scenario || !allowed.includes(scenario)) {
    return c.json({ error: "invalid_scenario" }, 400);
  }

  const stub = getHubStub(c.env);
  const { devices } = await stub.getConnectionCounts();
  const deviceConnected = devices > 0;
  const arg0 = DEMO_SCENARIO_ARGS[scenario];
  const nowSec = Math.floor(Date.now() / 1000);

  let wsDelivered = 0;
  if (deviceConnected) {
    const pushed = await stub.pushCommand({
      id: crypto.randomUUID(),
      cmd_type: CommandType.DEMO_EVENT,
      cmd_name: COMMAND_NAMES[CommandType.DEMO_EVENT],
      arg0,
      arg1: 0,
      created_at: nowSec,
    });
    wsDelivered = pushed.delivered;
  }

  const current = await c.env.DB.prepare("SELECT batch_id FROM device_state WHERE unit_id = ?")
    .bind(c.env.UNIT_ID)
    .first<{ batch_id: number }>();
  const s = buildDemoScenario(scenario, current?.batch_id ?? 5);
  const updatedAt = nowSec + s.updatedAtOffsetSec;

  await c.env.DB.prepare(
    `INSERT INTO device_state (
      unit_id, mode, actuator_bits, fault_flags, batch_id, resting_cycles,
      elapsed_sec, remaining_sec, temp_c, humidity_rh, gas_res_ohm, moisture_pct,
      thermal_min_c, thermal_avg_c, thermal_max_c, thermal_grid_json,
      preflight_mask, is_demo, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
    ON CONFLICT(unit_id) DO UPDATE SET
      mode = excluded.mode,
      actuator_bits = excluded.actuator_bits,
      fault_flags = excluded.fault_flags,
      batch_id = excluded.batch_id,
      resting_cycles = excluded.resting_cycles,
      elapsed_sec = excluded.elapsed_sec,
      remaining_sec = excluded.remaining_sec,
      temp_c = excluded.temp_c,
      humidity_rh = excluded.humidity_rh,
      gas_res_ohm = excluded.gas_res_ohm,
      moisture_pct = excluded.moisture_pct,
      thermal_min_c = excluded.thermal_min_c,
      thermal_avg_c = excluded.thermal_avg_c,
      thermal_max_c = excluded.thermal_max_c,
      thermal_grid_json = NULL,
      preflight_mask = excluded.preflight_mask,
      is_demo = excluded.is_demo,
      updated_at = excluded.updated_at`
  )
    .bind(
      c.env.UNIT_ID,
      s.mode,
      s.actuatorBits,
      s.faultFlags,
      s.batchId,
      s.restingCycles,
      s.elapsedSec,
      s.remainingSec,
      s.tempC,
      s.humidityRh,
      s.gasResOhm,
      s.moisturePct,
      s.thermalMinC,
      s.thermalAvgC,
      s.thermalMaxC,
      s.preflightMask,
      s.isDemo,
      updatedAt
    )
    .run();

  // When a live HMI is connected, let the HMI emit the transition alert once to avoid duplicates.
  if (s.alert && !deviceConnected) {
    const alertPayload = s.alert;
    c.executionCtx.waitUntil(
      (async () => {
        const skipPush = await stub.hasForegroundClient();
        await recordAndFanOutAlert(c.env, alertPayload, { skipPush });
      })()
    );
  }
  await stub.setStandaloneDemo(!deviceConnected && scenario !== "offline" && scenario !== "exit");
  c.executionCtx.waitUntil(stub.invalidateAndBroadcast());
  if (!deviceConnected && scenario !== "offline" && scenario !== "exit") {
    c.executionCtx.waitUntil(stub.ensureDemoTicker());
  }

  logJson("demo_scenario_applied", { scenario, mode: s.mode, deviceConnected, wsDelivered });
  return c.json({ ok: true, scenario, mode: s.mode, deviceConnected, wsDelivered });
});

app.onError((err, c) => {
  logErr("unhandled_api_error", err);
  return c.json({ error: "internal_server_error" }, 500);
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
