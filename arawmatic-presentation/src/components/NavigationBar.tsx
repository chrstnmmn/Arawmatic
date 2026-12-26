import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, LayoutList, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { SlideDefinition } from '../data/slides';

interface NavigationBarProps {
  slides: SlideDefinition[];
  currentIndex: number;
  exploreMode: boolean;
  onSelectSlide: (index: number) => void;
  onToggleExplore: () => void;
}

export const NavigationBar: React.FC<NavigationBarProps> = ({
  slides,
  currentIndex,
  exploreMode,
  onSelectSlide,
  onToggleExplore,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <>
      {drawerOpen && (
        <div
          className="glass-panel"
          style={{
            position: 'absolute',
            bottom: 78,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'min(640px, calc(100vw - 32px))',
            maxHeight: '55vh',
            overflowY: 'auto',
            borderRadius: 16,
            padding: 12,
            zIndex: 40,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
            gap: 8,
          }}
        >
          {slides.map((s, idx) => (
            <button
              key={s.id}
              onClick={() => {
                onSelectSlide(idx);
                setDrawerOpen(false);
              }}
              style={{
                textAlign: 'left',
                padding: '8px 10px',
                borderRadius: 10,
                border: `1px solid ${idx === currentIndex ? '#4AD6C5' : 'rgba(255,255,255,0.09)'}`,
                background: idx === currentIndex ? 'rgba(18,140,126,0.28)' : 'rgba(255,255,255,0.03)',
                color: '#F5F3EE',
                cursor: 'pointer',
              }}
            >
              <div className="mono" style={{ fontSize: 10, color: '#4AD6C5', fontWeight: 700 }}>
                {String(idx + 1).padStart(2, '0')} • {s.kicker.split('/')[0].trim()}
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 600, marginTop: 2 }}>{s.title}</div>
            </button>
          ))}
        </div>
      )}

      <nav
        className="glass-panel"
        style={{
          position: 'absolute',
          bottom: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 35,
          borderRadius: 14,
          padding: '8px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          maxWidth: 'calc(100vw - 32px)',
        }}
      >
        <button
          className="btn-pill"
          disabled={currentIndex === 0}
          onClick={() => onSelectSlide(Math.max(0, currentIndex - 1))}
        >
          <ChevronLeft size={15} /> Prev
        </button>

        {/* Progress Segments */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {slides.map((s, idx) => (
            <button
              key={s.id}
              onClick={() => onSelectSlide(idx)}
              title={`${idx + 1}. ${s.title}`}
              style={{
                width: idx === currentIndex ? 22 : 9,
                height: 7,
                borderRadius: 99,
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                background:
                  idx === currentIndex
                    ? '#4AD6C5'
                    : idx < currentIndex
                      ? 'rgba(74, 214, 197, 0.45)'
                      : 'rgba(255,255,255,0.16)',
              }}
            />
          ))}
        </div>

        <button
          className="btn-pill active"
          disabled={currentIndex === slides.length - 1}
          onClick={() => onSelectSlide(Math.min(slides.length - 1, currentIndex + 1))}
        >
          Next <ChevronRight size={15} />
        </button>

        <div className="mono" style={{ fontSize: 11.5, color: '#DCE6EA', padding: '0 4px', whiteSpace: 'nowrap' }}>
          {String(currentIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
        </div>

        <button className={`btn-pill ${drawerOpen ? 'active' : ''}`} onClick={() => setDrawerOpen((v) => !v)}>
          <LayoutList size={13} /> Index
        </button>

        <button
          className={`btn-pill ${exploreMode ? 'active-amber' : ''}`}
          onClick={onToggleExplore}
          title="Toggle full-screen 3D Explore Mode (Shortcut: E)"
        >
          {exploreMode ? <PanelLeftOpen size={13} /> : <PanelLeftClose size={13} />}
          {exploreMode ? 'Show Slide' : '3D Explore'}
        </button>

        <span
          className="mono"
          style={{
            fontSize: 10,
            color: '#7F8D92',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            whiteSpace: 'nowrap',
          }}
        >
          <Compass size={11} /> Drag to orbit
        </span>
      </nav>
    </>
  );
};
