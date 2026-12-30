import { BellIcon } from "./BareIcons";

interface TopAppBarProps {
  unitName: string;
  statusText: string;
  statusTone: "ok" | "amber" | "cool" | "danger" | "muted";
  unreadCount: number;
  alertsDisabled?: boolean;
  onOpenAlerts: () => void;
}

export function TopAppBar({
  unitName,
  statusText,
  statusTone,
  unreadCount,
  alertsDisabled = false,
  onOpenAlerts,
}: TopAppBarProps) {
  const dotClass =
    statusTone === "ok"
      ? "status-dot"
      : `status-dot status-dot--${statusTone}`;

  return (
    <header className="topbar">
      <div className="topbar-title-group">
        <div className="topbar-unit">{unitName}</div>
        <div className="topbar-status-row">
          <span className={dotClass} aria-hidden="true" />
          <span>{statusText}</span>
        </div>
      </div>

      <button
        type="button"
        className="topbar-bell"
        disabled={alertsDisabled}
        aria-label={unreadCount > 0 ? `Alerts (${unreadCount} unread)` : "Alerts"}
        onClick={onOpenAlerts}
      >
        <BellIcon size={20} color="var(--tx-primary)" />
        {unreadCount > 0 && <span className="bell-badge-dot" aria-hidden="true" />}
      </button>
    </header>
  );
}
