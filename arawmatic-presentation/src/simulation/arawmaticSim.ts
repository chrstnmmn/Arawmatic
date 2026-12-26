import { CutawayMode, FanMode } from '../data/slides';

export type OperatingMode =
  | 'idle'
  | 'daytime_uv'
  | 'passing_cloud'
  | 'night_che'
  | 'hotspot_override'
  | 'aeration'
  | 'preflight'
  | 'fault_lock';

export type PreflightStatus = 'idle' | 'running' | 'passed' | 'faulted';

export interface PreflightItem {
  id: string;
  label: string;
  bus: string;
  status: 'pending' | 'checking' | 'ok' | 'fail';
}

export interface SimulationState {
  mode: OperatingMode;
  day: number;
  hour: number;
  halogenOn: boolean;
  cheOn: boolean;
  fanMode: FanMode;
  thermalCamActive: boolean;
  showThermalOverlay: boolean;
  bilinearSmooth: boolean;
  injectHotspot: boolean;
  hotspotPos: { x: number; z: number };
  hotspotAlert: boolean;
  overrideReason: string | null;
  blackoutMode: boolean;
  atsTransferMs: number;
  batteryPct: number;
  solarWatts: number;
  chamberTempC: number;
  maxBedTempC: number;
  minBedTempC: number;
  relativeHumidity: number;
  vocResistanceKOhm: number;
  vocAcidityTrend: 'escaping' | 'constricted' | 'stabilized';
  beanMoisturePct: number;
  moistureDropRatePctHr: number;
  etaDaysRemaining: number;
  doorOpen: boolean;
  topLidOpen: boolean;
  cutawayMode: CutawayMode;
  showDimensions: boolean;
  showSolarUPS: boolean;
  spiffsLastSave: string;
  preflightStatus: PreflightStatus;
  preflightProgress: number;
  preflightItems: PreflightItem[];
  thermalGrid: Float32Array; // 32 x 24 = 768 points
}

const GRID_W = 32;
const GRID_H = 24;

export function createInitialPreflightItems(): PreflightItem[] {
  return [
    { id: 'uart', label: 'UART Handshake (S3 ↔ WROOM-32)', bus: 'IO16 / IO17', status: 'pending' },
    { id: 'sht45', label: 'Sensirion SHT45 Temp/RH', bus: 'I2C Bus 1 (IO21/22)', status: 'pending' },
    { id: 'bme680', label: 'Bosch BME680 VOC Sensor', bus: 'I2C Bus 1 (IO21/22)', status: 'pending' },
    { id: 'mlx90640', label: 'Melexis MLX90640 (32×24)', bus: 'I2C Bus 2 (IO32/33)', status: 'pending' },
    { id: 'relays', label: '4-Ch Opto-Relay & 220V Fuse', bus: 'IO26 / IO27 / IO14', status: 'pending' },
  ];
}

export function createInitialSimulationState(): SimulationState {
  return {
    mode: 'daytime_uv',
    day: 3,
    hour: 11,
    halogenOn: true,
    cheOn: false,
    fanMode: 'extract',
    thermalCamActive: true,
    showThermalOverlay: false,
    bilinearSmooth: true,
    injectHotspot: false,
    hotspotPos: { x: -0.09, z: 0.04 },
    hotspotAlert: false,
    overrideReason: null,
    blackoutMode: false,
    atsTransferMs: 14,
    batteryPct: 94,
    solarWatts: 258,
    chamberTempC: 35.4,
    maxBedTempC: 37.8,
    minBedTempC: 31.9,
    relativeHumidity: 62.4,
    vocResistanceKOhm: 48.2,
    vocAcidityTrend: 'escaping',
    beanMoisturePct: 24.6,
    moistureDropRatePctHr: 0.24,
    etaDaysRemaining: 4.2,
    doorOpen: false,
    topLidOpen: false,
    cutawayMode: 'solid',
    showDimensions: false,
    showSolarUPS: true,
    spiffsLastSave: 'Day 03 • 11:00',
    preflightStatus: 'idle',
    preflightProgress: 0,
    preflightItems: createInitialPreflightItems(),
    thermalGrid: new Float32Array(GRID_W * GRID_H).fill(33),
  };
}

/**
 * Ironbow/thermal colormap mapping [24°C .. 45°C] to RGB [0..255].
 */
export function tempToRgb(tempC: number): [number, number, number] {
  const minT = 24.0;
  const maxT = 45.0;
  const t = Math.max(0, Math.min(1, (tempC - minT) / (maxT - minT)));

  // Key stops: deep navy -> purple -> crimson -> orange -> bright yellow -> hot white-red
  if (t < 0.25) {
    const k = t / 0.25;
    return [Math.round(16 + k * 74), Math.round(18 + k * 14), Math.round(68 + k * 90)];
  }
  if (t < 0.5) {
    const k = (t - 0.25) / 0.25;
    return [Math.round(90 + k * 125), Math.round(32 + k * 28), Math.round(158 - k * 90)];
  }
  if (t < 0.75) {
    const k = (t - 0.5) / 0.25;
    return [Math.round(215 + k * 38), Math.round(60 + k * 115), Math.round(68 - k * 48)];
  }
  const k = (t - 0.75) / 0.25;
  return [255, Math.round(175 + k * 75), Math.round(20 + k * 165)];
}

/**
 * Updates the 32x24 thermal grid based on active heating elements, exhaust airflow cooling,
 * and optional localized hotspot injection (>40°C).
 */
export function stepThermalGrid(state: SimulationState, timeSec: number, dt: number): void {
  const grid = state.thermalGrid;
  const targetAmbient = 29.0;
  const halogenHeat = state.halogenOn ? 8.2 : 0.0;
  const cheHeat = state.cheOn ? 5.8 : 0.0;
  const fanCooling = state.fanMode === 'aeration' ? 4.4 : state.fanMode === 'extract' ? 1.8 : 0.0;

  let maxT = -999;
  let minT = 999;
  let sumT = 0;

  // Normalized hotspot center inside [0..1]
  const hsNx = (state.hotspotPos.x / 0.44) + 0.5;
  const hsNz = (state.hotspotPos.z / 0.34) + 0.5;

  for (let row = 0; row < GRID_H; row++) {
    const nz = row / (GRID_H - 1); // 0 = rear (near fan), 1 = front (near door)
    for (let col = 0; col < GRID_W; col++) {
      const nx = col / (GRID_W - 1); // 0 = left (Halogen bay), 1 = right (CHE bay)
      const idx = row * GRID_W + col;

      // Left zone (Halogen UVA/UVB spotlight footprint)
      const dxLeft = nx - 0.28;
      const dzCenter = nz - 0.52;
      const leftFootprint = Math.exp(-(dxLeft * dxLeft * 9.5 + dzCenter * dzCenter * 6.5));

      // Right zone (CHE radiant footprint)
      const dxRight = nx - 0.72;
      const rightFootprint = Math.exp(-(dxRight * dxRight * 7.5 + dzCenter * dzCenter * 5.5));

      // Rear-center airflow cooling channel toward 120mm fan
      const dxFan = nx - 0.5;
      const fanPlume = Math.exp(-(dxFan * dxFan * 12.0 + nz * nz * 4.5));

      // Subtle organic ripple across cacao beans
      const ripple = Math.sin(nx * 9.0 + timeSec * 0.7) * Math.cos(nz * 7.0 - timeSec * 0.5) * 0.35;

      let targetT =
        targetAmbient +
        halogenHeat * leftFootprint +
        cheHeat * rightFootprint -
        fanCooling * fanPlume +
        ripple;

      if (state.injectHotspot) {
        const hdx = nx - hsNx;
        const hdz = nz - hsNz;
        const spike = Math.exp(-(hdx * hdx * 36.0 + hdz * hdz * 36.0));
        targetT += 14.8 * spike;
      }

      const prev = grid[idx];
      const next = prev + (targetT - prev) * Math.min(1, dt * 2.4);
      grid[idx] = next;

      if (next > maxT) maxT = next;
      if (next < minT) minT = next;
      sumT += next;
    }
  }

  state.maxBedTempC = Number(maxT.toFixed(1));
  state.minBedTempC = Number(minT.toFixed(1));
  state.chamberTempC = Number((sumT / (GRID_W * GRID_H)).toFixed(1));
}

/**
 * Renders the 32x24 MLX90640 grid onto a 2D canvas context using either
 * C++-equivalent Bilinear Interpolation or raw nearest-neighbor pixels.
 */
export function renderThermalCanvas(
  ctx: CanvasRenderingContext2D,
  grid: Float32Array,
  width: number,
  height: number,
  bilinear: boolean
): void {
  const img = ctx.createImageData(width, height);
  const data = img.data;

  for (let py = 0; py < height; py++) {
    const gy = (py / Math.max(1, height - 1)) * (GRID_H - 1);
    const y0 = Math.floor(gy);
    const y1 = Math.min(GRID_H - 1, y0 + 1);
    const wy = gy - y0;

    for (let px = 0; px < width; px++) {
      const gx = (px / Math.max(1, width - 1)) * (GRID_W - 1);
      const x0 = Math.floor(gx);
      const x1 = Math.min(GRID_W - 1, x0 + 1);
      const wx = gx - x0;

      let temp: number;
      if (bilinear) {
        const t00 = grid[y0 * GRID_W + x0];
        const t10 = grid[y0 * GRID_W + x1];
        const t01 = grid[y1 * GRID_W + x0];
        const t11 = grid[y1 * GRID_W + x1];
        const top = t00 + (t10 - t00) * wx;
        const bot = t01 + (t11 - t01) * wx;
        temp = top + (bot - top) * wy;
      } else {
        const rx = Math.round(gx);
        const ry = Math.round(gy);
        temp = grid[ry * GRID_W + rx];
      }

      const [r, g, b] = tempToRgb(temp);
      const pIdx = (py * width + px) * 4;
      data[pIdx] = r;
      data[pIdx + 1] = g;
      data[pIdx + 2] = b;
      data[pIdx + 3] = 235;
    }
  }

  ctx.putImageData(img, 0, 0);
}

/**
 * Advances environmental telemetry, hotspot auto-override (<2s safety response),
 * moisture drop derivative, and pre-flight check progression.
 */
export function stepSimulation(state: SimulationState, timeSec: number, dt: number): void {
  stepThermalGrid(state, timeSec, dt);

  // Hotspot > 40°C safety override check (MLX90640)
  if (state.thermalCamActive && state.maxBedTempC > 40.0) {
    state.hotspotAlert = true;
    if (state.halogenOn) {
      state.halogenOn = false;
      state.cheOn = true;
      state.fanMode = 'extract';
      state.mode = 'hotspot_override';
      state.overrideReason = `MLX90640 Hotspot >40°C (${state.maxBedTempC}°C) → Forced "Passing Cloud"`;
    }
  } else if (!state.injectHotspot) {
    state.hotspotAlert = false;
    if (state.mode === 'hotspot_override') {
      state.overrideReason = null;
      state.mode = state.cheOn && !state.halogenOn ? 'passing_cloud' : 'daytime_uv';
    }
  }

  // Relative humidity dynamics (SHT45)
  const targetRH =
    state.fanMode === 'aeration'
      ? 47.0
      : state.fanMode === 'extract'
      ? 55.5
      : state.halogenOn
      ? 67.5
      : 63.0;
  state.relativeHumidity = Number(
    (
      state.relativeHumidity +
      (targetRH - state.relativeHumidity + Math.sin(timeSec * 0.8) * 1.1) * Math.min(1, dt * 1.2)
    ).toFixed(1)
  );

  // VOC Gas Resistance (BME680)
  const targetVoc =
    state.mode === 'passing_cloud' || state.mode === 'hotspot_override'
      ? 42.5
      : state.halogenOn
      ? 53.0
      : 61.0;
  state.vocResistanceKOhm = Number(
    (
      state.vocResistanceKOhm +
      (targetVoc - state.vocResistanceKOhm + Math.cos(timeSec * 0.65) * 0.8) * Math.min(1, dt * 1.0)
    ).toFixed(1)
  );
  state.vocAcidityTrend =
    state.mode === 'passing_cloud' || state.mode === 'hotspot_override'
      ? 'escaping'
      : state.halogenOn && state.maxBedTempC > 38.8
      ? 'constricted'
      : 'stabilized';

  // Edge moisture drop rate & ETA
  const targetRate =
    state.halogenOn ? 0.28 : state.cheOn ? 0.16 : state.fanMode === 'aeration' ? 0.05 : 0.02;
  state.moistureDropRatePctHr = Number(
    (state.moistureDropRatePctHr + (targetRate - state.moistureDropRatePctHr) * Math.min(1, dt * 1.5)).toFixed(2)
  );

  // Solar / Battery UPS telemetry
  if (state.blackoutMode) {
    state.solarWatts = 148 + Math.round(Math.sin(timeSec * 0.5) * 8);
    state.batteryPct = Math.max(18, Number((state.batteryPct - dt * 0.05).toFixed(1)));
  } else {
    state.solarWatts = 256 + Math.round(Math.sin(timeSec * 0.4) * 10);
    state.batteryPct = Math.min(100, Number((state.batteryPct + dt * 0.03).toFixed(1)));
  }

  // Pre-flight 5-second diagnostic state machine
  if (state.preflightStatus === 'running') {
    state.preflightProgress = Math.min(100, state.preflightProgress + dt * 22);
    const pct = state.preflightProgress;
    state.preflightItems.forEach((item, idx) => {
      const start = idx * 19;
      const end = start + 18;
      if (pct >= end) item.status = 'ok';
      else if (pct >= start) item.status = 'checking';
      else item.status = 'pending';
    });
    if (pct >= 100) {
      state.preflightStatus = 'passed';
      state.mode = 'daytime_uv';
      state.halogenOn = true;
      state.cheOn = false;
      state.fanMode = 'extract';
    }
  }
}
