import React from 'react';
import { Bell, Smartphone, Wifi } from 'lucide-react';
import { SimulationState } from '../simulation/arawmaticSim';

interface BlynkMockupCardProps {
  sim: SimulationState;
}

export const BlynkMockupCard: React.FC<BlynkMockupCardProps> = ({ sim }) => {
  return (
    <div
      style={{
        background: 'linear-gradient(180deg, #10191E 0%, #162228 100%)',
        border: '1.5px solid rgba(74, 214, 197, 0.32)',
        borderRadius: 16,
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Smartphone size={14} color="#4AD6C5" />
          <span style={{ fontSize: 12, fontWeight: 700, color: '#FFFFFF' }}>Blynk IoT Mobile App</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: '#34D399' }} className="mono">
          <Wifi size={12} /> 2.4GHz SYNC (&lt;5s)
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 7 }}>
        <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '7px 9px' }}>
          <div style={{ fontSize: 10, color: '#8FA1A8' }}>Chamber Temp</div>
          <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#F5B841' }}>
            {sim.chamberTempC.toFixed(1)} °C
          </div>
        </div>
        <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '7px 9px' }}>
          <div style={{ fontSize: 10, color: '#8FA1A8' }}>Internal RH</div>
          <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#4AD6C5' }}>
            {sim.relativeHumidity.toFixed(1)} %
          </div>
        </div>
        <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '7px 9px' }}>
          <div style={{ fontSize: 10, color: '#8FA1A8' }}>VOC Resistance</div>
          <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#E5A94C' }}>
            {sim.vocResistanceKOhm.toFixed(1)} kΩ
          </div>
        </div>
        <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '7px 9px' }}>
          <div style={{ fontSize: 10, color: '#8FA1A8' }}>Bean Moisture</div>
          <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#34D399' }}>
            {sim.beanMoisturePct.toFixed(1)} %
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          background: 'rgba(18, 140, 126, 0.18)',
          border: '1px solid rgba(74, 214, 197, 0.25)',
          borderRadius: 8,
          padding: '6px 9px',
          fontSize: 11,
          color: '#D5E5E8',
        }}
      >
        <Bell size={13} color="#4AD6C5" style={{ flexShrink: 0 }} />
        <span>
          SPIFFS Checkpoint: <strong className="mono">{sim.spiffsLastSave}</strong> • Push Alert Ready
        </span>
      </div>
    </div>
  );
};
