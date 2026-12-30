import { ChartIcon, LiveIcon, SettingsIcon, ThermalIcon } from "./BareIcons";

export type AppTab = "live" | "thermal" | "history" | "settings";

interface BottomTabBarProps {
  activeTab: AppTab;
  labels: Record<AppTab, string>;
  lockedToLive?: boolean;
  onSelect: (tab: AppTab) => void;
}

export function BottomTabBar({
  activeTab,
  labels,
  lockedToLive = false,
  onSelect,
}: BottomTabBarProps) {
  const items: { id: AppTab; icon: (active: boolean) => JSX.Element }[] = [
    {
      id: "live",
      icon: (a) => (
        <LiveIcon
          size={20}
          color={a ? "currentColor" : "var(--tx-muted)"}
          className={a ? "icon-breathe icon-breathe--nav" : undefined}
        />
      ),
    },
    {
      id: "thermal",
      icon: (a) => (
        <ThermalIcon
          size={20}
          color={a ? "currentColor" : "var(--tx-muted)"}
          className={a ? "icon-breathe icon-breathe--nav" : undefined}
        />
      ),
    },
    {
      id: "history",
      icon: (a) => (
        <ChartIcon
          size={20}
          color={a ? "currentColor" : "var(--tx-muted)"}
          className={a ? "icon-breathe icon-breathe--nav" : undefined}
        />
      ),
    },
    {
      id: "settings",
      icon: (a) => (
        <SettingsIcon
          size={20}
          color={a ? "currentColor" : "var(--tx-muted)"}
          className={a ? "icon-breathe icon-breathe--nav" : undefined}
        />
      ),
    },
  ];

  const activeIndex = Math.max(0, items.findIndex((item) => item.id === activeTab));

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      <div
        className="bottom-nav-indicator"
        style={{ transform: `translateX(${activeIndex * 100}%)` }}
        aria-hidden="true"
      />
      {items.map((item) => {
        const active = item.id === activeTab;
        const isLocked = Boolean(lockedToLive && item.id !== "live");
        return (
          <button
            key={item.id}
            type="button"
            disabled={isLocked}
            aria-disabled={isLocked || undefined}
            aria-current={active ? "page" : undefined}
            className={`bottom-tab${active ? " bottom-tab--active" : ""}${isLocked ? " bottom-tab--locked" : ""}`}
            onClick={() => {
              if (!isLocked) onSelect(item.id);
            }}
          >
            {item.icon(active)}
            <span>{labels[item.id]}</span>
          </button>
        );
      })}
    </nav>
  );
}
