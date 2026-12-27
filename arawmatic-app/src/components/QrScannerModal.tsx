import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { ActionButton } from "./ActionButton";
import { QrIcon } from "./BareIcons";

interface QrScannerModalProps {
  open: boolean;
  title: string;
  hint: string;
  deniedMsg: string;
  unsupportedMsg: string;
  closeLabel: string;
  onDetected: (token: string) => void;
  onClose: () => void;
}

function extractPairingToken(raw: string): string {
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    const qTok = parsed.searchParams.get("token");
    if (qTok && qTok.trim().length > 0) {
      return qTok.trim();
    }
  } catch {
    // Raw token string (not a URL)
  }
  return trimmed;
}

export function QrScannerModal({
  open,
  title,
  hint,
  deniedMsg,
  unsupportedMsg,
  closeLabel,
  onDetected,
  onClose,
}: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;

    const stopTracks = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        stream = null;
      }
    };

    const startCamera = async () => {
      setErrorMsg(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg(unsupportedMsg);
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (!active) {
          stopTracks();
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        const scanLoop = () => {
          if (!active) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            const targetW = Math.min(480, v.videoWidth);
            const scale = targetW / v.videoWidth;
            const targetH = Math.round(v.videoHeight * scale);
            c.width = targetW;
            c.height = targetH;
            const ctx = c.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, targetW, targetH);
              const imgData = ctx.getImageData(0, 0, targetW, targetH);
              const code = jsQR(imgData.data, targetW, targetH, {
                inversionAttempts: "dontInvert",
              });
              if (code && code.data) {
                const token = extractPairingToken(code.data);
                if (token) {
                  if ("vibrate" in navigator) {
                    navigator.vibrate(35);
                  }
                  stopTracks();
                  onDetected(token);
                  return;
                }
              }
            }
          }
          timerId = window.setTimeout(scanLoop, 100);
        };
        timerId = window.setTimeout(scanLoop, 150);
      } catch {
        if (active) setErrorMsg(deniedMsg);
      }
    };

    startCamera();
    return () => {
      active = false;
      stopTracks();
    };
  }, [open, deniedMsg, unsupportedMsg, onDetected]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop modal-backdrop--center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="phase-header">
          <h2 className="phase-title" style={{ flex: 1, minWidth: 0 }}>{title}</h2>
          <QrIcon size={22} color="var(--sig-amber)" />
        </div>

        {errorMsg ? (
          <div className="banner banner--danger" role="alert">
            <span className="banner-sub" style={{ color: "#f6d5d2" }}>
              {errorMsg}
            </span>
          </div>
        ) : (
          <div
            style={{
              position: "relative",
              width: "100%",
              aspectRatio: "1 / 1",
              borderRadius: "var(--r-card)",
              overflow: "hidden",
              backgroundColor: "var(--bg-viewport)",
            }}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
            {/* Minimal amber corner reticle */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: "16%",
                pointerEvents: "none",
              }}
            >
              <span style={{ position: "absolute", top: 0, left: 0, width: 28, height: 28, borderTop: "3px solid #D4842A", borderLeft: "3px solid #D4842A", borderTopLeftRadius: 6 }} />
              <span style={{ position: "absolute", top: 0, right: 0, width: 28, height: 28, borderTop: "3px solid #D4842A", borderRight: "3px solid #D4842A", borderTopRightRadius: 6 }} />
              <span style={{ position: "absolute", bottom: 0, left: 0, width: 28, height: 28, borderBottom: "3px solid #D4842A", borderLeft: "3px solid #D4842A", borderBottomLeftRadius: 6 }} />
              <span style={{ position: "absolute", bottom: 0, right: 0, width: 28, height: 28, borderBottom: "3px solid #D4842A", borderRight: "3px solid #D4842A", borderBottomRightRadius: 6 }} />
            </div>
            <canvas ref={canvasRef} style={{ display: "none" }} />
          </div>
        )}

        <p className="small-dim" style={{ textAlign: "center" }}>
          {hint}
        </p>

        <ActionButton variant="secondary" compact title={closeLabel} onClick={onClose} />
      </div>
    </div>
  );
}
