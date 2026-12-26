import { useCallback, useEffect, useRef, useState } from 'react';
import { SLIDES, CutawayMode, FanMode } from './data/slides';
import { ArawmaticScene, ProjectedPin } from './scene/ArawmaticScene';
import {
  SimulationState,
  createInitialPreflightItems,
  createInitialSimulationState,
} from './simulation/arawmaticSim';
import { HardwareInspector } from './components/HardwareInspector';
import { NavigationBar } from './components/NavigationBar';
import { SimulationControls } from './components/SimulationControls';
import { SlideOverlay } from './components/SlideOverlay';

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<ArawmaticScene | null>(null);
  const simRef = useRef<SimulationState>(createInitialSimulationState());

  const [slideIdx, setSlideIdx] = useState(0);
  const slideIdxRef = useRef(0);
  slideIdxRef.current = slideIdx;

  const [simSnapshot, setSimSnapshot] = useState<SimulationState>(() => ({ ...simRef.current }));
  const [pins, setPins] = useState<ProjectedPin[]>([]);
  const [showPins, setShowPins] = useState(true);
  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);
  const [exploreMode, setExploreMode] = useState(false);
  const exploreModeRef = useRef(false);
  exploreModeRef.current = exploreMode;

  const currentSlide = SLIDES[slideIdx];

  const applySlidePreset = useCallback((idx: number) => {
    const slide = SLIDES[idx];
    const p = slide.scenePreset;
    const s = simRef.current;
    s.doorOpen = p.doorOpen;
    s.cutawayMode = p.cutawayMode;
    s.topLidOpen = p.topLidOpen;
    s.showDimensions = p.showDimensions;
    s.showSolarUPS = p.showSolarUPS;
    s.showThermalOverlay = p.showThermalOverlay;
    s.thermalCamActive = p.thermalCamActive;
    s.halogenOn = p.halogenOn;
    s.cheOn = p.cheOn;
    s.fanMode = p.fanMode;
    s.injectHotspot = p.injectHotspot;
    s.blackoutMode = p.blackoutMode;
    s.overrideReason = null;
    s.hotspotAlert = false;
    s.mode = p.halogenOn ? 'daytime_uv' : p.cheOn ? 'passing_cloud' : p.fanMode === 'aeration' ? 'aeration' : 'idle';

    setSimSnapshot({ ...s });
    setSelectedCompId(null);
    sceneRef.current?.flyTo(slide.cameraPreset);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new ArawmaticScene(container, {
      getSimState: () => simRef.current,
      getHighlightIds: () => SLIDES[slideIdxRef.current].scenePreset.highlightIds,
      getExploreMode: () => exploreModeRef.current,
      onSimTick: (snap) => setSimSnapshot(snap),
      onPinsProjected: (projected) => setPins(projected),
      onSelectComponent: (id) => setSelectedCompId(id),
    });

    sceneRef.current = scene;
    applySlidePreset(0);

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [applySlidePreset]);

  const goToSlide = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(SLIDES.length - 1, idx));
      setSlideIdx(clamped);
      applySlidePreset(clamped);
    },
    [applySlidePreset]
  );

  // Keyboard navigation (ArrowLeft / ArrowRight / E for Explore)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goToSlide(slideIdxRef.current + 1);
      else if (e.key === 'ArrowLeft') goToSlide(slideIdxRef.current - 1);
      else if (e.key.toLowerCase() === 'e') setExploreMode((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goToSlide]);

  // Interactive handlers mutating simRef cleanly
  const syncSnap = () => setSimSnapshot({ ...simRef.current });

  const handleToggleHalogen = () => {
    const s = simRef.current;
    s.halogenOn = !s.halogenOn;
    if (s.halogenOn) {
      s.cheOn = false;
      s.injectHotspot = false;
      s.hotspotAlert = false;
      s.overrideReason = null;
      s.mode = 'daytime_uv';
    } else if (!s.cheOn) {
      s.mode = 'idle';
    }
    syncSnap();
  };

  const handleToggleChe = () => {
    const s = simRef.current;
    s.cheOn = !s.cheOn;
    if (s.cheOn) {
      s.halogenOn = false;
      s.mode = 'passing_cloud';
    } else if (!s.halogenOn) {
      s.mode = 'idle';
    }
    syncSnap();
  };

  const handleSetFanMode = (mode: FanMode) => {
    simRef.current.fanMode = mode;
    syncSnap();
  };

  const handleCycleFan = () => {
    const order: FanMode[] = ['extract', 'aeration', 'off'];
    const next = order[(order.indexOf(simRef.current.fanMode) + 1) % order.length];
    simRef.current.fanMode = next;
    syncSnap();
  };

  const handleToggleThermal = () => {
    const s = simRef.current;
    if (!s.thermalCamActive || !s.showThermalOverlay) {
      s.thermalCamActive = true;
      s.showThermalOverlay = true;
    } else {
      s.showThermalOverlay = false;
    }
    syncSnap();
  };

  const handleToggleBilinear = () => {
    simRef.current.bilinearSmooth = !simRef.current.bilinearSmooth;
    syncSnap();
  };

  const handleToggleHotspot = () => {
    const s = simRef.current;
    s.injectHotspot = !s.injectHotspot;
    if (s.injectHotspot) {
      s.thermalCamActive = true;
      s.showThermalOverlay = true;
      s.halogenOn = true;
    } else {
      s.hotspotAlert = false;
      s.overrideReason = null;
    }
    syncSnap();
  };

  const handleRunPreflight = () => {
    const s = simRef.current;
    s.preflightItems = createInitialPreflightItems();
    s.preflightProgress = 0;
    s.preflightStatus = 'running';
    s.mode = 'preflight';
    syncSnap();
  };

  const handleFaultPreflight = () => {
    const s = simRef.current;
    const items = createInitialPreflightItems();
    items[0].status = 'ok';
    items[1].status = 'ok';
    items[2].status = 'fail'; // BME680 open wire fault simulation
    items[3].status = 'ok';
    items[4].status = 'fail';
    s.preflightItems = items;
    s.preflightProgress = 100;
    s.preflightStatus = 'faulted';
    s.mode = 'fault_lock';
    s.halogenOn = false;
    s.cheOn = false;
    s.fanMode = 'off';
    syncSnap();
  };

  const handleToggleBlackout = () => {
    simRef.current.blackoutMode = !simRef.current.blackoutMode;
    syncSnap();
  };

  const handleApplyDemoPreset = (preset: 'uv' | 'cloud' | 'hotspot' | 'aeration' | 'blackout') => {
    const s = simRef.current;
    if (preset === 'uv') {
      s.injectHotspot = false;
      s.hotspotAlert = false;
      s.overrideReason = null;
      s.halogenOn = true;
      s.cheOn = false;
      s.fanMode = 'extract';
      s.mode = 'daytime_uv';
    } else if (preset === 'cloud') {
      s.injectHotspot = false;
      s.hotspotAlert = false;
      s.overrideReason = null;
      s.halogenOn = false;
      s.cheOn = true;
      s.fanMode = 'extract';
      s.mode = 'passing_cloud';
    } else if (preset === 'hotspot') {
      s.injectHotspot = true;
      s.thermalCamActive = true;
      s.showThermalOverlay = true;
      s.halogenOn = true;
    } else if (preset === 'aeration') {
      s.injectHotspot = false;
      s.hotspotAlert = false;
      s.overrideReason = null;
      s.halogenOn = false;
      s.cheOn = false;
      s.fanMode = 'aeration';
      s.mode = 'aeration';
    } else if (preset === 'blackout') {
      s.blackoutMode = !s.blackoutMode;
    }
    syncSnap();
  };

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      {/* 3D WebGL Canvas Viewport */}
      <div
        ref={mountRef}
        style={{
          position: 'absolute',
          inset: 0,
          cursor: 'grab',
        }}
      />

      {/* Top-Right 3D Controls & Hardware Toggles */}
      <SimulationControls
        sim={simSnapshot}
        showPins={showPins}
        exploreMode={exploreMode}
        onSetCutaway={(mode: CutawayMode) => {
          simRef.current.cutawayMode = mode;
          syncSnap();
        }}
        onToggleDoor={() => {
          simRef.current.doorOpen = !simRef.current.doorOpen;
          syncSnap();
        }}
        onToggleTopLid={() => {
          simRef.current.topLidOpen = !simRef.current.topLidOpen;
          syncSnap();
        }}
        onTogglePins={() => setShowPins((v) => !v)}
        onResetCamera={() => sceneRef.current?.flyTo(currentSlide.cameraPreset)}
        onToggleHalogen={handleToggleHalogen}
        onToggleChe={handleToggleChe}
        onCycleFan={handleCycleFan}
        onToggleThermal={handleToggleThermal}
        onToggleHotspot={handleToggleHotspot}
        onToggleBlackout={handleToggleBlackout}
      />

      {/* Left Slide Presentation Overlay */}
      {!exploreMode && (
        <SlideOverlay
          slide={currentSlide}
          sim={simSnapshot}
          onToggleHalogen={handleToggleHalogen}
          onToggleChe={handleToggleChe}
          onSetFanMode={handleSetFanMode}
          onToggleBilinear={handleToggleBilinear}
          onToggleHotspot={handleToggleHotspot}
          onRunPreflight={handleRunPreflight}
          onFaultPreflight={handleFaultPreflight}
          onToggleBlackout={handleToggleBlackout}
          onApplyDemoPreset={handleApplyDemoPreset}
          onRestart={() => goToSlide(0)}
          onExplore={() => setExploreMode(true)}
        />
      )}

      {/* 3D Projected Pins & Floating Component Inspector */}
      <HardwareInspector
        pins={pins}
        showPins={showPins}
        selectedId={selectedCompId}
        onSelect={setSelectedCompId}
      />

      {/* Bottom Slide Navigation Bar */}
      <NavigationBar
        slides={SLIDES}
        currentIndex={slideIdx}
        exploreMode={exploreMode}
        onSelectSlide={goToSlide}
        onToggleExplore={() => setExploreMode((v) => !v)}
      />
    </div>
  );
}

export default App;
