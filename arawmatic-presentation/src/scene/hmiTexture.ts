import * as THREE from 'three';
import { SimulationState, renderThermalCanvas } from '../simulation/arawmaticSim';

export interface HmiTextureController {
  texture: THREE.CanvasTexture;
  update: (sim: SimulationState, timeSec: number) => void;
  dispose: () => void;
}

export function createHmiTextureController(): HmiTextureController {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 300;
  const ctx = canvas.getContext('2d')!;

  const thermalCanvas = document.createElement('canvas');
  thermalCanvas.width = 160;
  thermalCanvas.height = 120;
  const thermalCtx = thermalCanvas.getContext('2d')!;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  let lastDraw = -1;

  function update(sim: SimulationState, timeSec: number) {
    if (timeSec - lastDraw < 0.16 && lastDraw >= 0) return;
    lastDraw = timeSec;

    // Background
    ctx.fillStyle = '#0D1317';
    ctx.fillRect(0, 0, 512, 300);

    // Top status bar
    ctx.fillStyle = '#142026';
    ctx.fillRect(0, 0, 512, 42);
    ctx.fillStyle = '#4AD6C5';
    ctx.font = 'bold 16px Inter, Segoe UI, sans-serif';
    ctx.fillText('ARAWMATIC LVGL HMI', 16, 26);

    // Wi-Fi + Blynk sync pill
    ctx.fillStyle = sim.blackoutMode ? '#F59E0B' : '#34D399';
    ctx.beginPath();
    ctx.arc(386, 21, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#DCE6EA';
    ctx.font = '600 13px monospace';
    ctx.fillText(sim.blackoutMode ? 'UPS BATT' : 'BLYNK SYNC', 398, 25);

    // Left panel: Big single-touch START / State ring
    ctx.strokeStyle =
      sim.preflightStatus === 'faulted'
        ? '#FF5733'
        : sim.hotspotAlert
          ? '#FF5733'
          : sim.halogenOn
            ? '#F5B841'
            : sim.cheOn
              ? '#FF6B4A'
              : '#4AD6C5';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(16, 56, 174, 152, 14);
    ctx.fillStyle = '#151E23';
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#9BAAB0';
    ctx.font = '600 11px monospace';
    ctx.fillText(`DAY ${String(sim.day).padStart(2, '0')} / 14  •  ${String(sim.hour).padStart(2, '0')}:00`, 30, 80);

    // Mode title
    const modeLabel =
      sim.preflightStatus === 'faulted'
        ? 'FAILSAFE LOCK'
        : sim.preflightStatus === 'running'
          ? 'PRE-FLIGHT...'
          : sim.hotspotAlert
            ? 'HOTSPOT >40°C'
            : sim.fanMode === 'aeration'
              ? 'AERATION COOL'
              : sim.halogenOn
                ? 'DAYTIME UV'
                : sim.cheOn
                  ? 'PASSING CLOUD'
                  : 'READY (IDLE)';

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 18px Inter, Segoe UI, sans-serif';
    ctx.fillText(modeLabel, 30, 114);

    // Single Touch button visual
    ctx.fillStyle = sim.preflightStatus === 'faulted' ? '#7F1D1D' : '#128C7E';
    ctx.beginPath();
    ctx.roundRect(30, 134, 146, 54, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 16px Inter, Segoe UI, sans-serif';
    ctx.fillText(sim.preflightStatus === 'faulted' ? 'CHECK SENSORS' : 'ONE-TOUCH RUN', 41, 166);

    // Middle metrics column
    const metrics = [
      { label: 'CHAMBER', val: `${sim.chamberTempC.toFixed(1)} °C`, color: '#F5B841' },
      { label: 'HUMIDITY', val: `${sim.relativeHumidity.toFixed(1)} %`, color: '#4AD6C5' },
      { label: 'VOC (BME)', val: `${sim.vocResistanceKOhm.toFixed(0)} kΩ`, color: '#E5A94C' },
      { label: 'MOISTURE', val: `${sim.beanMoisturePct.toFixed(1)} %`, color: '#34D399' },
    ];
    metrics.forEach((m, i) => {
      const y = 56 + i * 39;
      ctx.fillStyle = '#151E23';
      ctx.beginPath();
      ctx.roundRect(202, y, 132, 33, 7);
      ctx.fill();
      ctx.fillStyle = '#8FA1A8';
      ctx.font = '600 10px monospace';
      ctx.fillText(m.label, 210, y + 14);
      ctx.fillStyle = m.color;
      ctx.font = 'bold 14px monospace';
      ctx.fillText(m.val, 210, y + 28);
    });

    // Right panel: Mini Bilinear Thermal Map
    ctx.fillStyle = '#151E23';
    ctx.beginPath();
    ctx.roundRect(346, 56, 150, 152, 10);
    ctx.fill();
    ctx.fillStyle = '#9BAAB0';
    ctx.font = '600 10px monospace';
    ctx.fillText('MLX90640 THERMAL', 356, 74);

    renderThermalCanvas(thermalCtx, sim.thermalGrid, 160, 120, sim.bilinearSmooth);
    ctx.drawImage(thermalCanvas, 354, 82, 134, 96);
    ctx.fillStyle = sim.maxBedTempC > 40 ? '#FF5733' : '#F5B841';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(`MAX: ${sim.maxBedTempC.toFixed(1)}°C`, 356, 198);

    // Bottom relay & SPIFFS bar
    ctx.fillStyle = '#11191D';
    ctx.beginPath();
    ctx.roundRect(16, 222, 480, 62, 10);
    ctx.fill();

    const relays = [
      { name: 'R1 UV 75W', on: sim.halogenOn, col: '#9E6BFF' },
      { name: 'R2 CHE 50W', on: sim.cheOn, col: '#FF6B4A' },
      { name: 'R3 FAN 12V', on: sim.fanMode !== 'off', col: '#38BDF8' },
    ];
    relays.forEach((r, i) => {
      const x = 28 + i * 116;
      ctx.fillStyle = r.on ? r.col : '#253137';
      ctx.beginPath();
      ctx.roundRect(x, 236, 104, 34, 6);
      ctx.fill();
      ctx.fillStyle = r.on ? '#0B1012' : '#7E8F96';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(`${r.name} ${r.on ? 'ON' : 'OFF'}`, x + 10, 257);
    });

    ctx.fillStyle = '#8FA1A8';
    ctx.font = '600 11px monospace';
    ctx.fillText(`SPIFFS: ${sim.spiffsLastSave}`, 382, 257);

    texture.needsUpdate = true;
  }

  return {
    texture,
    update,
    dispose: () => texture.dispose(),
  };
}
