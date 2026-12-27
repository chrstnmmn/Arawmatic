import { useEffect, useRef, useState } from "react";
import { HOTSPOT_LIMIT_C, THERMAL_COLS, THERMAL_ROWS } from "../../shared/types";
import { AlertIcon } from "./BareIcons";

// Ironbow heat ramp matching HMI Firmware/hmi_esp32s3/main/ui_thermal.c
const PALETTE: [number, [number, number, number]][] = [
  [0.0, [0x14, 0x12, 0x26]],
  [0.18, [0x3b, 0x28, 0x70]],
  [0.36, [0x8e, 0x34, 0x6e]],
  [0.54, [0xd4, 0x55, 0x38]],
  [0.72, [0xe8, 0x92, 0x2d]],
  [0.88, [0xf7, 0xd2, 0x5c]],
  [1.0, [0xff, 0xf7, 0xd6]],
];

function tempToRgb(tempC: number): [number, number, number] {
  const minScale = 24;
  const maxScale = 44;
  const t = Math.max(0, Math.min(1, (tempC - minScale) / (maxScale - minScale)));
  for (let i = 0; i < PALETTE.length - 1; i++) {
    const [t0, c0] = PALETTE[i];
    const [t1, c1] = PALETTE[i + 1];
    if (t >= t0 && t <= t1) {
      const f = (t - t0) / (t1 - t0 || 1);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * f),
        Math.round(c0[1] + (c1[1] - c0[1]) * f),
        Math.round(c0[2] + (c1[2] - c0[2]) * f),
      ];
    }
  }
  return PALETTE[PALETTE.length - 1][1];
}

function sampleBilinear(grid: number[], u: number, v: number): number {
  const x = Math.max(0, Math.min(THERMAL_COLS - 1, u * (THERMAL_COLS - 1)));
  const y = Math.max(0, Math.min(THERMAL_ROWS - 1, v * (THERMAL_ROWS - 1)));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(THERMAL_COLS - 1, x0 + 1);
  const y1 = Math.min(THERMAL_ROWS - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;

  const q00 = grid[y0 * THERMAL_COLS + x0];
  const q10 = grid[y0 * THERMAL_COLS + x1];
  const q01 = grid[y1 * THERMAL_COLS + x0];
  const q11 = grid[y1 * THERMAL_COLS + x1];
  return (
    q00 * (1 - fx) * (1 - fy) +
    q10 * fx * (1 - fy) +
    q01 * (1 - fx) * fy +
    q11 * fx * fy
  );
}

interface ThermalCanvasProps {
  grid: number[];
  maxC: number;
  hotspotAlertText: string;
  probeText?: (tempC: number) => string;
  interactive?: boolean;
}

export function ThermalCanvas({
  grid,
  maxC,
  hotspotAlertText,
  probeText,
  interactive = true,
}: ThermalCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [probe, setProbe] = useState<{ u: number; v: number; tempC: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || grid.length !== THERMAL_COLS * THERMAL_ROWS) return;

    const width = 256;
    const height = 192;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = ctx.createImageData(width, height);
    let hotIdx = 0;
    for (let i = 1; i < grid.length; i++) {
      if (grid[i] > grid[hotIdx]) hotIdx = i;
    }

    for (let y = 0; y < height; y++) {
      const v = y / (height - 1);
      for (let x = 0; x < width; x++) {
        const u = x / (width - 1);
        const temp = sampleBilinear(grid, u, v);
        const [r, g, b] = tempToRgb(temp);
        const off = (y * width + x) * 4;
        img.data[off] = r;
        img.data[off + 1] = g;
        img.data[off + 2] = b;
        img.data[off + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // HMI-style crosshair reticle at hottest pixel + dashed warning ring when >= 40°C
    const hc = hotIdx % THERMAL_COLS;
    const hr = Math.floor(hotIdx / THERMAL_COLS);
    const px = ((hc + 0.5) / THERMAL_COLS) * width;
    const py = ((hr + 0.5) / THERMAL_ROWS) * height;
    const isHotspot = maxC >= HOTSPOT_LIMIT_C;
    const retColor = isHotspot ? "#E05252" : "#ECEFF4";

    ctx.save();
    ctx.strokeStyle = retColor;
    ctx.fillStyle = retColor;
    ctx.lineWidth = 1.6;
    if (isHotspot) {
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(px, py, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.moveTo(px - 8, py);
    ctx.lineTo(px - 2, py);
    ctx.moveTo(px + 2, py);
    ctx.lineTo(px + 8, py);
    ctx.moveTo(px, py - 8);
    ctx.lineTo(px, py - 2);
    ctx.moveTo(px, py + 2);
    ctx.lineTo(px, py + 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (probe) {
      const px = probe.u * width;
      const py = probe.v * height;
      ctx.save();
      ctx.strokeStyle = "#ECEFF4";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }, [grid, maxC, probe]);

  const handleInspect = (clientX: number, clientY: number, el: HTMLCanvasElement) => {
    if (!interactive || grid.length !== THERMAL_COLS * THERMAL_ROWS) return;
    const rect = el.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const tempC = sampleBilinear(grid, u, v);
    setProbe({ u, v, tempC });
  };

  return (
    <div className="thermal-viewport">
      <canvas
        ref={canvasRef}
        className="thermal-canvas"
        aria-label="Thermal tray surface map"
        onPointerDown={(e) => handleInspect(e.clientX, e.clientY, e.currentTarget)}
        onPointerMove={(e) => {
          if (e.buttons === 1) handleInspect(e.clientX, e.clientY, e.currentTarget);
        }}
      />
      {maxC >= HOTSPOT_LIMIT_C && (
        <div className="thermal-hotspot-badge">
          <span>{hotspotAlertText}</span>
          <AlertIcon size={13} color="var(--sig-danger)" />
        </div>
      )}
      {probe && probeText && (
        <div className="thermal-probe-badge">{probeText(probe.tempC)}</div>
      )}
    </div>
  );
}
