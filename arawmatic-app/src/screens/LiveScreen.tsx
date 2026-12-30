import { useEffect, useRef, useState } from "react";
import {
  CommandType,
  DryerMode,
  FaultBit,
  HOTSPOT_LIMIT_C,
  decodeFaultFlags,
  formatDuration,
  formatMmSs,
  getAcidityStatus,
  splitDaysHoursMins,
  type AppLanguage,
  type DemoScenario,
  type DeviceStatePayload,
} from "../../shared/types";
import { ActionButton } from "../components/ActionButton";
import { ActuatorStatusStrip } from "../components/ActuatorStatusStrip";
import {
  AlertIcon,
  CheckIcon,
  CloudIcon,
  LockIcon,
  PowerIcon,
  StandbyDotIcon,
  SunIcon,
  WindIcon,
} from "../components/BareIcons";
import { HoldToStopButton } from "../components/HoldToStopButton";
import { MetricCard } from "../components/MetricCard";
import { StopConfirmModal } from "../components/StopConfirmModal";
import { t } from "../i18n/strings";

interface LiveScreenProps {
  state: DeviceStatePayload;
  language: AppLanguage;
  demoUnlocked: boolean;
  onCommand: (cmdType: (typeof CommandType)[keyof typeof CommandType]) => Promise<void>;
  onDemoScenario: (scenario: DemoScenario) => Promise<void>;
  onRetryConnection: () => Promise<void>;
  onOpenThermal: () => void;
  onOpenHistory: () => void;
}

const DEMO_QUICK_CHIPS: { id: DemoScenario; label: string }[] = [
  { id: "idle", label: "Idle" },
  { id: "preflight", label: "Check" },
  { id: "sun_baking", label: "Baking" },
  { id: "hotspot", label: "Hotspot" },
  { id: "aeration", label: "Aeration" },
  { id: "complete", label: "Done" },
  { id: "cooldown", label: "Cool" },
  { id: "fault", label: "Fault" },
  { id: "recovery", label: "Recovery" },
  { id: "offline", label: "Offline" },
];

export function LiveScreen({
  state,
  language,
  demoUnlocked,
  onCommand,
  onDemoScenario,
  onRetryConnection,
  onOpenThermal,
  onOpenHistory,
}: LiveScreenProps) {
  const s = t(language);
  const [busy, setBusy] = useState(false);
  const [checkingConn, setCheckingConn] = useState(false);
  const [stopModalOpen, setStopModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const preflightMaxRef = useRef(0);

  useEffect(() => {
    if (state.mode === DryerMode.PREFLIGHT) {
      setStopModalOpen(false);
    }
  }, [state.mode]);

  const controlsLocked = state.offline || busy;
  const acidityKey = getAcidityStatus(state.mode, state.gasResOhm);
  const acidityText = s.acidity[acidityKey];
  const isHotspot = state.thermalMaxC >= HOTSPOT_LIMIT_C;

  const execCommand = async (cmdType: (typeof CommandType)[keyof typeof CommandType]) => {
    setBusy(true);
    setNotice(null);
    try {
      await onCommand(cmdType);
      if (!state.isDemo) {
        setNotice(s.commandQueued);
      }
    } finally {
      setBusy(false);
    }
  };

  const batchLabel = `Batch #${String(state.batchId).padStart(2, "0")}`;

  const renderPhaseHeader = () => {
    switch (state.mode) {
      case DryerMode.PREFLIGHT:
        return {
          icon: <SunIcon size={28} className="icon-breathe icon-breathe--amber" />,
          eyebrow: `${s.modePreflightEyebrow} • ${batchLabel}`,
          title: s.modePreflightTitle,
          sub: s.modePreflightSub,
        };
      case DryerMode.SUN_BAKING:
        return {
          icon: <SunIcon size={28} className="icon-breathe icon-breathe--amber" />,
          eyebrow: `${s.modeSunEyebrow} • ${batchLabel}`,
          title: s.modeSunTitle,
          sub: s.modeSunSub,
        };
      case DryerMode.CLOUD_REST:
        return {
          icon: (
            <CloudIcon
              size={28}
              className={
                isHotspot
                  ? "icon-breathe icon-breathe--danger"
                  : "icon-breathe icon-breathe--cool"
              }
            />
          ),
          eyebrow: `${s.modeCloudEyebrow} • ${batchLabel}`,
          title: s.modeCloudTitle,
          sub: isHotspot ? s.modeCloudSubHot : s.modeCloudSubNorm,
        };
      case DryerMode.AERATION:
        return {
          icon: <WindIcon size={28} className="icon-breathe icon-breathe--cool" />,
          eyebrow: `${s.modeAerationEyebrow} • ${batchLabel}`,
          title: s.modeAerationTitle,
          sub: s.modeAerationSub,
        };
      case DryerMode.COMPLETE:
        return {
          icon: <CheckIcon size={28} className="icon-breathe icon-breathe--ok" />,
          eyebrow: `${s.modeCompleteEyebrow} • ${batchLabel}`,
          title: s.modeCompleteTitle,
          sub: s.modeCompleteSub,
        };
      case DryerMode.FAULT:
        return {
          icon: <AlertIcon size={28} className="icon-breathe icon-breathe--danger" />,
          eyebrow: `${s.modeFaultEyebrow} • ${batchLabel}`,
          title: s.modeFaultTitle,
          sub: s.modeFaultSub,
        };
      case DryerMode.MANUAL_COOLDOWN:
        return {
          icon: <WindIcon size={28} className="icon-breathe icon-breathe--cool" />,
          eyebrow: `${s.modeCooldownEyebrow} • ${batchLabel}`,
          title: s.modeCooldownTitle,
          sub: s.modeCooldownSub,
        };
      case DryerMode.RECOVERY:
        return {
          icon: <PowerIcon size={28} className="icon-breathe icon-breathe--amber" />,
          eyebrow: `${s.modeRecoveryEyebrow} • ${batchLabel}`,
          title: s.modeRecoveryTitle,
          sub: s.modeRecoverySub,
        };
      case DryerMode.IDLE:
      default:
        return {
          icon: <StandbyDotIcon size={28} className="icon-breathe icon-breathe--idle" />,
          eyebrow: `${s.modeIdleEyebrow} • ${batchLabel}`,
          title: s.modeIdleTitle,
          sub: s.modeIdleSub,
        };
    }
  };

  const hdr = renderPhaseHeader();
  const isBakeOrRest =
    state.mode === DryerMode.SUN_BAKING || state.mode === DryerMode.CLOUD_REST;
  const isAeration = state.mode === DryerMode.AERATION;
  const isActiveCycle = isBakeOrRest || isAeration;

  const moistureProgress = Math.max(0.05, Math.min(1, (65 - state.moisturePct) / (65 - 7)));
  const tempProgress = Math.max(0.05, Math.min(1, (state.tempC - 20) / (42 - 20)));
  const rhProgress = Math.max(0.05, Math.min(1, state.humidityRh / 100));
  const acidityProgress =
    acidityKey === "optimal" ? 0.92 : acidityKey === "normal" ? 0.62 : acidityKey === "high" ? 0.32 : 0.45;

  const elapsedParts = splitDaysHoursMins(state.elapsedSec);
  const remainingParts = splitDaysHoursMins(state.remainingSec);
  // Derive progress from the pass mask (authoritative), not elapsedSec, which can
  // be overwritten by periodic telemetry. Keep it monotonic within a pre-flight run
  // so the bar never jumps backwards between steps.
  let maskDone = 0;
  while (maskDone < 5 && (state.preflightMask & (1 << maskDone)) !== 0) maskDone++;
  if (state.mode !== DryerMode.PREFLIGHT) {
    preflightMaxRef.current = 0;
  } else if (maskDone > preflightMaxRef.current) {
    preflightMaxRef.current = maskDone;
  }
  const preflightDoneCount =
    state.mode === DryerMode.PREFLIGHT ? preflightMaxRef.current : maskDone;
  const aerationRemSec = Math.min(1800, Math.max(0, state.remainingSec));
  const cooldownRemSec = Math.min(300, Math.max(0, state.remainingSec));

  const faultKeys = decodeFaultFlags(state.faultFlags);

  return (
    <main className="app-main">
      {demoUnlocked && (
        <div className="demo-strip" role="region" aria-label="Demo controls">
          <div className="demo-strip-head">
            <span className="demo-strip-title">{s.demoActiveLabel}</span>
            <button
              type="button"
              className="demo-chip"
              onClick={() => onDemoScenario("exit")}
            >
              Exit
            </button>
          </div>
          <div className="demo-chips">
            {DEMO_QUICK_CHIPS.map((chip) => {
              const active =
                (chip.id === "offline" && state.offline) ||
                (!state.offline &&
                  ((chip.id === "idle" && state.mode === DryerMode.IDLE) ||
                    (chip.id === "preflight" && state.mode === DryerMode.PREFLIGHT) ||
                    (chip.id === "sun_baking" && state.mode === DryerMode.SUN_BAKING) ||
                    (chip.id === "hotspot" && state.mode === DryerMode.CLOUD_REST) ||
                    (chip.id === "aeration" && state.mode === DryerMode.AERATION) ||
                    (chip.id === "complete" && state.mode === DryerMode.COMPLETE) ||
                    (chip.id === "cooldown" && state.mode === DryerMode.MANUAL_COOLDOWN) ||
                    (chip.id === "fault" && state.mode === DryerMode.FAULT) ||
                    (chip.id === "recovery" && state.mode === DryerMode.RECOVERY)));
              return (
                <button
                  key={chip.id}
                  type="button"
                  className={`demo-chip${active ? " demo-chip--active" : ""}`}
                  onClick={() => onDemoScenario(chip.id)}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* M09b HMI Powered Off (Device Offline) — exact match to Figma P2 / M09b */}
      {state.offline ? (
        <div key="offline" className="mode-stage">
          <section className="panel-tight" role="alert">
            <div className="panel-body">
              <div className="phase-header">
                <div className="phase-header-text">
                  <h1 className="phase-title" style={{ color: "var(--sig-danger)", fontSize: 17 }}>
                    {s.offlineHmiTitle}
                  </h1>
                </div>
                <PowerIcon size={22} className="icon-breathe icon-breathe--danger" />
              </div>

              <p className="phase-sub">{s.offlineHmiSub}</p>

              <div className="card" style={{ gap: 10 }}>
                <span className="label-caps">
                  {s.offlineLastKnown(s.updatedAgo(state.lastSeenSec))}
                </span>
                <div className="kv-list">
                  <div className="kv-row">
                    <span className="kv-key">{s.offlineConnLabel}</span>
                    <span className="kv-val" style={{ color: "var(--sig-danger)" }}>
                      {s.offlineConnValue}
                    </span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-key">{s.offlineLastModeLabel}</span>
                    <span className="kv-val">{hdr.title}</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-key">{s.metricTemp}</span>
                    <span className="kv-val">{state.tempC.toFixed(1)}°C</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-key">{s.metricHumidity}</span>
                    <span className="kv-val">{state.humidityRh.toFixed(0)}%</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-key">{s.metricMoisture}</span>
                    <span className="kv-val">
                      {state.mode === DryerMode.IDLE ? "-- %" : `${state.moisturePct.toFixed(1)}%`}
                    </span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-key">{s.metricTrayMax}</span>
                    <span className="kv-val">{state.thermalMaxC.toFixed(1)}°C</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="hairline" />
            <div className="actuator-strip" aria-label="Actuator states offline">
              {[s.actUv, s.actHeater, s.actFan].map((label) => (
                <div key={label} className="actuator-item actuator-item--dim">
                  <span className="actuator-dot" aria-hidden="true" />
                  <span>{label}: --</span>
                </div>
              ))}
            </div>
          </section>

          <section className="panel" style={{ gap: 10 }}>
            <div className="offline-lock-row">
              <span>{s.offlineLockedTitle}</span>
              <LockIcon size={16} color="var(--tx-secondary)" />
            </div>
            <ActionButton
              variant="secondary"
              compact
              disabled
              title={s.offlineControlsBtn}
            />
          </section>

          <ActionButton
            variant="secondary"
            title={checkingConn ? s.offlineCheckingBtn : s.offlineRetryBtn}
            disabled={checkingConn}
            onClick={async () => {
              setCheckingConn(true);
              try {
                await onRetryConnection();
              } finally {
                setCheckingConn(false);
              }
            }}
          />

          <p className="small-dim" style={{ textAlign: "center" }}>
            {s.offlineAutoListen}
          </p>
        </div>
      ) : (
        <>
      {notice && (
        <div className="banner banner--info" role="status">
          <span className="banner-sub" style={{ color: "var(--tx-primary)" }}>
            {notice}
          </span>
        </div>
      )}

      {/* Unified flat borderless status panel: Header + Metrics + Hairline + Flush Actuator Strip */}
      <section className="panel-tight">
        <div key={state.mode} className="panel-body mode-stage">
          <div className="phase-header">
            <div className="phase-header-text">
              <span className="phase-eyebrow">{hdr.eyebrow}</span>
              <h1 className="phase-title">{hdr.title}</h1>
              <p className="phase-sub">{hdr.sub}</p>
            </div>
            {hdr.icon}
          </div>

          {/* M02 IDLE — Plain large bold numbers (NO circular rings!) */}
          {state.mode === DryerMode.IDLE && (
            <div className="metric-grid-2">
              <MetricCard
                variant="value"
                label={s.metricHumidity}
                value={`${state.humidityRh.toFixed(0)}%`}
                caption={s.metricStandby}
              />
              <MetricCard
                variant="value"
                label={s.metricTemp}
                value={`${state.tempC.toFixed(1)}°C`}
                caption={s.metricLimit}
              />
              <MetricCard
                variant="value"
                label={s.metricAcidity}
                value={acidityText}
                caption={s.metricStandby}
              />
              <MetricCard
                variant="value"
                label={s.metricMoisture}
                value="-- %"
                caption={s.metricAwaiting}
              />
            </div>
          )}

          {/* Pre-Flight 5s sensor checklist synced step-by-step with HMI */}
          {state.mode === DryerMode.PREFLIGHT && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(100, preflightDoneCount * 20)}%`,
                      backgroundColor: preflightDoneCount >= 5 ? "var(--sig-ok)" : "var(--sig-amber)",
                    }}
                  />
                </div>
                <span className="small-dim" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {s.preflightProgress(preflightDoneCount)}
                </span>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {s.preflightItems.map((label, idx) => {
                  const passed = (state.preflightMask & (1 << idx)) !== 0;
                  const checking = !passed && idx === preflightDoneCount;
                  const statusLabel = passed
                    ? s.preflightOk
                    : checking
                      ? s.preflightChecking
                      : s.preflightWaiting;
                  const statusColor = passed
                    ? "var(--sig-ok)"
                    : checking
                      ? "var(--sig-amber)"
                      : "var(--tx-muted)";
                  return (
                    <div key={label} className="check-row">
                      <div className="check-left">
                        <span
                          className={checking ? "check-dot check-dot--checking" : "check-dot"}
                          style={
                            checking
                              ? undefined
                              : {
                                  backgroundColor: passed ? "var(--sig-ok)" : "#3B4352",
                                }
                          }
                          aria-hidden="true"
                        />
                        <span>{label}</span>
                      </div>
                      <span className="check-status" style={{ color: statusColor }}>
                        {statusLabel}
                      </span>
                    </div>
                  );
                })}
              </div>

              <p className="small-dim" style={{ textAlign: "center" }}>
                {s.preflightNote}
              </p>
            </div>
          )}

          {/* M03 / M04 Active Sun-Baking & Cloud Rest — Figma 2×2 Circular Donut Gauges */}
          {isBakeOrRest && (
            <div className="metric-grid-2">
              <MetricCard
                variant="donut"
                label={s.metricHumidity}
                value={`${state.humidityRh.toFixed(0)}%`}
                progress={rhProgress}
                ringColor="var(--sig-cool)"
              />
              <MetricCard
                variant="donut"
                label={s.metricTemp}
                value={`${state.tempC.toFixed(1)}°C`}
                caption={s.metricLimit}
                progress={tempProgress}
                ringColor={isHotspot ? "var(--sig-danger)" : "var(--sig-amber)"}
              />
              <MetricCard
                variant="donut"
                label={s.metricAcidity}
                value={acidityText}
                progress={acidityProgress}
                ringColor={
                  acidityKey === "optimal"
                    ? "var(--sig-ok)"
                    : acidityKey === "high"
                      ? "var(--sig-danger)"
                      : state.mode === DryerMode.CLOUD_REST
                        ? "var(--sig-cool)"
                        : "var(--gauge-silver)"
                }
              />
              <MetricCard
                variant="donut"
                label={s.metricMoisture}
                value={`${state.moisturePct.toFixed(1)}%`}
                caption={s.metricTarget}
                progress={moistureProgress}
                ringColor="var(--gauge-silver)"
              />
            </div>
          )}

          {/* Aeration / Final Cooling Stage — synced MM:SS timer */}
          {isAeration && (
            <>
              <div className="cooldown-hero">
                <span className="cooldown-timer">{formatMmSs(aerationRemSec)}</span>
                <span className="label-caps">{s.metricCoolingSub}</span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, Math.max(2, ((1800 - aerationRemSec) / 1800) * 100))}%`,
                    backgroundColor: "var(--sig-cool)",
                  }}
                />
              </div>
              <div className="metric-grid-2">
                <MetricCard
                  variant="value"
                  compact
                  label={s.metricTemp}
                  value={`${state.tempC.toFixed(1)}°C`}
                />
                <MetricCard
                  variant="value"
                  compact
                  label={s.metricHumidity}
                  value={`${state.humidityRh.toFixed(0)}%`}
                />
                <MetricCard
                  variant="value"
                  compact
                  label={s.metricMoisture}
                  value={`${state.moisturePct.toFixed(1)}%`}
                  caption={s.metricTarget}
                  valueColor="var(--sig-ok)"
                />
                <MetricCard
                  variant="value"
                  compact
                  label={s.metricElapsed}
                  value={formatDuration(state.elapsedSec)}
                />
              </div>
            </>
          )}

          {/* M05 COMPLETE — Plain summary numbers */}
          {state.mode === DryerMode.COMPLETE && (
            <div className="metric-grid-2">
              <MetricCard
                variant="value"
                label={s.metricMoisture}
                value={`${state.moisturePct.toFixed(1)}%`}
                caption={s.metricTarget}
                valueColor="var(--sig-ok)"
              />
              <MetricCard
                variant="value"
                label={s.metricAcidity}
                value={acidityText}
                valueColor="var(--sig-ok)"
              />
              <MetricCard
                variant="value"
                label={s.metricElapsed}
                value={formatDuration(state.elapsedSec)}
                compact
              />
              <MetricCard
                variant="value"
                label={s.metricCloudRests}
                value={`${state.restingCycles}x`}
                compact
              />
            </div>
          )}

          {/* M12b MANUAL COOLDOWN — Big MM:SS countdown synced with HMI */}
          {state.mode === DryerMode.MANUAL_COOLDOWN && (
            <>
              <div className="cooldown-hero">
                <span className="cooldown-timer">{formatMmSs(cooldownRemSec)}</span>
                <span className="label-caps">{s.metricCooldownSub}</span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, Math.max(4, ((300 - cooldownRemSec) / 300) * 100))}%`,
                    backgroundColor: "var(--sig-cool)",
                  }}
                />
              </div>
              <div className="metric-grid-2">
                <MetricCard
                  variant="value"
                  compact
                  label={s.metricTemp}
                  value={`${state.tempC.toFixed(1)}°C`}
                  caption={s.metricLimit}
                />
                <MetricCard
                  variant="value"
                  compact
                  label={s.metricHeaters}
                  value={s.metricStopped}
                  caption={s.metricSafeLockout}
                  valueColor="var(--sig-danger)"
                />
              </div>
            </>
          )}

          {/* M11 FAULT — 5-row system diagnostic matching HMI p2_08_fault */}
          {state.mode === DryerMode.FAULT && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[
                { label: s.preflightItems[0], failed: (state.faultFlags & FaultBit.UART_LINK) !== 0 },
                { label: s.preflightItems[1], failed: (state.faultFlags & FaultBit.SHT45) !== 0 },
                { label: s.preflightItems[2], failed: (state.faultFlags & FaultBit.BME680) !== 0 },
                { label: s.preflightItems[3], failed: (state.faultFlags & FaultBit.MLX90640) !== 0 },
              ].map((row) => (
                <div key={row.label} className="check-row">
                  <div className="fault-row-text">
                    <span className="fault-row-label">{row.label}</span>
                    <span
                      className="check-status"
                      style={{ color: row.failed ? "var(--sig-danger)" : "var(--sig-ok)" }}
                    >
                      {row.failed ? s.preflightFailed : s.preflightOk}
                    </span>
                  </div>
                  {row.failed ? (
                    <AlertIcon size={16} color="var(--sig-danger)" />
                  ) : (
                    <CheckIcon size={16} color="var(--sig-ok)" />
                  )}
                </div>
              ))}
              <div className="check-row">
                <div className="fault-row-text">
                  <span className="fault-row-label">{s.preflightItems[4]}</span>
                  <span className="check-status" style={{ color: "var(--sig-amber)" }}>
                    {s.preflightLockedOff}
                  </span>
                </div>
                <AlertIcon size={16} color="var(--sig-amber)" />
              </div>
              {faultKeys.length === 0 && (
                <span className="small-dim">{s.faults.mlx90640}</span>
              )}
            </div>
          )}

          {/* M11 BLACKOUT RECOVERY */}
          {state.mode === DryerMode.RECOVERY && (
            <div className="metric-grid-2">
              <MetricCard
                variant="value"
                label={s.metricMoisture}
                value={`${state.moisturePct.toFixed(1)}%`}
                compact
              />
              <MetricCard
                variant="value"
                label={s.metricElapsed}
                value={formatDuration(state.elapsedSec)}
                compact
              />
            </div>
          )}
        </div>

        <div className="hairline" />
        <ActuatorStatusStrip
          actuatorBits={state.actuatorBits}
          labels={{
            uv: s.actUv,
            heater: s.actHeater,
            fan: s.actFan,
            on: s.actOn,
            off: s.actOff,
          }}
        />
      </section>

      {/* Figma M03 2-column DRYING TIME / EST. TIME LEFT cards + Thermal Bed strip */}
      {isBakeOrRest && (
        <>
          <div className="metric-grid-2">
            <div className="time-card">
              <span className="label-caps">{s.metricElapsed}</span>
              <span className="time-card-value">{elapsedParts.daysLabel}</span>
              <span className="time-card-sub">{s.metricSoFar(elapsedParts.hmText)}</span>
            </div>
            <div className="time-card">
              <span className="label-caps">{s.metricRemaining}</span>
              <span className="time-card-value">{remainingParts.daysLabel}</span>
              <span className="time-card-sub">{s.metricLeft(remainingParts.hmText)}</span>
            </div>
          </div>

          <button type="button" className="thermal-strip" onClick={onOpenThermal}>
            <span className="thermal-strip-text">
              {s.thermalStripLabel(state.thermalMinC, state.thermalMaxC, !isHotspot)}
            </span>
            <span className="thermal-strip-action">{s.thermalStripView}</span>
          </button>
        </>
      )}

      {isAeration && (
        <button type="button" className="thermal-strip" onClick={onOpenThermal}>
          <span className="thermal-strip-text">
            {s.thermalStripLabel(state.thermalMinC, state.thermalMaxC, !isHotspot)}
          </span>
          <span className="thermal-strip-action">{s.thermalStripView}</span>
        </button>
      )}

      {/* Primary Action Stack per mode — NO PIN on Start or Stop! */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {state.mode === DryerMode.PREFLIGHT && (
          <ActionButton
            variant="secondary"
            compact
            title={s.preflightCancel}
            disabled={controlsLocked}
            onClick={() => execCommand(CommandType.DISCARD_BATCH)}
          />
        )}

        {state.mode === DryerMode.IDLE && (
          <>
            <ActionButton
              variant="amber"
              title={s.startBtn}
              subtitle={s.startBtnSub}
              disabled={controlsLocked}
              onClick={() => execCommand(CommandType.START_BATCH)}
            />
            <ActionButton
              variant="secondary"
              compact
              title={s.viewHistoryBtn}
              onClick={onOpenHistory}
            />
          </>
        )}

        {isActiveCycle && (
          <HoldToStopButton
            idleTitle={s.holdStopBtn}
            idleSubtitle={s.holdStopSub}
            holdingLabel={s.holdingCount}
            stoppingLabel={s.holdingStopping}
            holdingSubtitle={s.holdPromptSub}
            disabled={controlsLocked}
            onComplete={() => setStopModalOpen(true)}
          />
        )}

        {state.mode === DryerMode.COMPLETE && (
          <>
            <ActionButton
              variant="success"
              title={s.doneBtn}
              subtitle={s.doneBtnSub}
              disabled={controlsLocked}
              onClick={() => execCommand(CommandType.DISCARD_BATCH)}
            />
            <ActionButton
              variant="secondary"
              compact
              title={s.viewHistoryBtn}
              onClick={onOpenHistory}
            />
          </>
        )}

        {state.mode === DryerMode.FAULT && (
          <>
            <ActionButton
              variant="amber"
              title={s.retryCheckBtn}
              subtitle={s.retryCheckSub}
              disabled={controlsLocked}
              onClick={() => execCommand(CommandType.RETRY_CHECK)}
            />
            <ActionButton
              variant="secondary"
              compact
              title={s.doneBtn}
              disabled={controlsLocked}
              onClick={() => execCommand(CommandType.DISCARD_BATCH)}
            />
          </>
        )}

        {state.mode === DryerMode.RECOVERY && (
          <>
            <ActionButton
              variant="amber"
              title={s.resumeBtn}
              subtitle={s.resumeBtnSub}
              disabled={controlsLocked}
              onClick={() => execCommand(CommandType.RESUME_BATCH)}
            />
            <ActionButton
              variant="secondary"
              compact
              title={s.discardBtn}
              subtitle={s.discardBtnSub}
              disabled={controlsLocked}
              onClick={() => execCommand(CommandType.DISCARD_BATCH)}
            />
          </>
        )}

        {state.mode === DryerMode.MANUAL_COOLDOWN && (
          <>
            <ActionButton
              variant="amber"
              title={s.doneBtn}
              disabled={controlsLocked}
              onClick={() => execCommand(CommandType.DISCARD_BATCH)}
            />
            <ActionButton
              variant="secondary"
              compact
              title={s.openThermalBtn}
              onClick={onOpenThermal}
            />
          </>
        )}
      </div>

      {/* M12 Stop Confirmation Modal — NO PIN! */}
      <StopConfirmModal
        open={stopModalOpen}
        title={s.stopModalTitle}
        body={s.stopModalBody}
        cancelLabel={s.stopModalCancel}
        cancelSub={s.stopModalCancelSub}
        confirmLabel={s.stopModalConfirm}
        confirmSub={s.stopModalConfirmSub}
        busy={busy}
        onCancel={() => setStopModalOpen(false)}
        onConfirm={async () => {
          setStopModalOpen(false);
          await execCommand(CommandType.STOP_BATCH);
        }}
      />
        </>
      )}
    </main>
  );
}
