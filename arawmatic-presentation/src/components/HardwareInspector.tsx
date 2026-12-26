import React from 'react';
import { X, Cpu } from 'lucide-react';
import { HARDWARE_COMPONENTS } from '../data/hardwareSpecs';
import { ProjectedPin } from '../scene/ArawmaticScene';

interface HardwareInspectorProps {
  pins: ProjectedPin[];
  showPins: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

export const HardwareInspector: React.FC<HardwareInspectorProps> = ({
  pins,
  showPins,
  selectedId,
  onSelect,
}) => {
  const spec = selectedId ? HARDWARE_COMPONENTS[selectedId] : null;

  return (
    <>
      {/* 3D-Projected Hardware Callout Pins */}
      {showPins &&
        pins.map((pin) =>
          pin.visible ? (
            <button
              key={pin.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(selectedId === pin.id ? null : pin.id);
              }}
              style={{
                position: 'absolute',
                left: pin.x,
                top: pin.y,
                transform: 'translate(-50%, -50%)',
                zIndex: 15,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '3px 9px 3px 6px',
                borderRadius: 999,
                border: `1px solid ${pin.accentColor}`,
                background: selectedId === pin.id ? pin.accentColor : 'rgba(14, 20, 24, 0.86)',
                color: selectedId === pin.id ? '#0C1114' : '#F5F3EE',
                fontSize: 10.5,
                fontWeight: 700,
                fontFamily: 'var(--font-mono)',
                cursor: 'pointer',
                backdropFilter: 'blur(8px)',
                boxShadow: `0 4px 16px rgba(0,0,0,0.45)`,
                whiteSpace: 'nowrap',
              }}
            >
              <span
                className="pin-pulse"
                style={{
                  position: 'relative',
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  background: selectedId === pin.id ? '#0C1114' : pin.accentColor,
                  color: pin.accentColor,
                  display: 'inline-block',
                }}
              />
              {pin.label}
            </button>
          ) : null
        )}

      {/* Floating Detailed Hardware Spec Card */}
      {spec && (
        <div
          className="glass-panel"
          style={{
            position: 'absolute',
            right: 20,
            bottom: 84,
            width: 340,
            maxWidth: 'calc(100vw - 40px)',
            borderRadius: 14,
            padding: 14,
            zIndex: 30,
            borderColor: spec.accentColor,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <div className="mono" style={{ fontSize: 10, color: spec.accentColor, fontWeight: 700 }}>
                {spec.subsystem.toUpperCase()}  •  {spec.location}
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#FFFFFF', marginTop: 2 }}>{spec.name}</div>
            </div>
            <button
              onClick={() => onSelect(null)}
              aria-label="Close component inspector"
              style={{
                background: 'rgba(255,255,255,0.08)',
                border: 'none',
                borderRadius: 8,
                color: '#DCE6EA',
                width: 26,
                height: 26,
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
              }}
            >
              <X size={14} />
            </button>
          </div>

          <div
            className="mono"
            style={{
              marginTop: 8,
              padding: '5px 8px',
              borderRadius: 7,
              background: 'rgba(255,255,255,0.05)',
              fontSize: 10.5,
              color: '#DCE6EA',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Cpu size={12} color={spec.accentColor} style={{ flexShrink: 0 }} />
            <span>{spec.pinoutOrRating}</span>
          </div>

          <p style={{ fontSize: 12, color: '#C8D3D6', lineHeight: 1.45, margin: '8px 0' }}>{spec.role}</p>

          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11, color: '#A3B1B6', lineHeight: 1.45 }}>
            {spec.keySpecs.map((item, i) => (
              <li key={i} style={{ marginBottom: 2 }}>
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
};
