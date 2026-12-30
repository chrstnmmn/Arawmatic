import { useCallback, useEffect, useRef, useState } from "react";

const HOLD_DURATION_MS = 3000;

interface HoldToStopButtonProps {
  idleTitle: string;
  idleSubtitle?: string;
  holdingLabel: (secLeft: number) => string;
  stoppingLabel: string;
  holdingSubtitle?: string;
  disabled?: boolean;
  onComplete: () => void;
}

/**
 * Exact Figma M-P2 dual-layer clipped 3s Hold-to-Stop sweep:
 * - Base layer: crimson #B83832 (#8C2824 while holding) with #F1F3F6 text
 * - Clipped overlay: #ECEFF4 sweeping left→right with identical centered #0B0D10 text
 * - Releases cleanly if user lifts finger early. NO PIN required.
 */
export function HoldToStopButton({
  idleTitle,
  idleSubtitle,
  holdingLabel,
  stoppingLabel,
  holdingSubtitle,
  disabled = false,
  onComplete,
}: HoldToStopButtonProps) {
  const [progress, setProgress] = useState(0); // 0..100
  const [holding, setHolding] = useState(false);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  const stopHolding = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    startRef.current = null;
    setHolding(false);
    setProgress(0);
    completedRef.current = false;
  }, []);

  useEffect(() => stopHolding, [stopHolding]);

  const tick = useCallback(() => {
    if (startRef.current === null) return;
    const elapsed = performance.now() - startRef.current;
    const pct = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
    setProgress(pct);

    if (elapsed >= HOLD_DURATION_MS) {
      if (!completedRef.current) {
        completedRef.current = true;
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate(40);
        }
        stopHolding();
        onComplete();
      }
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [onComplete, stopHolding]);

  const beginHolding = useCallback(() => {
    if (disabled || holding) return;
    completedRef.current = false;
    startRef.current = performance.now();
    setHolding(true);
    setProgress(0);
    rafRef.current = requestAnimationFrame(tick);
  }, [disabled, holding, tick]);

  const secondsLeft = Math.max(1, Math.ceil(((100 - progress) / 100) * (HOLD_DURATION_MS / 1000)));
  const activeTitle = !holding
    ? idleTitle
    : progress >= 95
      ? stoppingLabel
      : holdingLabel(secondsLeft);
  const activeSubtitle = holding ? holdingSubtitle : idleSubtitle;

  return (
    <button
      type="button"
      disabled={disabled}
      className={`hold-btn${holding ? " hold-btn--holding" : ""}`}
      aria-label={idleSubtitle ? `${idleTitle}. ${idleSubtitle}` : idleTitle}
      onPointerDown={(e) => {
        if (disabled) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        beginHolding();
      }}
      onPointerUp={stopHolding}
      onPointerCancel={stopHolding}
      onPointerLeave={stopHolding}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          beginHolding();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") {
          stopHolding();
        }
      }}
    >
      <span className="hold-layer hold-layer--base" aria-hidden="true">
        <span className="btn-title">{activeTitle}</span>
        {activeSubtitle && <span className="btn-sub">{activeSubtitle}</span>}
      </span>

      <span
        className="hold-layer hold-layer--sweep"
        aria-hidden="true"
        style={{ clipPath: `inset(0 ${100 - progress}% 0 0)` }}
      >
        <span className="btn-title">{activeTitle}</span>
        {activeSubtitle && <span className="btn-sub">{activeSubtitle}</span>}
      </span>
    </button>
  );
}
