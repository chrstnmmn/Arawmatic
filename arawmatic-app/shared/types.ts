// Shared domain types mirroring Firmware/shared/arawmatic_proto/include/arawmatic_proto.h

export const DryerMode = {
  IDLE: 0,
  PREFLIGHT: 1,
  SUN_BAKING: 2,
  CLOUD_REST: 3,
  AERATION: 4,
  COMPLETE: 5,
  FAULT: 6,
  MANUAL_COOLDOWN: 7,
  RECOVERY: 8,
} as const;

export type DryerModeValue = (typeof DryerMode)[keyof typeof DryerMode];

export const ActuatorBit = {
  UV: 1,
  HEATER: 2,
  FAN: 4,
} as const;

export const FaultBit = {
  UART_LINK: 1,
  SHT45: 2,
  BME680: 4,
  MLX90640: 8,
  OVERTEMP: 16,
  ACTUATOR: 32,
} as const;

export const CommandType = {
  START_BATCH: 1,
  STOP_BATCH: 2,
  RETRY_CHECK: 3,
  RESUME_BATCH: 4,
  DISCARD_BATCH: 5,
  DEMO_EVENT: 6,
} as const;

export type CommandTypeValue = (typeof CommandType)[keyof typeof CommandType];

export const COMMAND_NAMES: Record<CommandTypeValue, string> = {
  [CommandType.START_BATCH]: "START_BATCH",
  [CommandType.STOP_BATCH]: "STOP_BATCH",
  [CommandType.RETRY_CHECK]: "RETRY_CHECK",
  [CommandType.RESUME_BATCH]: "RESUME_BATCH",
  [CommandType.DISCARD_BATCH]: "DISCARD_BATCH",
  [CommandType.DEMO_EVENT]: "DEMO_EVENT",
};

export const AlertType = {
  HOTSPOT: 1,
  FAULT: 2,
  BATCH_COMPLETE: 3,
} as const;

export type AlertTypeValue = (typeof AlertType)[keyof typeof AlertType];

export type AppLanguage = "en" | "tl_en";

export type AcidityKey = "ready" | "resting" | "optimal" | "normal" | "high";

export type FaultKey =
  | "uart_link"
  | "sht45"
  | "bme680"
  | "mlx90640"
  | "overtemp"
  | "actuator";

export type DemoScenario =
  | "idle"
  | "preflight"
  | "sun_baking"
  | "hotspot"
  | "aeration"
  | "complete"
  | "cooldown"
  | "fault"
  | "recovery"
  | "offline"
  | "exit";

export const THERMAL_COLS = 32;
export const THERMAL_ROWS = 24;
export const HOTSPOT_LIMIT_C = 40.0;
export const TARGET_MOISTURE_PCT = 7.0;
export const PREFLIGHT_ALL_MASK = 31;

export const DEMO_SCENARIO_ARGS: Record<DemoScenario, number> = {
  exit: 0,
  idle: 1,
  preflight: 2,
  sun_baking: 3,
  hotspot: 4,
  aeration: 5,
  complete: 6,
  cooldown: 7,
  fault: 8,
  recovery: 9,
  offline: 10,
};

export function getAcidityStatus(mode: number, gasResOhm: number): AcidityKey {
  if (mode === DryerMode.IDLE || mode === DryerMode.PREFLIGHT) return "ready";
  if (mode === DryerMode.CLOUD_REST) return "resting";
  if (gasResOhm >= 40000) return "optimal";
  if (gasResOhm >= 25000) return "normal";
  return "high";
}

export function decodeFaultFlags(faultFlags: number): FaultKey[] {
  const keys: FaultKey[] = [];
  if (faultFlags & FaultBit.UART_LINK) keys.push("uart_link");
  if (faultFlags & FaultBit.SHT45) keys.push("sht45");
  if (faultFlags & FaultBit.BME680) keys.push("bme680");
  if (faultFlags & FaultBit.MLX90640) keys.push("mlx90640");
  if (faultFlags & FaultBit.OVERTEMP) keys.push("overtemp");
  if (faultFlags & FaultBit.ACTUATOR) keys.push("actuator");
  return keys;
}

export function generateThermalGrid(
  mode: number,
  minC: number,
  avgC: number,
  maxC: number
): number[] {
  const grid = new Array<number>(THERMAL_COLS * THERMAL_ROWS);
  const isHotspot = maxC >= HOTSPOT_LIMIT_C || mode === DryerMode.CLOUD_REST;
  const hotspotX = isHotspot ? 21.5 : 15.5;
  const hotspotY = isHotspot ? 9.5 : 11.5;
  const coolX = isHotspot ? 5.0 : 3.0;
  const coolY = isHotspot ? 18.0 : 2.0;

  let rawMin = Infinity;
  let rawMax = -Infinity;

  for (let r = 0; r < THERMAL_ROWS; r++) {
    for (let c = 0; c < THERMAL_COLS; c++) {
      const dxH = (c - hotspotX) / (isHotspot ? 6.2 : 11.5);
      const dyH = (r - hotspotY) / (isHotspot ? 4.8 : 9.0);
      const peak = Math.exp(-(dxH * dxH + dyH * dyH));

      const dxS = (c - 10.5) / 8.5;
      const dyS = (r - 13.5) / 7.0;
      const secondary = 0.38 * Math.exp(-(dxS * dxS + dyS * dyS));

      const dxC = (c - coolX) / 10.0;
      const dyC = (r - coolY) / 9.0;
      const trough = -0.22 * Math.exp(-(dxC * dxC + dyC * dyC));

      const ripple =
        0.04 * Math.sin(c * 0.65 + r * 0.35) +
        0.025 * Math.cos(c * 0.25 - r * 0.7);

      const v = peak + secondary + trough + ripple;
      grid[r * THERMAL_COLS + c] = v;
      if (v < rawMin) rawMin = v;
      if (v > rawMax) rawMax = v;
    }
  }

  const span = rawMax - rawMin || 1;
  let sum = 0;
  for (let i = 0; i < grid.length; i++) {
    const t = (grid[i] - rawMin) / span;
    const temp = minC + t * (maxC - minC);
    grid[i] = Math.round(temp * 10) / 10;
    sum += grid[i];
  }

  // Gently nudge center average toward requested avgC while preserving bounds
  const drift = (avgC - sum / grid.length) * 0.45;
  for (let i = 0; i < grid.length; i++) {
    const clamped = Math.max(minC, Math.min(maxC, grid[i] + drift));
    grid[i] = Math.round(clamped * 10) / 10;
  }

  return grid;
}

export function splitDaysHoursMins(totalSec: number) {
  const s = Math.max(0, Math.floor(totalSec));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return {
    days,
    hours,
    mins,
    secs,
    daysLabel: `${days} ${days === 1 ? "DAY" : "DAYS"}`,
    hmText: `${hours}h ${String(mins).padStart(2, "0")}m`,
  };
}

export function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  if (s >= 86400) {
    const days = Math.floor(s / 86400);
    const hrs = Math.floor((s % 86400) / 3600);
    return `${days}d ${hrs}h`;
  }
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, "0")}s`;
  return `${secs}s`;
}

export interface AlertLogItem {
  id: string;
  alertType: AlertTypeValue;
  severity: "danger" | "warn" | "ok" | "info";
  titleEn: string;
  bodyEn: string;
  titleTl: string;
  bodyTl: string;
  valueC: number | null;
  acknowledged: boolean;
  createdAt: number;
}

export interface AlertSettings {
  pushEnabled: boolean;
  emailEnabled: boolean;
  backupEmail: string;
  language: AppLanguage;
  updatedAt: number;
}

export interface PendingCommand {
  id: string;
  cmdType: CommandTypeValue;
  cmdName: string;
  createdAt: number;
}

export interface DeviceStatePayload {
  unitId: string;
  unitName: string;
  farmName: string;
  mode: DryerModeValue;
  actuatorBits: number;
  faultFlags: number;
  batchId: number;
  restingCycles: number;
  elapsedSec: number;
  remainingSec: number;
  tempC: number;
  humidityRh: number;
  gasResOhm: number;
  moisturePct: number;
  thermalMinC: number;
  thermalAvgC: number;
  thermalMaxC: number;
  thermalGrid: number[];
  preflightMask: number;
  isDemo: boolean;
  offline: boolean;
  deviceConnected: boolean;
  offlineTimeoutSec: number;
  lastSeenSec: number;
  updatedAt: number;
  pendingCommand: PendingCommand | null;
  settings: AlertSettings;
  emailProviderConfigured: boolean;
  unreadAlertCount: number;
  alerts: AlertLogItem[];
  serverTime: number;
}

export interface BatchSummary {
  id: number;
  label: string;
  status: string;
  startedAt: number;
  endedAt: number | null;
  durationSec: number;
  startMoisturePct: number;
  finalMoisturePct: number;
  peakTempC: number;
  avgTempC: number;
  cloudRestCount: number;
  acidityLabel: string;
}

export interface TelemetryPoint {
  id: number;
  batchId: number;
  recordedAt: number;
  elapsedSec: number;
  mode: DryerModeValue;
  tempC: number;
  humidityRh: number;
  moisturePct: number;
  gasResOhm: number;
  thermalMaxC: number;
}
