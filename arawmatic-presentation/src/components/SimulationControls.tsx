import React from 'react';
import {
  Camera,
  DoorOpen,
  Eye,
  Fan,
  Flame,
  Layers,
  MapPin,
  Radio,
  RotateCcw,
  Sun,
  Zap,
} from 'lucide-react';
import { CutawayMode, FanMode } from '../data/slides';
import { SimulationState } from '../simulation/arawmaticSim';

interface SimulationControlsProps {
  sim: SimulationState;
  showPins: boolean;
  exploreMode: boolean;
  onSetCutaway: (mode: CutawayMode) => void;
  onToggleDoor: () => void;
  onToggleTopLid: () => void;
  onTogglePins: () => void;
  onResetCamera: () => void;
  onToggleHalogen: () => void;
  onToggleChe: () => void;
  onCycleFan: () => void;
  onToggleThermal: () => void;
  onToggleHotspot: () => void;
  onToggleBlackout: () => void;
}

const fanLabel = (m: FanMode) =>
  m === 'extract' ? 'Fan: Extract' : m === 'aeration' ? 'Fan: Aeration' : 'Fan: Off';

export const SimulationControls: React.FC<SimulationControlsProps> = ({
  sim,
  showPins,
  exploreMode,
  onSetCutaway,
  onToggleDoor,
  onToggleTopLid,
  onTogglePins,
  onResetCamera,
  onToggleHalogen,
  onToggleChe,
  onCycleFan,
  onToggleThermal,
  onToggleHotspot,
  onToggleBlackout,
}) => {
  return (
    <div
      className="controls-bar"
      style={{
        position: 'absolute',
        top: 16,
        right: 16,
        maxWidth: exploreMode ? 'calc(100vw - 32px)' : 'calc(100vw - max(300px, min(410px, 36vw)) - 44px)',
        zIndex: 20,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 7,
        pointerEvents: 'none',
      }}
    >
      {/* Enclosure / Camera Controls */}
      <div
        className="glass-panel-subtle"
        style={{
          pointerEvents: 'auto',
          borderRadius: 12,
          padding: 6,
          display: 'flex',
          gap: 5,
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
        }}
      >
        {(['solid', 'cutaway', 'xray'] as CutawayMode[]).map((m) => (
          <button
            key={m}
            className={`btn-pill ${sim.cutawayMode === m ? 'active' : ''}`}
            onClick={() => onSetCutaway(m)}
            title={`Switch enclosure to ${m} view`}
          >
            {m === 'solid' ? <Layers size={12} /> : <Eye size={12} />}
            {m === 'solid' ? 'Solid' : m === 'cutaway' ? 'Cutaway' : 'X-Ray'}
          </button>
        ))}

        <button className={`btn-pill ${sim.doorOpen ? 'active' : ''}`} onClick={onToggleDoor}>
          <DoorOpen size={12} /> Door
        </button>

        <button className={`btn-pill ${sim.topLidOpen ? 'active' : ''}`} onClick={onToggleTopLid}>
          Top Lid
        </button>

        <button className={`btn-pill ${showPins ? 'active' : ''}`} onClick={onTogglePins}>
          <MapPin size={12} /> Pins
        </button>

        <button className="btn-pill" onClick={onResetCamera} title="Reset camera to slide preset">
          <RotateCcw size={12} /> Reset View
        </button>
      </div>

      {/* Live Hardware Simulation Triggers */}
      <div
        className="glass-panel-subtle"
        style={{
          pointerEvents: 'auto',
          borderRadius: 12,
          padding: 6,
          display: 'flex',
          gap: 5,
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
        }}
      >
        <button className={`btn-pill ${sim.halogenOn ? 'active-uv' : ''}`} onClick={onToggleHalogen}>
          <Sun size={12} /> UV Bulb
        </button>
        <button className={`btn-pill ${sim.cheOn ? 'active-danger' : ''}`} onClick={onToggleChe}>
          <Flame size={12} /> 50W CHE
        </button>
        <button className={`btn-pill ${sim.fanMode !== 'off' ? 'active' : ''}`} onClick={onCycleFan}>
          <Fan size={12} /> {fanLabel(sim.fanMode)}
        </button>
        <button
          className={`btn-pill ${sim.showThermalOverlay && sim.thermalCamActive ? 'active-amber' : ''}`}
          onClick={onToggleThermal}
        >
          <Camera size={12} /> Thermal Map
        </button>
        <button className={`btn-pill ${sim.injectHotspot ? 'active-danger' : ''}`} onClick={onToggleHotspot}>
          <Radio size={12} /> Hotspot &gt;40°C
        </button>
        <button className={`btn-pill ${sim.blackoutMode ? 'active-amber' : ''}`} onClick={onToggleBlackout}>
          <Zap size={12} /> Blackout ATS
        </button>
      </div>
    </div>
  );
};
