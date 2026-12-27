import { Hono } from "hono";
import {
  AlertType,
  COMMAND_NAMES,
  CommandType,
  DryerMode,
  generateThermalGrid,
  getAcidityStatus,
  type AlertLogItem,
  type AlertSettings,
  type AlertTypeValue,
  type AppLanguage,
  type BatchSummary,
  type CommandTypeValue,
  type DemoScenario,
  type DeviceStatePayload,
  type DryerModeValue,
  type PendingCommand,
  type TelemetryPoint,
} from "../shared/types";
import { buildDemoScenario, buildScenarioGrid } from "./demo";
import { isEmailProviderConfigured, sendBackupEmail } from "./email";
import {
  extractBearer,
  signScopedToken,
  timingSafeEqualString,
  verifyScopedToken,
  type WorkerRuntimeEnv,
} from "./security";
import { sendWebPushBroadcast } from "./webpush";

type AppEnv = {
  Bindings: WorkerRuntimeEnv;
};

interface DeviceStateRow {
  unit_id: string;
  mode: number;
  actuator_bits: number;
  fault_flags: number;
  batch_id: number;
  resting_cycles: number;
  elapsed_sec: number;
  remaining_sec: number;
  temp_c: number;
  humidity_rh: number;
  gas_res_ohm: number;
  moisture_pct: number;
  thermal_min_c: number;
  thermal_avg_c: number;
  thermal_max_c: number;
  thermal_grid_json: string | null;
  preflight_mask: number;
  is_demo: number;
  updated_at: number;
}

interface AlertSettingsRow {
  unit_id: string;
  push_enabled: number;
  email_enabled: number;
  backup_email: string;
  language: string;
  updated_at: number;
}

interface AlertLogRow {
  id: string;
  unit_id: string;
  alert_type: number;
  severity: "danger" | "warn" | "ok" | "info";
  title_en: string;
  body_en: string;
  title_tl: string;
  body_tl: string;
  value_c: number | null;
  acknowledged: number;
  created_at: number;
}

interface CommandRow {
  id: string;
  cmd_type: number;
  cmd_name: string;
  created_at: number;
}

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

function logJson(event: string, data: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ event, ...data }));
}

function logErr(event: string, err: unknown): void {
  console.error(
    JSON.stringify({
      event,
      error: err instanceof Error ? err.message : String(err),
    })
  );
}

async function getSettings(db: D1Database, unitId: string): Promise<AlertSettings> {
  const row = await db
    .prepare(
      "SELECT unit_id, push_enabled, email_enabled, backup_email, language, updated_at FROM alert_settings WHERE unit_id = ?"
    )
    .bind(unitId)
    .first<AlertSettingsRow>();

  if (!row) {
    return {
      pushEnabled: true,
      emailEnabled: false,
      backupEmail: "",
      language: "en",
      updatedAt: Math.floor(Date.now() / 1000),
    };
  }

  return {
    pushEnabled: row.push_enabled === 1,
    emailEnabled: row.email_enabled === 1,
    backupEmail: row.backup_email,
    language: row.language === "tl_en" ? "tl_en" : "en",
    updatedAt: row.updated_at,
  };
}

async function fanOutAlert(
  env: WorkerRuntimeEnv,
  alert: {
    alertType: AlertTypeValue;
    severity: "danger" | "warn" | "ok" | "info";
    titleEn: string;
    bodyEn: string;
    titleTl: string;
    bodyTl: string;
    valueC: number | null;
    url: string;
    tag: string;
  }
) {
  const settings = await getSettings(env.DB, env.UNIT_ID);
  const title = settings.language === "tl_en" ? alert.titleTl : alert.titleEn;
  const body = settings.language === "tl_en" ? alert.bodyTl : alert.bodyEn;

  const pushResult = settings.pushEnabled
    ? await sendWebPushBroadcast(
        env.DB,
        env.VAPID_PUBLIC_KEY,
        env.VAPID_PRIVATE_KEY,
        env.VAPID_SUBJECT,
        {
          title,
          body,
          tag: alert.tag,
          url: alert.url,
          severity: alert.severity,
        }
      )
    : { attempted: 0, delivered: 0, removedExpired: 0, errors: ["push_disabled"] };

  const emailResult =
    settings.emailEnabled && settings.backupEmail
      ? await sendBackupEmail(
          env,
          settings.backupEmail,
          `[Arawmatic] ${title}`,
          `${body}\n\nUnit: ${env.UNIT_NAME} (${env.FARM_NAME})`
        )
      : { sent: false, reason: settings.emailEnabled ? "no_email_saved" : "email_disabled" };

  logJson("alert_fanout", {
    alertType: alert.alertType,
    pushDelivered: pushResult.delivered,
    pushAttempted: pushResult.attempted,
    emailSent: emailResult.sent,
    emailReason: emailResult.reason,
  });

  return { pushResult, emailResult };
}

async function insertAndFanOutAlert(
  env: WorkerRuntimeEnv,
  alert: {
    alertType: AlertTypeValue;
    severity: "danger" | "warn" | "ok" | "info";
    titleEn: string;
    bodyEn: string;
    titleTl: string;
    bodyTl: string;
    valueC: number | null;
    url?: string;
    tag?: string;
  }
) {
  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);

  await env.DB.prepare(
    `INSERT INTO alerts_log (id, unit_id, alert_type, severity, title_en, body_en, title_tl, body_tl, value_c, acknowledged, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  )
    .bind(
      id,
      env.UNIT_ID,
      alert.alertType,
      alert.severity,
      alert.titleEn,
      alert.bodyEn,
      alert.titleTl,
      alert.bodyTl,
      alert.valueC,
      now
    )
    .run();

  const delivery = await fanOutAlert(env, {
    ...alert,
    url: alert.url ?? (alert.alertType === AlertType.HOTSPOT ? "/#thermal" : "/#live"),
    tag: alert.tag ?? `arawmatic-${alert.alertType}`,
  });

  return { id, delivery };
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

  // 90-day stateless client session token signed with PAIRING_TOKEN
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

  const now = Math.floor(Date.now() / 1000);
  const offlineTimeout = Number(c.env.OFFLINE_TIMEOUT_SEC || "90");

  const [stateRow, pendingCmdRow, settings, alertRows, unreadRow] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM device_state WHERE unit_id = ?")
      .bind(c.env.UNIT_ID)
      .first<DeviceStateRow>(),
    c.env.DB.prepare(
      "SELECT id, cmd_type, cmd_name, created_at FROM command_queue WHERE unit_id = ? AND status = 'pending' ORDER BY created_at ASC LIMIT 1"
    )
      .bind(c.env.UNIT_ID)
      .first<CommandRow>(),
    getSettings(c.env.DB, c.env.UNIT_ID),
    c.env.DB.prepare(
      "SELECT * FROM alerts_log WHERE unit_id = ? ORDER BY created_at DESC LIMIT 20"
    )
      .bind(c.env.UNIT_ID)
      .all<AlertLogRow>(),
    c.env.DB.prepare(
      "SELECT COUNT(*) as cnt FROM alerts_log WHERE unit_id = ? AND acknowledged = 0"
    )
      .bind(c.env.UNIT_ID)
      .first<{ cnt: number }>(),
  ]);

  let current: DeviceStateRow = stateRow ?? {
    unit_id: c.env.UNIT_ID,
    mode: DryerMode.IDLE,
    actuator_bits: 0,
    fault_flags: 0,
    batch_id: 5,
    resting_cycles: 0,
    elapsed_sec: 0,
    remaining_sec: 0,
    temp_c: 29.4,
    humidity_rh: 62.0,
    gas_res_ohm: 42000,
    moisture_pct: 62.0,
    thermal_min_c: 27.2,
    thermal_avg_c: 28.9,
    thermal_max_c: 30.4,
    thermal_grid_json: null,
    preflight_mask: 15,
    is_demo: 0,
    updated_at: now,
  };

  // Auto-advance demo pre-flight to sun-baking after 5s so Ms. Lea sees live transition
  if (current.is_demo === 1 && current.mode === DryerMode.PREFLIGHT && now - current.updated_at >= 5) {
    const active = buildDemoScenario("sun_baking", current.batch_id);
    const gridJson = buildScenarioGrid(active);
    await c.env.DB.prepare(
      `UPDATE device_state SET mode = ?, actuator_bits = ?, fault_flags = ?, resting_cycles = ?,
       elapsed_sec = ?, remaining_sec = ?, temp_c = ?, humidity_rh = ?, gas_res_ohm = ?, moisture_pct = ?,
       thermal_min_c = ?, thermal_avg_c = ?, thermal_max_c = ?, thermal_grid_json = ?, updated_at = ?
       WHERE unit_id = ?`
    )
      .bind(
        active.mode,
        active.actuatorBits,
        active.faultFlags,
        active.restingCycles,
        active.elapsedSec,
        active.remainingSec,
        active.tempC,
        active.humidityRh,
        active.gasResOhm,
        active.moisturePct,
        active.thermalMinC,
        active.thermalAvgC,
        active.thermalMaxC,
        gridJson,
        now,
        c.env.UNIT_ID
      )
      .run();

    current = {
      ...current,
      mode: active.mode,
      actuator_bits: active.actuatorBits,
      fault_flags: active.faultFlags,
      resting_cycles: active.restingCycles,
      elapsed_sec: active.elapsedSec,
      remaining_sec: active.remainingSec,
      temp_c: active.tempC,
      humidity_rh: active.humidityRh,
      gas_res_ohm: active.gasResOhm,
      moisture_pct: active.moisturePct,
      thermal_min_c: active.thermalMinC,
      thermal_avg_c: active.thermalAvgC,
      thermal_max_c: active.thermalMaxC,
      thermal_grid_json: gridJson,
      updated_at: now,
    };
  }

  let thermalGrid: number[];
  if (current.thermal_grid_json) {
    try {
      const parsed = JSON.parse(current.thermal_grid_json) as unknown;
      thermalGrid =
        Array.isArray(parsed) && parsed.length === 768
          ? (parsed as number[])
          : generateThermalGrid(
              current.mode,
              current.thermal_min_c,
              current.thermal_avg_c,
              current.thermal_max_c
            );
    } catch {
      thermalGrid = generateThermalGrid(
        current.mode,
        current.thermal_min_c,
        current.thermal_avg_c,
        current.thermal_max_c
      );
    }
  } else {
    thermalGrid = generateThermalGrid(
      current.mode,
      current.thermal_min_c,
      current.thermal_avg_c,
      current.thermal_max_c
    );
  }

  const lastSeenSec = Math.max(0, now - current.updated_at);
  const offline = lastSeenSec > offlineTimeout;

  const alerts: AlertLogItem[] = (alertRows.results ?? []).map((r) => ({
    id: r.id,
    alertType: r.alert_type as AlertTypeValue,
    severity: r.severity,
    titleEn: r.title_en,
    bodyEn: r.body_en,
    titleTl: r.title_tl,
    bodyTl: r.body_tl,
    valueC: r.value_c,
    acknowledged: r.acknowledged === 1,
    createdAt: r.created_at,
  }));

  const pendingCommand: PendingCommand | null = pendingCmdRow
    ? {
        id: pendingCmdRow.id,
        cmdType: pendingCmdRow.cmd_type as CommandTypeValue,
        cmdName: pendingCmdRow.cmd_name,
        createdAt: pendingCmdRow.created_at,
      }
    : null;

  const payload: DeviceStatePayload = {
    unitId: current.unit_id,
    unitName: c.env.UNIT_NAME,
    farmName: c.env.FARM_NAME,
    mode: current.mode as DryerModeValue,
    actuatorBits: current.actuator_bits,
    faultFlags: current.fault_flags,
    batchId: current.batch_id,
    restingCycles: current.resting_cycles,
    elapsedSec: current.elapsed_sec,
    remainingSec: current.remaining_sec,
    tempC: current.temp_c,
    humidityRh: current.humidity_rh,
    gasResOhm: current.gas_res_ohm,
    moisturePct: current.moisture_pct,
    thermalMinC: current.thermal_min_c,
    thermalAvgC: current.thermal_avg_c,
    thermalMaxC: current.thermal_max_c,
    thermalGrid,
    preflightMask: current.preflight_mask,
    isDemo: current.is_demo === 1,
    offline,
    lastSeenSec,
    updatedAt: current.updated_at,
    pendingCommand,
    settings,
    emailProviderConfigured: isEmailProviderConfigured(c.env),
    unreadAlertCount: unreadRow?.cnt ?? 0,
    alerts,
    serverTime: now,
  };

  return c.json(payload);
});

interface TelemetryIngestBody {
  mode: number;
  actuator_bits?: number;
  fault_flags?: number;
  batch_id?: number;
  resting_cycles?: number;
  elapsed_sec?: number;
  remaining_sec?: number;
  temp_c: number;
  humidity_rh: number;
  gas_res_ohm?: number;
  moisture_pct: number;
  thermal_min_c?: number;
  thermal_avg_c?: number;
  thermal_max_c?: number;
  thermal_grid?: number[];
  preflight_mask?: number;
  ack_command_id?: string;
}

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

  const now = Math.floor(Date.now() / 1000);
  const thermalGridJson =
    Array.isArray(body.thermal_grid) && body.thermal_grid.length === 768
      ? JSON.stringify(body.thermal_grid)
      : null;

  await c.env.DB.prepare(
    `INSERT INTO device_state (
      unit_id, mode, actuator_bits, fault_flags, batch_id, resting_cycles,
      elapsed_sec, remaining_sec, temp_c, humidity_rh, gas_res_ohm, moisture_pct,
      thermal_min_c, thermal_avg_c, thermal_max_c, thermal_grid_json,
      preflight_mask, is_demo, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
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
      thermal_grid_json = COALESCE(excluded.thermal_grid_json, device_state.thermal_grid_json),
      preflight_mask = excluded.preflight_mask,
      is_demo = 0,
      updated_at = excluded.updated_at`
  )
    .bind(
      c.env.UNIT_ID,
      body.mode,
      body.actuator_bits ?? 0,
      body.fault_flags ?? 0,
      body.batch_id ?? 5,
      body.resting_cycles ?? 0,
      body.elapsed_sec ?? 0,
      body.remaining_sec ?? 0,
      body.temp_c,
      body.humidity_rh ?? 0,
      body.gas_res_ohm ?? 40000,
      body.moisture_pct ?? 0,
      body.thermal_min_c ?? body.temp_c - 2,
      body.thermal_avg_c ?? body.temp_c,
      body.thermal_max_c ?? body.temp_c + 1,
      thermalGridJson,
      body.preflight_mask ?? 15,
      now
    )
    .run();

  if (body.ack_command_id) {
    await c.env.DB.prepare(
      "UPDATE command_queue SET status = 'acked', acked_at = ? WHERE id = ? AND unit_id = ?"
    )
      .bind(now, body.ack_command_id, c.env.UNIT_ID)
      .run();
  }

  // Record history point during active drying states (downsampled >= 60s apart)
  if (
    body.mode === DryerMode.SUN_BAKING ||
    body.mode === DryerMode.CLOUD_REST ||
    body.mode === DryerMode.AERATION ||
    body.mode === DryerMode.COMPLETE
  ) {
    const batchId = body.batch_id ?? 5;
    const latest = await c.env.DB.prepare(
      "SELECT recorded_at FROM telemetry_history WHERE batch_id = ? ORDER BY recorded_at DESC LIMIT 1"
    )
      .bind(batchId)
      .first<{ recorded_at: number }>();

    if (!latest || now - latest.recorded_at >= 60) {
      await c.env.DB.prepare(
        `INSERT INTO telemetry_history (batch_id, recorded_at, elapsed_sec, mode, temp_c, humidity_rh, moisture_pct, gas_res_ohm, thermal_max_c)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          batchId,
          now,
          body.elapsed_sec ?? 0,
          body.mode,
          body.temp_c,
          body.humidity_rh ?? 0,
          body.moisture_pct ?? 0,
          body.gas_res_ohm ?? 40000,
          body.thermal_max_c ?? body.temp_c
        )
        .run();
    }
  }

  const nextCmd = await c.env.DB.prepare(
    "SELECT id, cmd_type, cmd_name, created_at FROM command_queue WHERE unit_id = ? AND status = 'pending' ORDER BY created_at ASC LIMIT 1"
  )
    .bind(c.env.UNIT_ID)
    .first<CommandRow>();

  return c.json({
    ok: true,
    server_time: now,
    command: nextCmd
      ? {
          id: nextCmd.id,
          cmd_type: nextCmd.cmd_type,
          cmd_name: nextCmd.cmd_name,
          created_at: nextCmd.created_at,
        }
      : null,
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

  const now = Math.floor(Date.now() / 1000);
  const cmdId = crypto.randomUUID();
  const cmdName = COMMAND_NAMES[cmdType];

  await c.env.DB.prepare(
    `INSERT INTO command_queue (id, unit_id, cmd_type, cmd_name, status, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?)`
  )
    .bind(cmdId, c.env.UNIT_ID, cmdType, cmdName, now)
    .run();

  // If unit is currently in Demo Mode, apply immediate transition for responsive live testing
  const current = await c.env.DB.prepare(
    "SELECT batch_id, is_demo FROM device_state WHERE unit_id = ?"
  )
    .bind(c.env.UNIT_ID)
    .first<{ batch_id: number; is_demo: number }>();

  let simulated = false;
  if (current?.is_demo === 1) {
    let nextScenario: DemoScenario | null = null;
    if (cmdType === CommandType.START_BATCH || cmdType === CommandType.RETRY_CHECK) {
      nextScenario = "preflight";
    } else if (cmdType === CommandType.STOP_BATCH) {
      nextScenario = "cooldown";
    } else if (cmdType === CommandType.RESUME_BATCH) {
      nextScenario = "sun_baking";
    } else if (cmdType === CommandType.DISCARD_BATCH) {
      nextScenario = "idle";
    }

    if (nextScenario) {
      simulated = true;
      const s = buildDemoScenario(nextScenario, current.batch_id);
      const gridJson = buildScenarioGrid(s);
      await c.env.DB.prepare(
        `UPDATE device_state SET mode = ?, actuator_bits = ?, fault_flags = ?, resting_cycles = ?,
         elapsed_sec = ?, remaining_sec = ?, temp_c = ?, humidity_rh = ?, gas_res_ohm = ?, moisture_pct = ?,
         thermal_min_c = ?, thermal_avg_c = ?, thermal_max_c = ?, thermal_grid_json = ?,
         preflight_mask = ?, updated_at = ? WHERE unit_id = ?`
      )
        .bind(
          s.mode,
          s.actuatorBits,
          s.faultFlags,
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
          gridJson,
          s.preflightMask,
          now,
          c.env.UNIT_ID
        )
        .run();

      await c.env.DB.prepare(
        "UPDATE command_queue SET status = 'acked', acked_at = ? WHERE id = ?"
      )
        .bind(now, cmdId)
        .run();
    }
  }

  logJson("command_queued", { cmdId, cmdName, simulated });
  return c.json({ ok: true, id: cmdId, cmdName, simulated });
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

  let alertContent: {
    alertType: AlertTypeValue;
    severity: "danger" | "warn" | "ok" | "info";
    titleEn: string;
    bodyEn: string;
    titleTl: string;
    bodyTl: string;
    valueC: number | null;
  };

  if (alertType === AlertType.HOTSPOT) {
    const tempText = val !== null ? `${val.toFixed(1)}°C` : "40.0°C+";
    alertContent = {
      alertType,
      severity: "danger",
      titleEn: `Hotspot Detected — ${tempText}`,
      bodyEn: "Heater and UV paused automatically. Cooling fan active for safety.",
      titleTl: `May Hotspot — ${tempText}`,
      bodyTl: "Awtomatikong pinatay ang heater at UV. Umaandar ang fan para lumamig.",
      valueC: val,
    };
  } else if (alertType === AlertType.BATCH_COMPLETE) {
    alertContent = {
      alertType,
      severity: "ok",
      titleEn: "Batch Drying Complete",
      bodyEn: body.detail || "Target moisture reached. Beans are ready to unload.",
      titleTl: "Tapos na ang Pagpatuyo",
      bodyTl: "Naabot na ang target na moisture. Puwede nang hanguin ang cacao.",
      valueC: val,
    };
  } else {
    alertContent = {
      alertType: AlertType.FAULT,
      severity: "danger",
      titleEn: "Dryer Safety Fault",
      bodyEn: body.detail || "A sensor or safety check failed. Heaters locked off.",
      titleTl: "May Sira o Babala sa Dryer",
      bodyTl: body.detail || "May nag-fail na sensor check. Naka-lock ang heater para ligtas.",
      valueC: val,
    };
  }

  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await c.env.DB.prepare(
    `INSERT INTO alerts_log (id, unit_id, alert_type, severity, title_en, body_en, title_tl, body_tl, value_c, acknowledged, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  )
    .bind(
      id,
      c.env.UNIT_ID,
      alertContent.alertType,
      alertContent.severity,
      alertContent.titleEn,
      alertContent.bodyEn,
      alertContent.titleTl,
      alertContent.bodyTl,
      alertContent.valueC,
      now
    )
    .run();

  c.executionCtx.waitUntil(
    fanOutAlert(c.env, {
      ...alertContent,
      url: alertType === AlertType.HOTSPOT ? "/#thermal" : "/#live",
      tag: `arawmatic-${alertType}`,
    })
  );

  return c.json({ ok: true, id });
});

app.post("/alerts/ack", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  await c.env.DB.prepare("UPDATE alerts_log SET acknowledged = 1 WHERE unit_id = ?")
    .bind(c.env.UNIT_ID)
    .run();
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
  const { id, delivery } = await insertAndFanOutAlert(c.env, {
    alertType: AlertType.BATCH_COMPLETE,
    severity: "info",
    titleEn: "Test Alert — Arawmatic #01",
    bodyEn: "Your alerts are working. Hotspot, fault, and finish alerts will arrive here.",
    titleTl: "Test Alert — Arawmatic #01",
    bodyTl: "Gumagana ang iyong alert. Dito darating ang babala sa hotspot, sira, at tapos na batch.",
    valueC: null,
    url: "/#settings",
    tag: "arawmatic-test",
  });
  return c.json({ ok: true, id, delivery });
});

app.get("/settings", async (c) => {
  if (!(await requireClient(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const settings = await getSettings(c.env.DB, c.env.UNIT_ID);
  return c.json({
    settings,
    emailProviderConfigured: isEmailProviderConfigured(c.env),
  });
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
  const emailEnabled =
    typeof body.emailEnabled === "boolean" ? body.emailEnabled : current.emailEnabled;
  const backupEmail =
    typeof body.backupEmail === "string" ? body.backupEmail.trim() : current.backupEmail;
  const language: AppLanguage =
    body.language === "tl_en" ? "tl_en" : body.language === "en" ? "en" : current.language;
  const now = Math.floor(Date.now() / 1000);

  await c.env.DB.prepare(
    `INSERT INTO alert_settings (unit_id, push_enabled, email_enabled, backup_email, language, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(unit_id) DO UPDATE SET
       push_enabled = excluded.push_enabled,
       email_enabled = excluded.email_enabled,
       backup_email = excluded.backup_email,
       language = excluded.language,
       updated_at = excluded.updated_at`
  )
    .bind(c.env.UNIT_ID, pushEnabled ? 1 : 0, emailEnabled ? 1 : 0, backupEmail, language, now)
    .run();

  return c.json({
    ok: true,
    settings: { pushEnabled, emailEnabled, backupEmail, language, updatedAt: now },
    emailProviderConfigured: isEmailProviderConfigured(c.env),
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

  const current = await c.env.DB.prepare("SELECT batch_id FROM device_state WHERE unit_id = ?")
    .bind(c.env.UNIT_ID)
    .first<{ batch_id: number }>();
  const s = buildDemoScenario(scenario, current?.batch_id ?? 5);
  const gridJson = buildScenarioGrid(s);
  const updatedAt = Math.floor(Date.now() / 1000) + s.updatedAtOffsetSec;

  await c.env.DB.prepare(
    `INSERT INTO device_state (
      unit_id, mode, actuator_bits, fault_flags, batch_id, resting_cycles,
      elapsed_sec, remaining_sec, temp_c, humidity_rh, gas_res_ohm, moisture_pct,
      thermal_min_c, thermal_avg_c, thermal_max_c, thermal_grid_json,
      preflight_mask, is_demo, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      thermal_grid_json = excluded.thermal_grid_json,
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
      gridJson,
      s.preflightMask,
      s.isDemo,
      updatedAt
    )
    .run();

  if (s.alert) {
    c.executionCtx.waitUntil(insertAndFanOutAlert(c.env, s.alert));
  }

  logJson("demo_scenario_applied", { scenario, mode: s.mode });
  return c.json({ ok: true, scenario, mode: s.mode });
});

app.onError((err, c) => {
  logErr("unhandled_api_error", err);
  return c.json({ error: "internal_server_error" }, 500);
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
