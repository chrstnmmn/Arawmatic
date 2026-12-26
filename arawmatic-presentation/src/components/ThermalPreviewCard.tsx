import React, { useEffect, useRef } from 'react';
import { Flame, Grid } from 'lucide-react';
import { SimulationState, renderThermalCanvas } from '../simulation/arawmaticSim';

interface ThermalPreviewCardProps {
  sim: SimulationState;
  onToggleBilinear: () => void;
  onToggleHotspot: () => void;
}

export const ThermalPreviewCard: React.FC<ThermalPreviewCardProps> = ({
  sim,
  onToggleBilinear,
  onToggleHotspot,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderThermalCanvas(ctx, sim.thermalGrid, canvas.width, canvas.height, sim.bilinearSmooth);
  }, [sim]);

  return (
    <div
      style={{
        background: 'rgba(13, 19, 23, 0.78)',
        border: sim.hotspotAlert
          ? '1px solid rgba(255, 87, 51, 0.65)'
          : '1px solid rgba(74, 214, 197, 0.25)',
        borderRadius: 12,
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div>
          <div className="mono" style={{ fontSize: 10, color: '#4AD6C5', letterSpacing: '0.1em' }}>
            MLX90640 LIVE MATRIX (32×24)
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#F5F3EE' }}>
            {sim.bilinearSmooth ? 'C++ Bilinear Interpolated' : 'Raw 32×24 Sensor Grid'}
          </div>
        </div>
        <div
          className="mono"
          style={{
            padding: '4px 8px',
            borderRadius: 6,
            fontSize: 11,
            fontWeight: 700,
            background: sim.maxBedTempC > 40 ? 'rgba(255,87,51,0.22)' : 'rgba(245,184,65,0.16)',
            color: sim.maxBedTempC > 40 ? '#FF876B' : '#F5B841',
            border: `1px solid ${sim.maxBedTempC > 40 ? '#FF5733' : 'rgba(245,184,65,0.4)'}`,
          }}
        >
          PEAK {sim.maxBedTempC.toFixed(1)}°C
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <canvas
          ref={canvasRef}
          width={192}
          height={144}
          style={{
            width: 154,
            height: 115,
            borderRadius: 8,
            border: '1px solid rgba(255,255,255,0.14)',
            imageRendering: sim.bilinearSmooth ? 'auto' : 'pixelated',
          }}
        />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#B6C2C6' }}>
            <span>Min Tray:</span>
            <span className="mono" style={{ color: '#4AD6C5', fontWeight: 600 }}>
              {sim.minBedTempC.toFixed(1)}°C
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#B6C2C6' }}>
            <span>Avg Chamber:</span>
            <span className="mono" style={{ color: '#F5B841', fontWeight: 600 }}>
              {sim.chamberTempC.toFixed(1)}°C
            </span>
          </div>
          <div
            style={{
              height: 8,
              borderRadius: 99,
              background: 'linear-gradient(90deg, #16185E, #A6286E, #EC6824, #F8D62B, #FFF6B8)',
              marginTop: 2,
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#7F8D92' }} className="mono">
            <span>24°C</span>
            <span>35°C</span>
            <span>45°C</span>
          </div>
        </div>
      </div>

      {sim.overrideReason && (
        <div
          style={{
            background: 'rgba(255, 87, 51, 0.16)',
            border: '1px solid rgba(255, 87, 51, 0.5)',
            borderRadius: 8,
            padding: '6px 9px',
            fontSize: 11,
            color: '#FFD8CF',
            fontWeight: 600,
          }}
        >
          ⚡ {sim.overrideReason}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className={`btn-pill ${sim.bilinearSmooth ? 'active' : ''}`} onClick={onToggleBilinear}>
          <Grid size={13} />
          {sim.bilinearSmooth ? 'Bilinear Smooth' : 'Raw 32×24'}
        </button>
        <button className={`btn-pill ${sim.injectHotspot ? 'active-danger' : ''}`} onClick={onToggleHotspot}>
          <Flame size={13} />
          {sim.injectHotspot ? 'Clear Hotspot' : 'Inject >40°C Hotspot'}
        </button>
      </div>
    </div>
  );
};
