// Shared D1 & alerting service layer used by both Hono REST routes and DryerHub Durable Object.
import {
  AlertType,
  COMMAND_NAMES,
  CommandType,
  DryerMode,
  PREFLIGHT_ALL_MASK,
  generateThermalGrid,
  type AlertLogItem,
  type AlertSettings,
  type AlertTypeValue,
  type CommandTypeValue,
  type DemoScenario,
  type DeviceStatePayload,
  type DryerModeValue,
  type PendingCommand,
} from "../shared/types";
import { buildDemoScenario, buildScenarioGrid } from "./demo";
import { isEmailProviderConfigured, sendBackupEmail } from "./email";
import type { WorkerRuntimeEnv } from "./security";
import { sendWebPushBroadcast } from "./webpush";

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

export interface TelemetryIngestBody {
  mode: number;
  actuator_bits?: number;
  fault_flags?: number;
  batch_id?: number;
  resting_cycles?: number;
  elapsed_sec?: number;
  remaining_sec?: number;
  temp_c: number;
  humidity_rh?: number;
  gas_res_ohm?: number;
  moisture_pct?: number;
  thermal_min_c?: number;
  thermal_avg_c?: number;
  thermal_max_c?: number;
  thermal_grid?: number[];
  preflight_mask?: number;
  is_demo?: number | boolean;
  ack_command_id?: string;
}

export function logJson(event: string, data: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ event, ...data }));
}

export function logErr(event: string, err: unknown): void {
  console.error(
    JSON.stringify({
      event,
      error: err instanceof Error ? err.message : String(err),
    })
  );
}

export async function getSettings(db: D1Database, unitId: string): Promise<AlertSettings> {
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

export async function fanOutAlert(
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

export async function recordAndFanOutAlert(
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
    tag: alert.tag ?? `arawmatic-${alert.alertType}-${now}`,
  });

  return { id, delivery };
}

export async function insertAlertByType(
  env: WorkerRuntimeEnv,
  alertType: AlertTypeValue,
  valueC: number | null,
  detail?: string
) {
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
    const tempText = valueC !== null ? `${valueC.toFixed(1)}°C` : "40.0°C+";
    alertContent = {
      alertType,
      severity: "danger",
      titleEn: `Hotspot Detected — ${tempText}`,
      bodyEn: "Heater and UV paused automatically. Cooling fan active for safety.",
      titleTl: `May Hotspot — ${tempText}`,
      bodyTl: "Awtomatikong pinatay ang heater at UV. Umaandar ang fan para lumamig.",
      valueC,
    };
  } else if (alertType === AlertType.BATCH_COMPLETE) {
    alertContent = {
      alertType,
      severity: "ok",
      titleEn: "Batch Drying Complete",
      bodyEn: detail || "Target moisture reached. Beans are ready to unload.",
      titleTl: "Tapos na ang Pagpatuyo",
      bodyTl: "Naabot na ang target na moisture. Puwede nang hanguin ang cacao.",
      valueC,
    };
  } else {
    alertContent = {
      alertType: AlertType.FAULT,
      severity: "danger",
      titleEn: "Dryer Safety Fault",
      bodyEn: detail || "A sensor or safety check failed. Heaters locked off.",
      titleTl: "May Sira o Babala sa Dryer",
      bodyTl: detail || "May nag-fail na sensor check. Naka-lock ang heater para ligtas.",
      valueC,
    };
  }

  return recordAndFanOutAlert(env, alertContent);
}

export async function buildDeviceStatePayload(
  env: WorkerRuntimeEnv,
  deviceConnected = false
): Promise<DeviceStatePayload> {
  const now = Math.floor(Date.now() / 1000);
  const offlineTimeout = Number(env.OFFLINE_TIMEOUT_SEC || "12");

  const [stateRow, pendingCmdRow, settings, alertRows, unreadRow] = await Promise.all([
    env.DB.prepare("SELECT * FROM device_state WHERE unit_id = ?")
      .bind(env.UNIT_ID)
      .first<DeviceStateRow>(),
    env.DB.prepare(
      "SELECT id, cmd_type, cmd_name, created_at FROM command_queue WHERE unit_id = ? AND status = 'pending' ORDER BY created_at ASC LIMIT 1"
    )
      .bind(env.UNIT_ID)
      .first<CommandRow>(),
    getSettings(env.DB, env.UNIT_ID),
    env.DB.prepare(
      "SELECT * FROM alerts_log WHERE unit_id = ? ORDER BY created_at DESC LIMIT 20"
    )
      .bind(env.UNIT_ID)
      .all<AlertLogRow>(),
    env.DB.prepare(
      "SELECT COUNT(*) as cnt FROM alerts_log WHERE unit_id = ? AND acknowledged = 0"
    )
      .bind(env.UNIT_ID)
      .first<{ cnt: number }>(),
  ]);

  let current: DeviceStateRow = stateRow ?? {
    unit_id: env.UNIT_ID,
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
    preflight_mask: PREFLIGHT_ALL_MASK,
    is_demo: 0,
    updated_at: now,
  };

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

  return {
    unitId: current.unit_id,
    unitName: env.UNIT_NAME,
    farmName: env.FARM_NAME,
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
    deviceConnected,
    offlineTimeoutSec: offlineTimeout,
    lastSeenSec,
    updatedAt: current.updated_at,
    pendingCommand,
    settings,
    emailProviderConfigured: isEmailProviderConfigured(env),
    unreadAlertCount: unreadRow?.cnt ?? 0,
    alerts,
    serverTime: now,
  };
}

export async function ackCommand(env: WorkerRuntimeEnv, cmdId: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    "UPDATE command_queue SET status = 'acked', acked_at = ? WHERE id = ? AND unit_id = ?"
  )
    .bind(now, cmdId, env.UNIT_ID)
    .run();
}

export async function ingestTelemetry(env: WorkerRuntimeEnv, body: TelemetryIngestBody) {
  const now = Math.floor(Date.now() / 1000);
  const thermalGridJson =
    Array.isArray(body.thermal_grid) && body.thermal_grid.length === 768
      ? JSON.stringify(body.thermal_grid)
      : null;
  const isDemoInt = body.is_demo === true || body.is_demo === 1 ? 1 : 0;
  const preflightMask =
    typeof body.preflight_mask === "number" ? body.preflight_mask & PREFLIGHT_ALL_MASK : PREFLIGHT_ALL_MASK;

  await env.DB.prepare(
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
      thermal_grid_json = CASE
        WHEN excluded.thermal_grid_json IS NOT NULL THEN excluded.thermal_grid_json
        WHEN device_state.mode = excluded.mode THEN device_state.thermal_grid_json
        ELSE NULL
      END,
      preflight_mask = excluded.preflight_mask,
      is_demo = excluded.is_demo,
      updated_at = excluded.updated_at`
  )
    .bind(
      env.UNIT_ID,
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
      preflightMask,
      isDemoInt,
      now
    )
    .run();

  if (body.ack_command_id) {
    await ackCommand(env, body.ack_command_id);
  }

  if (
    body.mode === DryerMode.SUN_BAKING ||
    body.mode === DryerMode.CLOUD_REST ||
    body.mode === DryerMode.AERATION ||
    body.mode === DryerMode.COMPLETE
  ) {
    const batchId = body.batch_id ?? 5;
    const latest = await env.DB.prepare(
      "SELECT recorded_at FROM telemetry_history WHERE batch_id = ? ORDER BY recorded_at DESC LIMIT 1"
    )
      .bind(batchId)
      .first<{ recorded_at: number }>();

    if (!latest || now - latest.recorded_at >= 60) {
      await env.DB.prepare(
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

  const nextCmd = await env.DB.prepare(
    "SELECT id, cmd_type, cmd_name, created_at FROM command_queue WHERE unit_id = ? AND status = 'pending' ORDER BY created_at ASC LIMIT 1"
  )
    .bind(env.UNIT_ID)
    .first<CommandRow>();

  return {
    now,
    command: nextCmd
      ? {
          id: nextCmd.id,
          cmd_type: nextCmd.cmd_type,
          cmd_name: nextCmd.cmd_name,
          created_at: nextCmd.created_at,
        }
      : null,
  };
}

export async function touchStandaloneDemoTimestamp(env: WorkerRuntimeEnv): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    "UPDATE device_state SET updated_at = ? WHERE unit_id = ? AND is_demo = 1"
  )
    .bind(now, env.UNIT_ID)
    .run();
}

export async function stepStandaloneDemo(env: WorkerRuntimeEnv): Promise<{ keepRunning: boolean }> {
  const row = await env.DB.prepare("SELECT * FROM device_state WHERE unit_id = ?")
    .bind(env.UNIT_ID)
    .first<DeviceStateRow>();
  if (!row || row.is_demo !== 1) {
    return { keepRunning: false };
  }

  const now = Math.floor(Date.now() / 1000);
  const offlineTimeout = Number(env.OFFLINE_TIMEOUT_SEC || "12");
  // Keep simulated offline state stale without ticking
  if (now - row.updated_at > offlineTimeout) {
    return { keepRunning: false };
  }

  if (row.mode === DryerMode.PREFLIGHT) {
    const nextStep = Math.min(6, (row.elapsed_sec ?? 0) + 1);
    if (nextStep <= 5) {
      const mask = nextStep >= 5 ? PREFLIGHT_ALL_MASK : (1 << nextStep) - 1;
      await env.DB.prepare(
        "UPDATE device_state SET elapsed_sec = ?, remaining_sec = ?, preflight_mask = ?, updated_at = ? WHERE unit_id = ?"
      )
        .bind(nextStep, Math.max(0, 5 - nextStep), mask, now, env.UNIT_ID)
        .run();
      return { keepRunning: true };
    }
    const active = buildDemoScenario("sun_baking", row.batch_id);
    await env.DB.prepare(
      `UPDATE device_state SET mode = ?, actuator_bits = ?, fault_flags = ?, resting_cycles = ?,
       elapsed_sec = ?, remaining_sec = ?, temp_c = ?, humidity_rh = ?, gas_res_ohm = ?, moisture_pct = ?,
       thermal_min_c = ?, thermal_avg_c = ?, thermal_max_c = ?, thermal_grid_json = NULL,
       preflight_mask = ?, updated_at = ? WHERE unit_id = ?`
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
        active.preflightMask,
        now,
        env.UNIT_ID
      )
      .run();
    return { keepRunning: true };
  }

  if (row.mode === DryerMode.SUN_BAKING) {
    const nextElapsed = row.elapsed_sec + 1800;
    const nextRem = Math.max(0, row.remaining_sec - 1800);
    const nextTemp = Math.min(39.2, Math.round((row.temp_c + 0.08) * 10) / 10);
    const nextMoist = Math.max(7.2, Math.round((row.moisture_pct - 0.35) * 10) / 10);
    if (nextRem <= 0 || nextMoist <= 7.2) {
      const aer = buildDemoScenario("aeration", row.batch_id);
      await env.DB.prepare(
        `UPDATE device_state SET mode = ?, actuator_bits = ?, fault_flags = 0,
         elapsed_sec = ?, remaining_sec = 1800, temp_c = ?, humidity_rh = ?, gas_res_ohm = ?, moisture_pct = 7.2,
         thermal_min_c = ?, thermal_avg_c = ?, thermal_max_c = ?, thermal_grid_json = NULL, updated_at = ?
         WHERE unit_id = ?`
      )
        .bind(
          aer.mode,
          aer.actuatorBits,
          nextElapsed,
          aer.tempC,
          aer.humidityRh,
          aer.gasResOhm,
          aer.thermalMinC,
          aer.thermalAvgC,
          aer.thermalMaxC,
          now,
          env.UNIT_ID
        )
        .run();
      return { keepRunning: true };
    }
    await env.DB.prepare(
      `UPDATE device_state SET elapsed_sec = ?, remaining_sec = ?, temp_c = ?, moisture_pct = ?,
       thermal_grid_json = NULL, updated_at = ? WHERE unit_id = ?`
    )
      .bind(nextElapsed, nextRem, nextTemp, nextMoist, now, env.UNIT_ID)
      .run();
    return { keepRunning: true };
  }

  if (row.mode === DryerMode.AERATION) {
    const nextRem = Math.max(0, row.remaining_sec - 180);
    const nextTemp = Math.max(30.2, Math.round((row.temp_c - 0.15) * 10) / 10);
    if (nextRem <= 0) {
      const done = buildDemoScenario("complete", row.batch_id);
      await env.DB.prepare(
        `UPDATE device_state SET mode = ?, actuator_bits = 0, fault_flags = 0,
         elapsed_sec = ?, remaining_sec = 0, temp_c = ?, humidity_rh = ?, gas_res_ohm = ?, moisture_pct = 7.0,
         thermal_min_c = ?, thermal_avg_c = ?, thermal_max_c = ?, thermal_grid_json = NULL, updated_at = ?
         WHERE unit_id = ?`
      )
        .bind(
          done.mode,
          Math.max(row.elapsed_sec, done.elapsedSec),
          done.tempC,
          done.humidityRh,
          done.gasResOhm,
          done.thermalMinC,
          done.thermalAvgC,
          done.thermalMaxC,
          now,
          env.UNIT_ID
        )
        .run();
      if (done.alert) {
        await recordAndFanOutAlert(env, done.alert);
      }
      return { keepRunning: false };
    }
    await env.DB.prepare(
      "UPDATE device_state SET remaining_sec = ?, temp_c = ?, thermal_grid_json = NULL, updated_at = ? WHERE unit_id = ?"
    )
      .bind(nextRem, nextTemp, now, env.UNIT_ID)
      .run();
    return { keepRunning: true };
  }

  if (row.mode === DryerMode.MANUAL_COOLDOWN) {
    const nextRem = Math.max(0, row.remaining_sec - 30);
    const nextElapsed = row.elapsed_sec + 30;
    const nextTemp = Math.max(29.8, Math.round((row.temp_c - 0.25) * 10) / 10);
    await env.DB.prepare(
      "UPDATE device_state SET elapsed_sec = ?, remaining_sec = ?, temp_c = ?, thermal_grid_json = NULL, updated_at = ? WHERE unit_id = ?"
    )
      .bind(nextElapsed, nextRem, nextTemp, now, env.UNIT_ID)
      .run();
    return { keepRunning: nextRem > 0 };
  }

  return { keepRunning: false };
}

export async function queueCommand(
  env: WorkerRuntimeEnv,
  cmdType: CommandTypeValue,
  deviceConnected = false,
  cmdIdOverride?: string
) {
  const now = Math.floor(Date.now() / 1000);
  const cmdId = cmdIdOverride ?? crypto.randomUUID();
  const cmdName = COMMAND_NAMES[cmdType];

  await env.DB.prepare(
    `INSERT INTO command_queue (id, unit_id, cmd_type, cmd_name, status, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?)`
  )
    .bind(cmdId, env.UNIT_ID, cmdType, cmdName, now)
    .run();

  const current = await env.DB.prepare(
    "SELECT batch_id, is_demo FROM device_state WHERE unit_id = ?"
  )
    .bind(env.UNIT_ID)
    .first<{ batch_id: number; is_demo: number }>();

  let simulated = false;
  if (!deviceConnected && current?.is_demo === 1) {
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
      await env.DB.prepare(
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
          env.UNIT_ID
        )
        .run();

      await ackCommand(env, cmdId);
    }
  }

  logJson("command_queued", { cmdId, cmdName, simulated, deviceConnected });
  return { id: cmdId, cmdType, cmdName, createdAt: now, simulated };
}
