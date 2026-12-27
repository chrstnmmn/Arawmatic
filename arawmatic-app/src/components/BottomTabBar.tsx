import { ChartIcon, LiveIcon, SettingsIcon, ThermalIcon } from "./BareIcons";

export type AppTab = "live" | "thermal" | "history" | "settings";

interface BottomTabBarProps {
  activeTab: AppTab;
  labels: Record<AppTab, string>;
  onSelect: (tab: AppTab) => void;
}

export function BottomTabBar({ activeTab, labels, onSelect }: BottomTabBarProps) {
  const items: { id: AppTab; icon: (active: boolean) => JSX.Element }[] = [
    {
      id: "live",
      icon: (a) => <LiveIcon size={20} color={a ? "var(--tx-primary)" : "var(--tx-muted)"} />,
    },
    {
      id: "thermal",
      icon: (a) => <ThermalIcon size={20} color={a ? "var(--tx-primary)" : "var(--tx-muted)"} />,
    },
    {
      id: "history",
      icon: (a) => <ChartIcon size={20} color={a ? "var(--tx-primary)" : "var(--tx-muted)"} />,
    },
    {
      id: "settings",
      icon: (a) => <SettingsIcon size={20} color={a ? "var(--tx-primary)" : "var(--tx-muted)"} />,
    },
  ];

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {items.map((item) => {
        const active = item.id === activeTab;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={active ? "page" : undefined}
            className={`bottom-tab${active ? " bottom-tab--active" : ""}`}
            onClick={() => onSelect(item.id)}
          >
            {item.icon(active)}
            <span>{labels[item.id]}</span>
          </button>
        );
      })}
    </nav>
  );
}
