// Demo Mode scenario definitions so Ms. Lea / thesis panel can inspect every dryer state live.
import {
  ActuatorBit,
  AlertType,
  DryerMode,
  FaultBit,
  PREFLIGHT_ALL_MASK,
  generateThermalGrid,
  type AlertTypeValue,
  type DemoScenario,
  type DryerModeValue,
} from "../shared/types";

export interface DemoScenarioState {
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
  preflightMask: number;
  isDemo: number;
  updatedAtOffsetSec: number;
  alert?: {
    alertType: AlertTypeValue;
    severity: "danger" | "warn" | "ok" | "info";
    titleEn: string;
    bodyEn: string;
    titleTl: string;
    bodyTl: string;
    valueC: number | null;
  };
}

export function buildDemoScenario(scenario: DemoScenario, currentBatchId: number): DemoScenarioState {
  const batchId = Math.max(5, currentBatchId);

  switch (scenario) {
    case "preflight":
      return {
        mode: DryerMode.PREFLIGHT,
        actuatorBits: ActuatorBit.FAN,
        faultFlags: 0,
        batchId,
        restingCycles: 0,
        elapsedSec: 0,
        remainingSec: 5,
        tempC: 29.6,
        humidityRh: 62.0,
        gasResOhm: 41500,
        moisturePct: 58.0,
        thermalMinC: 27.6,
        thermalAvgC: 29.1,
        thermalMaxC: 30.8,
        preflightMask: 0,
        isDemo: 1,
        updatedAtOffsetSec: 0,
      };
    case "sun_baking":
      return {
        mode: DryerMode.SUN_BAKING,
        actuatorBits: ActuatorBit.UV | ActuatorBit.HEATER | ActuatorBit.FAN,
        faultFlags: 0,
        batchId,
        restingCycles: 2,
        elapsedSec: 361800, // 4 DAYS, 4h 30m
        remainingSec: 94200, // 1 DAY, 2h 10m
        tempC: 37.2,
        humidityRh: 58.0,
        gasResOhm: 34500,
        moisturePct: 24.5,
        thermalMinC: 33.8,
        thermalAvgC: 36.5,
        thermalMaxC: 38.9,
        preflightMask: PREFLIGHT_ALL_MASK,
        isDemo: 1,
        updatedAtOffsetSec: 0,
      };
    case "hotspot":
      return {
        mode: DryerMode.CLOUD_REST,
        actuatorBits: ActuatorBit.FAN,
        faultFlags: FaultBit.OVERTEMP,
        batchId,
        restingCycles: 3,
        elapsedSec: 364320, // 4 DAYS, 5h 12m
        remainingSec: 91680, // 1 DAY, 1h 28m
        tempC: 39.6,
        humidityRh: 64.0,
        gasResOhm: 31000,
        moisturePct: 22.1,
        thermalMinC: 35.4,
        thermalAvgC: 38.2,
        thermalMaxC: 41.2,
        preflightMask: PREFLIGHT_ALL_MASK,
        isDemo: 1,
        updatedAtOffsetSec: 0,
        alert: {
          alertType: AlertType.HOTSPOT,
          severity: "danger",
          titleEn: "Hotspot Detected — 41.2°C",
          bodyEn: "Heater and UV paused automatically. Cooling fan active until tray drops below 38°C.",
          titleTl: "May Hotspot — 41.2°C",
          bodyTl: "Awtomatikong pinatay ang heater at UV. Umaandar ang fan para lumamig sa ibaba ng 38°C.",
          valueC: 41.2,
        },
      };
    case "aeration":
      return {
        mode: DryerMode.AERATION,
        actuatorBits: ActuatorBit.FAN,
        faultFlags: 0,
        batchId,
        restingCycles: 4,
        elapsedSec: 456000, // 5d 6h
        remainingSec: 1458, // 24:18 left of 30:00
        tempC: 33.4,
        humidityRh: 46.0,
        gasResOhm: 44200,
        moisturePct: 7.2,
        thermalMinC: 30.2,
        thermalAvgC: 32.1,
        thermalMaxC: 33.8,
        preflightMask: PREFLIGHT_ALL_MASK,
        isDemo: 1,
        updatedAtOffsetSec: 0,
      };
    case "complete":
      return {
        mode: DryerMode.COMPLETE,
        actuatorBits: 0,
        faultFlags: 0,
        batchId,
        restingCycles: 4,
        elapsedSec: 583200, // 6d 18h
        remainingSec: 0,
        tempC: 31.2,
        humidityRh: 45.0,
        gasResOhm: 46800,
        moisturePct: 7.0,
        thermalMinC: 28.4,
        thermalAvgC: 30.1,
        thermalMaxC: 31.9,
        preflightMask: PREFLIGHT_ALL_MASK,
        isDemo: 1,
        updatedAtOffsetSec: 0,
        alert: {
          alertType: AlertType.BATCH_COMPLETE,
          severity: "ok",
          titleEn: `Batch #${String(batchId).padStart(2, "0")} Drying Complete`,
          bodyEn: "Beans reached 7.0% moisture with Optimal acidity. Ready to unload.",
          titleTl: `Tapos na ang Batch #${String(batchId).padStart(2, "0")}`,
          bodyTl: "Umabot na sa 7.0% ang moisture at Sakto ang asim. Puwede nang hanguin.",
          valueC: 31.9,
        },
      };
    case "cooldown":
      return {
        mode: DryerMode.MANUAL_COOLDOWN,
        actuatorBits: ActuatorBit.FAN,
        faultFlags: 0,
        batchId,
        restingCycles: 2,
        elapsedSec: 30,
        remainingSec: 270, // 04:30 left of 05:00
        tempC: 34.1,
        humidityRh: 52.0,
        gasResOhm: 40500,
        moisturePct: 24.5,
        thermalMinC: 29.8,
        thermalAvgC: 32.8,
        thermalMaxC: 34.6,
        preflightMask: PREFLIGHT_ALL_MASK,
        isDemo: 1,
        updatedAtOffsetSec: 0,
      };
    case "fault":
      return {
        mode: DryerMode.FAULT,
        actuatorBits: 0,
        faultFlags: FaultBit.MLX90640,
        batchId,
        restingCycles: 1,
        elapsedSec: 6500,
        remainingSec: 0,
        tempC: 35.1,
        humidityRh: 44.0,
        gasResOhm: 40200,
        moisturePct: 33.4,
        thermalMinC: 28.0,
        thermalAvgC: 30.2,
        thermalMaxC: 31.5,
        preflightMask: 7,
        isDemo: 1,
        updatedAtOffsetSec: 0,
        alert: {
          alertType: AlertType.FAULT,
          severity: "danger",
          titleEn: "Sensor Fault Detected",
          bodyEn: "Thermal camera (MLX90640) stopped responding. Heaters locked off.",
          titleTl: "May Sira sa Sensor",
          bodyTl: "Hindi sumasagot ang thermal camera (MLX90640). Naka-lock ang heater para ligtas.",
          valueC: null,
        },
      };
    case "recovery":
      return {
        mode: DryerMode.RECOVERY,
        actuatorBits: 0,
        faultFlags: 0,
        batchId,
        restingCycles: 2,
        elapsedSec: 361800, // 4d 4h 30m
        remainingSec: 94200, // 1d 2h 10m
        tempC: 31.6,
        humidityRh: 61.0,
        gasResOhm: 34200,
        moisturePct: 24.5,
        thermalMinC: 28.1,
        thermalAvgC: 30.2,
        thermalMaxC: 32.4,
        preflightMask: PREFLIGHT_ALL_MASK,
        isDemo: 1,
        updatedAtOffsetSec: 0,
      };
    case "offline":
      return {
        mode: DryerMode.SUN_BAKING,
        actuatorBits: ActuatorBit.UV | ActuatorBit.HEATER | ActuatorBit.FAN,
        faultFlags: 0,
        batchId,
        restingCycles: 2,
        elapsedSec: 361800,
        remainingSec: 94200,
        tempC: 37.2,
        humidityRh: 58.0,
        gasResOhm: 34500,
        moisturePct: 24.5,
        thermalMinC: 33.8,
        thermalAvgC: 36.5,
        thermalMaxC: 38.9,
        preflightMask: PREFLIGHT_ALL_MASK,
        isDemo: 1,
        updatedAtOffsetSec: -300, // 5 min stale => offline banner triggers
      };
    case "exit":
    case "idle":
    default:
      return {
        mode: DryerMode.IDLE,
        actuatorBits: 0,
        faultFlags: 0,
        batchId,
        restingCycles: 0,
        elapsedSec: 0,
        remainingSec: 0,
        tempC: 29.4,
        humidityRh: 62.0,
        gasResOhm: 42500,
        moisturePct: 11.8,
        thermalMinC: 27.8,
        thermalAvgC: 28.9,
        thermalMaxC: 30.4,
        preflightMask: PREFLIGHT_ALL_MASK,
        isDemo: scenario === "exit" ? 0 : 1,
        updatedAtOffsetSec: 0,
      };
  }
}

export function buildScenarioGrid(state: DemoScenarioState): string {
  return JSON.stringify(
    generateThermalGrid(state.mode, state.thermalMinC, state.thermalAvgC, state.thermalMaxC)
  );
}
