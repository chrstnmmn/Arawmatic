import React, { useState } from 'react';
import { Activity, Cpu, DollarSign, GitBranch } from 'lucide-react';
import { BUDGETARY_ESTIMATE } from '../data/hardwareSpecs';
import { SimulationState } from '../simulation/arawmaticSim';

interface MethodologyTabsProps {
  sim: SimulationState;
  onApplyDemoPreset: (preset: 'uv' | 'cloud' | 'hotspot' | 'aeration' | 'blackout') => void;
}

export const MethodologyTabs: React.FC<MethodologyTabsProps> = ({ sim, onApplyDemoPreset }) => {
  const [tab, setTab] = useState<'presets' | 'flowchart' | 'wiring' | 'bom'>('presets');

  const isExhaustActive = sim.relativeHumidity >= 60 || sim.fanMode !== 'off';
  const isHotspot = sim.hotspotAlert || sim.maxBedTempC > 40;
  const isUvActive = sim.halogenOn;
  const isCheActive = sim.cheOn;
  const isAeration = sim.fanMode === 'aeration';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button className={`btn-pill ${tab === 'presets' ? 'active' : ''}`} onClick={() => setTab('presets')}>
          <Activity size={13} /> Live Demo
        </button>
        <button className={`btn-pill ${tab === 'flowchart' ? 'active' : ''}`} onClick={() => setTab('flowchart')}>
          <GitBranch size={13} /> Algorithm (Fig. 10)
        </button>
        <button className={`btn-pill ${tab === 'wiring' ? 'active' : ''}`} onClick={() => setTab('wiring')}>
          <Cpu size={13} /> Pinout (Fig. 11)
        </button>
        <button className={`btn-pill ${tab === 'bom' ? 'active' : ''}`} onClick={() => setTab('bom')}>
          <DollarSign size={13} /> BOM ₱49,020
        </button>
      </div>

      {tab === 'presets' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, color: '#B6C2C6' }}>
            Trigger any real-world state from the methodology and observe the 3D chamber, particles, cacao beans, and thermal map react live:
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 7 }}>
            <button
              className={`btn-pill ${sim.halogenOn && !sim.injectHotspot ? 'active-uv' : ''}`}
              onClick={() => onApplyDemoPreset('uv')}
            >
              ☀️ Daytime UV Sun-Baking
            </button>
            <button
              className={`btn-pill ${sim.cheOn && !sim.halogenOn && !sim.injectHotspot ? 'active-amber' : ''}`}
              onClick={() => onApplyDemoPreset('cloud')}
            >
              ☁️ Passing Cloud (50W CHE)
            </button>
            <button
              className={`btn-pill ${sim.injectHotspot ? 'active-danger' : ''}`}
              onClick={() => onApplyDemoPreset('hotspot')}
            >
              🔥 Hotspot &gt;40°C Override
            </button>
            <button
              className={`btn-pill ${sim.fanMode === 'aeration' ? 'active' : ''}`}
              onClick={() => onApplyDemoPreset('aeration')}
            >
              💨 30-Min Post-Aeration
            </button>
            <button
              className={`btn-pill ${sim.blackoutMode ? 'active-amber' : ''}`}
              style={{ gridColumn: 'span 2' }}
              onClick={() => onApplyDemoPreset('blackout')}
            >
              ⚡ {sim.blackoutMode ? 'Restore Grid Power (ATS)' : 'Simulate Typhoon Blackout (<20ms ATS)'}
            </button>
          </div>
        </div>
      )}

      {tab === 'flowchart' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11 }}>
          <div style={{ color: '#9BAAB0', marginBottom: 2 }}>
            Closed-Loop Weather Simulation Decision Path (Manuscript Fig. 10, p. 58):
          </div>
          {[
            {
              title: '1. Poll SHT45, BME680 (I2C1) & MLX90640 (I2C2)',
              active: true,
              desc: `${sim.chamberTempC}°C • ${sim.relativeHumidity}% RH • ${sim.vocResistanceKOhm} kΩ`,
            },
            {
              title: '2. RH ≥ 65% OR VOC High? → Relay 3 (12V Exhaust Fan)',
              active: isExhaustActive,
              desc: isExhaustActive ? 'YES: Fan Extracting / Aerating' : 'NO: Fan Idle',
            },
            {
              title: '3. MLX90640 Hotspot > 40°C? → Force "Passing Cloud"',
              active: isHotspot,
              desc: isHotspot ? 'YES: Override Active (Halogen OFF, CHE ON)' : `NO: Max Bed ${sim.maxBedTempC}°C (<40°C)`,
            },
            {
              title: '4. Diurnal Lighting / Resting Actuation',
              active: isUvActive || isCheActive,
              desc: isUvActive
                ? 'Daytime Active: 75W Halogen UVA/UVB ON (Relay 1)'
                : isCheActive
                  ? 'Resting / Night: 50W Ceramic Heater ON (Relay 2)'
                  : isAeration
                    ? 'Cycle Done: 30-min Aeration Cooling Phase'
                    : 'Standby',
            },
          ].map((step, i) => (
            <div
              key={i}
              style={{
                padding: '7px 10px',
                borderRadius: 8,
                background: step.active ? 'rgba(18, 140, 126, 0.22)' : 'rgba(255,255,255,0.03)',
                border: `1px solid ${step.active ? '#4AD6C5' : 'rgba(255,255,255,0.08)'}`,
              }}
            >
              <div style={{ fontWeight: 700, color: step.active ? '#FFFFFF' : '#9BAAB0' }}>{step.title}</div>
              <div className="mono" style={{ fontSize: 10, color: step.active ? '#4AD6C5' : '#7F8D92', marginTop: 2 }}>
                {step.desc}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'wiring' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11 }} className="mono">
          <div style={{ background: 'rgba(255,255,255,0.04)', padding: '7px 9px', borderRadius: 8 }}>
            <strong style={{ color: '#4AD6C5' }}>UART2 Inter-MCU Link:</strong> ESP32-S3 HMI (Master) ↔ IO16 (RX2) / IO17 (TX2) ↔ ESP32-WROOM-32 (Slave)
          </div>
          <div style={{ background: 'rgba(255,255,255,0.04)', padding: '7px 9px', borderRadius: 8 }}>
            <strong style={{ color: '#34D399' }}>I2C Bus 1 (Sensors):</strong> IO21 (SDA) / IO22 (SCL) → Sensirion SHT45 + Bosch BME680 (3.3V)
          </div>
          <div style={{ background: 'rgba(255,255,255,0.04)', padding: '7px 9px', borderRadius: 8 }}>
            <strong style={{ color: '#F5B841' }}>I2C Bus 2 (Isolated IR):</strong> IO32 (SDA) / IO33 (SCL) → Melexis MLX90640 (768-pt matrix)
          </div>
          <div style={{ background: 'rgba(255,255,255,0.04)', padding: '7px 9px', borderRadius: 8 }}>
            <strong style={{ color: '#9E6BFF' }}>4-Ch Opto-Relay GPIOs:</strong> IO26 (R1 Halogen 220V) • IO27 (R2 CHE 220V) • IO14 (R3 12V Fan)
          </div>
          <div style={{ background: 'rgba(255,255,255,0.04)', padding: '7px 9px', borderRadius: 8 }}>
            <strong style={{ color: '#38BDF8' }}>Power Rails:</strong> 220V AC (5A Fuse) → 12V 5A PSU (Fan) → LM2596 Buck 5V (MCUs/HMI/Relays)
          </div>
        </div>
      )}

      {tab === 'bom' && (
        <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 4 }}>
          {BUDGETARY_ESTIMATE.sections.map((sec) => (
            <div key={sec.title} style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 8, padding: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 700, color: '#4AD6C5', marginBottom: 4 }}>
                <span>{sec.title}</span>
                <span className="mono">{sec.subtotal}</span>
              </div>
              {sec.items.map((row) => (
                <div key={row.item} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: '#C2CDD1', padding: '2px 0' }}>
                  <span style={{ paddingRight: 8 }}>{row.item} ({row.qty})</span>
                  <span className="mono" style={{ whiteSpace: 'nowrap', color: '#E5A94C' }}>{row.cost}</span>
                </div>
              ))}
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 800, color: '#FFFFFF', padding: '6px 8px', background: 'rgba(18,140,126,0.28)', borderRadius: 8 }}>
            <span>GRAND TOTAL</span>
            <span className="mono" style={{ color: '#F5B841' }}>{BUDGETARY_ESTIMATE.grandTotal}</span>
          </div>
        </div>
      )}
    </div>
  );
};
