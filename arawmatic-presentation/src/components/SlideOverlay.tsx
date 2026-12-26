import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Compass,
  Fan,
  Flame,
  Play,
  RotateCcw,
  ShieldAlert,
  Sun,
  Thermometer,
  Wind,
  Zap,
} from 'lucide-react';
import { SlideDefinition } from '../data/slides';
import { SimulationState } from '../simulation/arawmaticSim';
import { BlynkMockupCard } from './BlynkMockupCard';
import { MethodologyTabs } from './MethodologyTabs';
import { ThermalPreviewCard } from './ThermalPreviewCard';

interface SlideOverlayProps {
  slide: SlideDefinition;
  sim: SimulationState;
  onToggleHalogen: () => void;
  onToggleChe: () => void;
  onSetFanMode: (mode: 'off' | 'extract' | 'aeration') => void;
  onToggleBilinear: () => void;
  onToggleHotspot: () => void;
  onRunPreflight: () => void;
  onFaultPreflight: () => void;
  onToggleBlackout: () => void;
  onApplyDemoPreset: (preset: 'uv' | 'cloud' | 'hotspot' | 'aeration' | 'blackout') => void;
  onRestart: () => void;
  onExplore: () => void;
}

export const SlideOverlay: React.FC<SlideOverlayProps> = ({
  slide,
  sim,
  onToggleHalogen,
  onToggleChe,
  onSetFanMode,
  onToggleBilinear,
  onToggleHotspot,
  onRunPreflight,
  onFaultPreflight,
  onToggleBlackout,
  onApplyDemoPreset,
  onRestart,
  onExplore,
}) => {
  return (
    <aside
      className="glass-panel"
      style={{
        position: 'absolute',
        top: 16,
        left: 16,
        bottom: 80,
        width: 'min(410px, 36vw)',
        minWidth: 300,
        borderRadius: 18,
        padding: '18px 20px',
        zIndex: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        overflowY: 'auto',
      }}
    >
      {/* Kicker & Title */}
      <div>
        <div className="kicker">{slide.kicker}</div>
        <h1
          style={{
            margin: '6px 0 0',
            fontSize: slide.layout === 'title' || slide.layout === 'thankyou' ? 28 : 22,
            lineHeight: 1.18,
            fontWeight: 800,
            color: '#FFFFFF',
            letterSpacing: '-0.02em',
          }}
        >
          {slide.title}
        </h1>
        {slide.subtitle && (
          <p
            style={{
              margin: '7px 0 0',
              fontSize: 13,
              lineHeight: 1.48,
              color: slide.layout === 'title' ? '#E5A94C' : '#B6C2C6',
              fontWeight: slide.layout === 'title' ? 600 : 400,
            }}
          >
            {slide.subtitle}
          </p>
        )}
      </div>

      {/* Metrics Row (Slide 2) */}
      {slide.metrics && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {slide.metrics.map((m) => {
            const color =
              m.tone === 'amber'
                ? '#F5B841'
                : m.tone === 'danger'
                  ? '#FF6B4A'
                  : '#4AD6C5';
            return (
              <div
                key={m.label}
                style={{
                  background: 'rgba(255,255,255,0.04)',
                  border: `1px solid ${color}44`,
                  borderRadius: 12,
                  padding: '10px 10px',
                }}
              >
                <div className="mono" style={{ fontSize: 22, fontWeight: 800, color }}>
                  {m.value}
                </div>
                <div className="mono" style={{ fontSize: 9.5, color: '#9BAAB0', marginTop: 2 }}>
                  {m.label}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cards List */}
      {slide.cards && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {slide.cards.map((c, idx) => {
            const accent = c.tone === 'amber' ? '#E5A94C' : '#4AD6C5';
            return (
              <div
                key={idx}
                style={{
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255,255,255,0.09)',
                  borderLeft: `3px solid ${accent}`,
                  borderRadius: 11,
                  padding: '10px 12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {c.badge && (
                    <span
                      className="mono"
                      style={{
                        background: `${accent}26`,
                        color: accent,
                        fontSize: 10.5,
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: 6,
                      }}
                    >
                      {c.badge}
                    </span>
                  )}
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: '#FFFFFF' }}>{c.title}</span>
                </div>
                <p style={{ margin: '5px 0 0', fontSize: 12, lineHeight: 1.48, color: '#C2CDD1' }}>
                  {c.body}
                </p>
                {c.footer && (
                  <div className="mono" style={{ fontSize: 9.5, color: accent, marginTop: 6, fontWeight: 700 }}>
                    {c.footer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Bullets List */}
      {slide.bullets && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {slide.bullets.map((b, idx) => (
            <div
              key={idx}
              style={{
                background: 'rgba(255,255,255,0.035)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 10,
                padding: '9px 12px',
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#E5A94C' }}>{b.heading}</div>
              <div style={{ fontSize: 12, color: '#CBD6DA', marginTop: 2, lineHeight: 1.44 }}>{b.text}</div>
            </div>
          ))}
        </div>
      )}

      {/* Feature-Specific Interactive Controls */}
      {slide.layout === 'feature1' && (
        <div
          style={{
            background: 'rgba(14, 21, 25, 0.72)',
            border: '1px solid rgba(229, 169, 76, 0.35)',
            borderRadius: 12,
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div className="mono" style={{ fontSize: 10.5, color: '#F5B841', fontWeight: 700 }}>
            INTERACTIVE 3D SUN-BAKING &amp; CHE DEMO
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className={`btn-pill ${sim.halogenOn ? 'active-uv' : ''}`} onClick={onToggleHalogen}>
              <Sun size={13} />
              75W Halogen UV {sim.halogenOn ? 'ON' : 'OFF'}
            </button>
            <button className={`btn-pill ${sim.cheOn ? 'active-danger' : ''}`} onClick={onToggleChe}>
              <Flame size={13} />
              50W Ceramic Heater {sim.cheOn ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="mono" style={{ fontSize: 11, color: '#B6C2C6' }}>
            BME680 VOC: <strong style={{ color: '#E5A94C' }}>{sim.vocResistanceKOhm.toFixed(1)} kΩ</strong> ({sim.vocAcidityTrend}) •
            Watch the cacao beans &amp; UV/IR emitters react in 3D!
          </div>
        </div>
      )}

      {slide.layout === 'feature2' && (
        <ThermalPreviewCard
          sim={sim}
          onToggleBilinear={onToggleBilinear}
          onToggleHotspot={onToggleHotspot}
        />
      )}

      {slide.layout === 'feature3' && (
        <div
          style={{
            background: 'rgba(14, 21, 25, 0.72)',
            border: '1px solid rgba(74, 214, 197, 0.32)',
            borderRadius: 12,
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div className="mono" style={{ fontSize: 10.5, color: '#4AD6C5', fontWeight: 700 }}>
            SHT45 LIVE EDGE MOISTURE ANALYTICS
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '8px 10px' }}>
              <div style={{ fontSize: 10, color: '#8FA1A8' }}>Moisture Drop Rate (dM/dt)</div>
              <div className="mono" style={{ fontSize: 16, fontWeight: 700, color: '#4AD6C5' }}>
                -{sim.moistureDropRatePctHr.toFixed(2)} %/hr
              </div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '8px 10px' }}>
              <div style={{ fontSize: 10, color: '#8FA1A8' }}>Projected Batch ETA</div>
              <div className="mono" style={{ fontSize: 16, fontWeight: 700, color: '#F5B841' }}>
                {sim.etaDaysRemaining.toFixed(1)} days → 7.2%
              </div>
            </div>
          </div>
        </div>
      )}

      {slide.layout === 'feature4' && (
        <div
          style={{
            background: 'rgba(14, 21, 25, 0.78)',
            border: `1px solid ${
              sim.preflightStatus === 'faulted' ? 'rgba(255,87,51,0.65)' : 'rgba(74,214,197,0.35)'
            }`,
            borderRadius: 12,
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="mono" style={{ fontSize: 10.5, color: '#4AD6C5', fontWeight: 700 }}>
              5-SECOND PRE-FLIGHT DIAGNOSTIC
            </span>
            <span className="mono" style={{ fontSize: 10.5, color: sim.preflightStatus === 'faulted' ? '#FF6B4A' : '#34D399' }}>
              {sim.preflightStatus.toUpperCase()}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {sim.preflightItems.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 11,
                  padding: '4px 7px',
                  borderRadius: 6,
                  background: 'rgba(255,255,255,0.03)',
                }}
              >
                <span style={{ color: '#DCE6EA' }}>{item.label}</span>
                <span
                  className="mono"
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color:
                      item.status === 'ok'
                        ? '#34D399'
                        : item.status === 'fail'
                          ? '#FF5733'
                          : item.status === 'checking'
                            ? '#F5B841'
                            : '#7F8D92',
                  }}
                >
                  {item.status === 'ok'
                    ? '✓ OK'
                    : item.status === 'fail'
                      ? '✗ FAULT'
                      : item.status === 'checking'
                        ? 'SCAN...'
                        : 'READY'}
                </span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn-pill active" onClick={onRunPreflight}>
              <Play size={13} /> Run 5s Pre-Flight Check
            </button>
            <button className="btn-pill active-danger" onClick={onFaultPreflight}>
              <ShieldAlert size={13} /> Test Failsafe Lock
            </button>
          </div>
        </div>
      )}

      {slide.layout === 'feature5' && (
        <div
          style={{
            background: 'rgba(14, 21, 25, 0.72)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: 12,
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div className="mono" style={{ fontSize: 10.5, color: '#38BDF8', fontWeight: 700 }}>
            AIRFLOW &amp; VENTILATION MODE (120MM FAN)
          </div>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <button
              className={`btn-pill ${sim.fanMode === 'extract' ? 'active' : ''}`}
              onClick={() => onSetFanMode('extract')}
            >
              <Fan size={13} /> Active Extraction
            </button>
            <button
              className={`btn-pill ${sim.fanMode === 'aeration' ? 'active' : ''}`}
              onClick={() => onSetFanMode('aeration')}
            >
              <Wind size={13} /> 30-Min Aeration
            </button>
            <button
              className={`btn-pill ${sim.fanMode === 'off' ? 'active-amber' : ''}`}
              onClick={() => onSetFanMode('off')}
            >
              Fan Off
            </button>
          </div>
          <div className="mono" style={{ fontSize: 11, color: '#B6C2C6' }}>
            RH: <strong style={{ color: '#4AD6C5' }}>{sim.relativeHumidity.toFixed(1)}%</strong> •
            Particle stream shows moisture (cyan) &amp; acetic acid VOCs (amber) passing BME680.
          </div>
        </div>
      )}

      {slide.layout === 'feature6' && <BlynkMockupCard sim={sim} />}

      {slide.layout === 'feature7' && (
        <div
          style={{
            background: 'rgba(14, 21, 25, 0.78)',
            border: `1px solid ${sim.blackoutMode ? 'rgba(245,158,11,0.55)' : 'rgba(52,211,153,0.35)'}`,
            borderRadius: 12,
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="mono" style={{ fontSize: 10.5, color: sim.blackoutMode ? '#F59E0B' : '#34D399', fontWeight: 700 }}>
              {sim.blackoutMode ? '⚡ SOLAR + GEL BATTERY BACKUP' : '🔌 220V GRID + SOLAR MPPT'}
            </span>
            <span className="mono" style={{ fontSize: 10.5, color: '#DCE6EA' }}>
              ATS: {sim.atsTransferMs}ms
            </span>
          </div>
          <div className="mono" style={{ fontSize: 11, color: '#C2CDD1' }}>
            Solar Array: <strong>{sim.solarWatts}W</strong> • GEL Bank: <strong>{sim.batteryPct.toFixed(1)}%</strong> •
            Zero ESP32 Reboots
          </div>
          <button
            className={`btn-pill ${sim.blackoutMode ? 'active-amber' : 'active'}`}
            onClick={onToggleBlackout}
          >
            <Zap size={13} />
            {sim.blackoutMode ? 'Restore Utility Grid Mains' : 'Simulate Typhoon Grid Blackout'}
          </button>
        </div>
      )}

      {slide.layout === 'demo' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <MethodologyTabs sim={sim} onApplyDemoPreset={onApplyDemoPreset} />
          <ThermalPreviewCard
            sim={sim}
            onToggleBilinear={onToggleBilinear}
            onToggleHotspot={onToggleHotspot}
          />
        </div>
      )}

      {slide.layout === 'thankyou' && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
          <button className="btn-pill active" onClick={onRestart}>
            <RotateCcw size={14} /> Restart Presentation
          </button>
          <button className="btn-pill active-amber" onClick={onExplore}>
            <Compass size={14} /> Free 3D Explore Mode
          </button>
        </div>
      )}

      {/* Optional Banner / Footnote */}
      {slide.banner && (
        <div
          className="mono"
          style={{
            marginTop: 'auto',
            background: 'rgba(18, 140, 126, 0.25)',
            border: '1px solid rgba(74, 214, 197, 0.35)',
            borderRadius: 10,
            padding: '8px 11px',
            fontSize: 10.5,
            fontWeight: 700,
            color: '#E6FBF8',
            lineHeight: 1.4,
          }}
        >
          {slide.banner}
        </div>
      )}

      {slide.footnote && (
        <div className="mono" style={{ fontSize: 10, color: '#7F8D92', marginTop: 'auto' }}>
          {slide.footnote}
        </div>
      )}

      {/* Quick live telemetry pill at bottom of non-demo slides */}
      {slide.layout !== 'demo' && slide.layout !== 'title' && slide.layout !== 'thankyou' && (
        <div
          className="mono"
          style={{
            marginTop: slide.banner || slide.footnote ? 0 : 'auto',
            paddingTop: 8,
            borderTop: '1px solid rgba(255,255,255,0.08)',
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 10.5,
            color: '#9BAAB0',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Thermometer size={12} color="#F5B841" /> {sim.chamberTempC.toFixed(1)}°C
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Cloud size={12} color="#4AD6C5" /> {sim.relativeHumidity.toFixed(1)}% RH
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {sim.hotspotAlert ? (
              <>
                <AlertTriangle size={12} color="#FF5733" /> OVERRIDE
              </>
            ) : (
              <>
                <CheckCircle2 size={12} color="#34D399" /> {sim.halogenOn ? 'UV' : sim.cheOn ? 'CHE' : 'IDLE'}
              </>
            )}
          </span>
        </div>
      )}
    </aside>
  );
};
