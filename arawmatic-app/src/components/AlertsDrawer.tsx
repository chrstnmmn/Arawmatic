import { useState } from "react";
import type { AlertLogItem, AppLanguage } from "../../shared/types";
import { ActionButton } from "./ActionButton";
import { AlertIcon, CheckIcon } from "./BareIcons";

interface AlertsDrawerProps {
  open: boolean;
  alerts: AlertLogItem[];
  language: AppLanguage;
  title: string;
  markReadLabel: string;
  clearAllLabel: string;
  emptyLabel: string;
  closeLabel: string;
  onMarkRead: () => Promise<void> | void;
  onClearAll: () => Promise<void> | void;
  onClose: () => void;
}

function formatAlertTime(ts: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts * 1000).toLocaleDateString();
}

export function AlertsDrawer({
  open,
  alerts,
  language,
  title,
  markReadLabel,
  clearAllLabel,
  emptyLabel,
  closeLabel,
  onMarkRead,
  onClearAll,
  onClose,
}: AlertsDrawerProps) {
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const hasUnread = alerts.some((a) => !a.acknowledged);

  const runAction = async (fn: () => Promise<void> | void) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="section-title">{title}</h2>
          <button
            type="button"
            className="small-dim"
            style={{ fontWeight: 700, color: "var(--tx-primary)" }}
            onClick={onClose}
          >
            {closeLabel}
          </button>
        </div>

        {alerts.length === 0 ? (
          <div className="card">
            <span className="muted-text">{emptyLabel}</span>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {alerts.map((a) => {
              const isDanger = a.severity === "danger";
              const isOk = a.severity === "ok";
              const iconColor = isDanger
                ? "var(--sig-danger)"
                : isOk
                  ? "var(--sig-ok)"
                  : "var(--sig-cool)";
              return (
                <div key={a.id} className="card" style={{ gap: 4 }}>
                  <div className="edge-row">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        minWidth: 0,
                        flex: 1,
                        flexWrap: "wrap",
                      }}
                    >
                      {!a.acknowledged && (
                        <span
                          aria-hidden="true"
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            backgroundColor: iconColor,
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: "var(--tx-primary)",
                        }}
                      >
                        {language === "tl_en" ? a.titleTl : a.titleEn}
                      </span>
                      <span className="small-dim">• {formatAlertTime(a.createdAt)}</span>
                    </div>
                    {isOk ? (
                      <CheckIcon size={16} color={iconColor} />
                    ) : (
                      <AlertIcon size={16} color={iconColor} />
                    )}
                  </div>
                  <span className="small-dim">
                    {language === "tl_en" ? a.bodyTl : a.bodyEn}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {alerts.length > 0 &&
          (hasUnread ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <ActionButton
                variant="secondary"
                compact
                title={markReadLabel}
                disabled={busy}
                onClick={() => void runAction(onMarkRead)}
              />
              <ActionButton
                variant="danger"
                compact
                title={clearAllLabel}
                disabled={busy}
                onClick={() => void runAction(onClearAll)}
              />
            </div>
          ) : (
            <ActionButton
              variant="danger"
              compact
              title={clearAllLabel}
              disabled={busy}
              onClick={() => void runAction(onClearAll)}
            />
          ))}
      </div>
    </div>
  );
}
