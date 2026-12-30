import { ActionButton } from "./ActionButton";
import { AlertIcon } from "./BareIcons";

interface StopConfirmModalProps {
  open: boolean;
  title: string;
  body: string;
  cancelLabel: string;
  cancelSub?: string;
  confirmLabel: string;
  confirmSub?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * M12 Stop Confirmation Modal — NO PIN required!
 * Flat borderless #171C22 modal with high-contrast CANCEL (light) and YES, STOP (danger).
 */
export function StopConfirmModal({
  open,
  title,
  body,
  cancelLabel,
  cancelSub,
  confirmLabel,
  confirmSub,
  busy = false,
  onCancel,
  onConfirm,
}: StopConfirmModalProps) {
  if (!open) return null;

  return (
    <div
      className="modal-backdrop modal-backdrop--center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stop-modal-title"
      onClick={onCancel}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="phase-header">
          <h2 id="stop-modal-title" className="phase-title" style={{ flex: 1, minWidth: 0 }}>
            {title}
          </h2>
          <AlertIcon size={24} color="var(--sig-danger)" />
        </div>
        <p className="muted-text">{body}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <ActionButton
            variant="light"
            title={cancelLabel}
            {...(cancelSub ? { subtitle: cancelSub } : {})}
            disabled={busy}
            onClick={onCancel}
          />
          <ActionButton
            variant="danger"
            title={confirmLabel}
            {...(confirmSub ? { subtitle: confirmSub } : {})}
            disabled={busy}
            onClick={onConfirm}
          />
        </div>
      </div>
    </div>
  );
}
