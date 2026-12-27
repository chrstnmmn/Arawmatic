// Demo Mode scenario definitions so Ms. Lea / thesis panel can inspect every dryer state live.
import {
  ActuatorBit,
  AlertType,
  DryerMode,
  FaultBit,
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
        elapsedSec: 3,
        remainingSec: 2,
        tempC: 29.8,
        humidityRh: 61.5,
        gasResOhm: 41200,
        moisturePct: 62.0,
        thermalMinC: 27.6,
        thermalAvgC: 29.1,
        thermalMaxC: 30.8,
        preflightMask: 15,
        isDemo: 1,
        updatedAtOffsetSec: 0,
      };
    case "sun_baking":
      return {
        mode: DryerMode.SUN_BAKING,
        actuatorBits: ActuatorBit.UV | ActuatorBit.HEATER | ActuatorBit.FAN,
        faultFlags: 0,
        batchId,
        restingCycles: 1,
        elapsedSec: 9420,
        remainingSec: 12180,
        tempC: 37.8,
        humidityRh: 34.0,
        gasResOhm: 43800,
        moisturePct: 24.5,
        thermalMinC: 31.4,
        thermalAvgC: 35.9,
        thermalMaxC: 38.4,
        preflightMask: 15,
        isDemo: 1,
        updatedAtOffsetSec: 0,
      };
    case "hotspot":
      return {
        mode: DryerMode.CLOUD_REST,
        actuatorBits: ActuatorBit.FAN,
        faultFlags: FaultBit.OVERTEMP,
        batchId,
        restingCycles: 2,
        elapsedSec: 11220,
        remainingSec: 10380,
        tempC: 39.6,
        humidityRh: 39.0,
        gasResOhm: 31400,
        moisturePct: 21.8,
        thermalMinC: 32.8,
        thermalAvgC: 37.4,
        thermalMaxC: 41.2,
        preflightMask: 15,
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
        restingCycles: 2,
        elapsedSec: 18900,
        remainingSec: 2700,
        tempC: 33.4,
        humidityRh: 25.0,
        gasResOhm: 46200,
        moisturePct: 8.6,
        thermalMinC: 29.8,
        thermalAvgC: 32.1,
        thermalMaxC: 34.2,
        preflightMask: 15,
        isDemo: 1,
        updatedAtOffsetSec: 0,
      };
    case "complete":
      return {
        mode: DryerMode.COMPLETE,
        actuatorBits: 0,
        faultFlags: 0,
        batchId,
        restingCycles: 2,
        elapsedSec: 21600,
        remainingSec: 0,
        tempC: 31.2,
        humidityRh: 20.5,
        gasResOhm: 47800,
        moisturePct: 6.8,
        thermalMinC: 28.4,
        thermalAvgC: 30.1,
        thermalMaxC: 31.9,
        preflightMask: 15,
        isDemo: 1,
        updatedAtOffsetSec: 0,
        alert: {
          alertType: AlertType.BATCH_COMPLETE,
          severity: "ok",
          titleEn: `Batch #${String(batchId).padStart(2, "0")} Drying Complete`,
          bodyEn: "Beans reached 6.8% moisture with Optimal acidity. Ready to unload.",
          titleTl: `Tapos na ang Batch #${String(batchId).padStart(2, "0")}`,
          bodyTl: "Umabot na sa 6.8% ang moisture at Sakto ang asim. Puwede nang hanguin.",
          valueC: 31.9,
        },
      };
    case "cooldown":
      return {
        mode: DryerMode.MANUAL_COOLDOWN,
        actuatorBits: ActuatorBit.FAN,
        faultFlags: 0,
        batchId,
        restingCycles: 1,
        elapsedSec: 120,
        remainingSec: 180,
        tempC: 34.0,
        humidityRh: 36.0,
        gasResOhm: 40500,
        moisturePct: 24.1,
        thermalMinC: 29.2,
        thermalAvgC: 32.8,
        thermalMaxC: 35.6,
        preflightMask: 15,
        isDemo: 1,
        updatedAtOffsetSec: 0,
      };
    case "fault":
      return {
        mode: DryerMode.FAULT,
        actuatorBits: 0,
        faultFlags: FaultBit.MLX90640 | FaultBit.SHT45,
        batchId,
        restingCycles: 1,
        elapsedSec: 6500,
        remainingSec: 0,
        tempC: 35.1,
        humidityRh: 44.0,
        gasResOhm: 23000,
        moisturePct: 33.4,
        thermalMinC: 28.0,
        thermalAvgC: 31.5,
        thermalMaxC: 36.2,
        preflightMask: 5,
        isDemo: 1,
        updatedAtOffsetSec: 0,
        alert: {
          alertType: AlertType.FAULT,
          severity: "danger",
          titleEn: "Sensor Fault Detected",
          bodyEn: "Thermal camera (MLX90640) or Temp/RH sensor (SHT45) stopped responding. Heaters locked off.",
          titleTl: "May Sira sa Sensor",
          bodyTl: "Hindi sumasagot ang thermal camera o temp/RH sensor. Naka-lock ang heater para ligtas.",
          valueC: null,
        },
      };
    case "recovery":
      return {
        mode: DryerMode.RECOVERY,
        actuatorBits: 0,
        faultFlags: 0,
        batchId,
        restingCycles: 1,
        elapsedSec: 8640,
        remainingSec: 12960,
        tempC: 31.6,
        humidityRh: 41.0,
        gasResOhm: 34200,
        moisturePct: 28.9,
        thermalMinC: 28.1,
        thermalAvgC: 30.2,
        thermalMaxC: 32.4,
        preflightMask: 15,
        isDemo: 1,
        updatedAtOffsetSec: 0,
      };
    case "offline":
      return {
        mode: DryerMode.SUN_BAKING,
        actuatorBits: ActuatorBit.UV | ActuatorBit.HEATER | ActuatorBit.FAN,
        faultFlags: 0,
        batchId,
        restingCycles: 1,
        elapsedSec: 9100,
        remainingSec: 12500,
        tempC: 37.2,
        humidityRh: 35.5,
        gasResOhm: 42100,
        moisturePct: 26.2,
        thermalMinC: 30.8,
        thermalAvgC: 35.2,
        thermalMaxC: 37.9,
        preflightMask: 15,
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
        gasResOhm: 42000,
        moisturePct: 62.0,
        thermalMinC: 27.2,
        thermalAvgC: 28.9,
        thermalMaxC: 30.4,
        preflightMask: 15,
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
