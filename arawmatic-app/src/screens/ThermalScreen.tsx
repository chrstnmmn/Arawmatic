import {
  DryerMode,
  HOTSPOT_LIMIT_C,
  type AppLanguage,
  type DeviceStatePayload,
} from "../../shared/types";
import { AlertIcon, CheckIcon, ThermalIcon, WifiOffIcon } from "../components/BareIcons";
import { MetricCard } from "../components/MetricCard";
import { ThermalCanvas } from "../components/ThermalCanvas";
import { t } from "../i18n/strings";

interface ThermalScreenProps {
  state: DeviceStatePayload;
  language: AppLanguage;
}

export function ThermalScreen({ state, language }: ThermalScreenProps) {
  const s = t(language);
  const isThermalActive =
    state.mode === DryerMode.SUN_BAKING ||
    state.mode === DryerMode.CLOUD_REST ||
    state.mode === DryerMode.AERATION ||
    state.mode === DryerMode.MANUAL_COOLDOWN;
  const tripped = isThermalActive && state.thermalMaxC >= HOTSPOT_LIMIT_C;

  return (
    <main className="app-main">
      {state.offline && (
        <div className="banner banner--danger" role="alert">
          <span className="banner-title" style={{ flex: 1, minWidth: 0 }}>
            {s.thermalOfflineBanner(s.updatedAgo(state.lastSeenSec))}
          </span>
          <WifiOffIcon size={18} color="var(--sig-danger)" />
        </div>
      )}
      <section className="panel">
        <div className="phase-header">
          <div className="phase-header-text">
            <h1 className="phase-title">{s.thermalTitle}</h1>
            <p className="phase-sub">{isThermalActive ? s.thermalSub : s.thermalStandbySub}</p>
          </div>
          <ThermalIcon
            size={24}
            color={!isThermalActive ? "var(--tx-muted)" : tripped ? "var(--sig-danger)" : "var(--sig-amber)"}
          />
        </div>

        {isThermalActive ? (
          <ThermalCanvas
            grid={state.thermalGrid}
            maxC={state.thermalMaxC}
            hotspotAlertText={s.thermalHotspotAlert(state.thermalMaxC)}
            probeText={s.thermalProbeLabel}
          />
        ) : (
          <div className="thermal-viewport thermal-viewport--standby" role="status">
            <span className="thermal-standby-title">{s.thermalStandbyTitle}</span>
            <span className="thermal-standby-hint">{s.thermalStandbyHint}</span>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 6, opacity: isThermalActive ? 1 : 0.4 }}>
          <div className="thermal-scale" aria-hidden="true" />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 11,
              fontWeight: 600,
              color: "var(--tx-muted)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <span>20°C</span>
            <span>30°C</span>
            <span>40°C</span>
            <span>45°C</span>
          </div>
        </div>
      </section>

      <div className="metric-grid-3">
        <MetricCard
          variant="value"
          compact
          label={s.thermalCoolest}
          value={isThermalActive ? `${state.thermalMinC.toFixed(1)}°C` : "-- °C"}
          valueColor={isThermalActive ? "var(--sig-cool)" : "var(--tx-muted)"}
        />
        <MetricCard
          variant="value"
          compact
          label={s.thermalAverage}
          value={isThermalActive ? `${state.thermalAvgC.toFixed(1)}°C` : "-- °C"}
          valueColor={isThermalActive ? undefined : "var(--tx-muted)"}
        />
        <MetricCard
          variant="value"
          compact
          label={s.thermalHottest}
          value={isThermalActive ? `${state.thermalMaxC.toFixed(1)}°C` : "-- °C"}
          valueColor={
            !isThermalActive ? "var(--tx-muted)" : tripped ? "var(--sig-danger)" : "var(--sig-amber)"
          }
        />
      </div>

      <div
        className={`banner ${!isThermalActive ? "banner--info" : tripped ? "banner--danger" : "banner--ok"}`}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0, flex: 1 }}>
          <span className="banner-title">{s.thermalInterlockTitle}</span>
          <span
            className="banner-sub"
            style={{
              color: !isThermalActive
                ? "var(--tx-secondary)"
                : tripped
                  ? "#f6d5d2"
                  : "#d6efe0",
            }}
          >
            {!isThermalActive
              ? s.thermalInterlockStandby
              : tripped
                ? s.thermalInterlockTrip
                : s.thermalInterlockSafe}
          </span>
        </div>
        {!isThermalActive ? (
          <ThermalIcon size={20} color="var(--tx-muted)" />
        ) : tripped ? (
          <AlertIcon size={20} color="var(--sig-danger)" />
        ) : (
          <CheckIcon size={20} color="var(--sig-ok)" />
        )}
      </div>
    </main>
  );
}
