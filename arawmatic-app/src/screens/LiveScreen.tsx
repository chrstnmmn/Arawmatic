import { useState } from "react";
import {
  CommandType,
  DryerMode,
  HOTSPOT_LIMIT_C,
  decodeFaultFlags,
  formatDuration,
  getAcidityStatus,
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
  PowerIcon,
  StandbyDotIcon,
  SunIcon,
  WifiOffIcon,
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
  onOpenThermal,
  onOpenHistory,
}: LiveScreenProps) {
  const s = t(language);
  const [busy, setBusy] = useState(false);
  const [stopModalOpen, setStopModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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
          icon: <SunIcon size={28} color="var(--sig-amber)" />,
          eyebrow: `${s.modePreflightEyebrow} • ${batchLabel}`,
          title: s.modePreflightTitle,
          sub: s.modePreflightSub,
        };
      case DryerMode.SUN_BAKING:
        return {
          icon: <SunIcon size={28} color="var(--sig-amber)" />,
          eyebrow: `${s.modeSunEyebrow} • ${batchLabel}`,
          title: s.modeSunTitle,
          sub: s.modeSunSub,
        };
      case DryerMode.CLOUD_REST:
        return {
          icon: (
            <CloudIcon
              size={28}
              color={isHotspot ? "var(--sig-danger)" : "var(--sig-cool)"}
            />
          ),
          eyebrow: `${s.modeCloudEyebrow} • ${batchLabel}`,
          title: s.modeCloudTitle,
          sub: isHotspot ? s.modeCloudSubHot : s.modeCloudSubNorm,
        };
      case DryerMode.AERATION:
        return {
          icon: <WindIcon size={28} color="var(--sig-cool)" />,
          eyebrow: `${s.modeAerationEyebrow} • ${batchLabel}`,
          title: s.modeAerationTitle,
          sub: s.modeAerationSub,
        };
      case DryerMode.COMPLETE:
        return {
          icon: <CheckIcon size={28} color="var(--sig-ok)" />,
          eyebrow: `${s.modeCompleteEyebrow} • ${batchLabel}`,
          title: s.modeCompleteTitle,
          sub: s.modeCompleteSub,
        };
      case DryerMode.FAULT:
        return {
          icon: <AlertIcon size={28} color="var(--sig-danger)" />,
          eyebrow: `${s.modeFaultEyebrow} • ${batchLabel}`,
          title: s.modeFaultTitle,
          sub: s.modeFaultSub,
        };
      case DryerMode.MANUAL_COOLDOWN:
        return {
          icon: <WindIcon size={28} color="var(--sig-cool)" />,
          eyebrow: `${s.modeCooldownEyebrow} • ${batchLabel}`,
          title: s.modeCooldownTitle,
          sub: s.modeCooldownSub,
        };
      case DryerMode.RECOVERY:
        return {
          icon: <PowerIcon size={28} color="var(--sig-amber)" />,
          eyebrow: `${s.modeRecoveryEyebrow} • ${batchLabel}`,
          title: s.modeRecoveryTitle,
          sub: s.modeRecoverySub,
        };
      case DryerMode.IDLE:
      default:
        return {
          icon: <StandbyDotIcon size={28} color="var(--tx-secondary)" />,
          eyebrow: `${s.modeIdleEyebrow} • ${batchLabel}`,
          title: s.modeIdleTitle,
          sub: s.modeIdleSub,
        };
    }
  };

  const hdr = renderPhaseHeader();
  const isActiveCycle =
    state.mode === DryerMode.SUN_BAKING ||
    state.mode === DryerMode.CLOUD_REST ||
    state.mode === DryerMode.AERATION;

  const moistureProgress = Math.max(0.05, Math.min(1, (65 - state.moisturePct) / (65 - 7)));
  const tempProgress = Math.max(0.05, Math.min(1, (state.tempC - 20) / (42 - 20)));
  const rhProgress = Math.max(0.05, Math.min(1, state.humidityRh / 100));
  const acidityProgress =
    acidityKey === "optimal" ? 0.92 : acidityKey === "normal" ? 0.62 : acidityKey === "high" ? 0.32 : 0.45;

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

      {/* M09 Offline Banner */}
      {state.offline && (
        <div className="banner banner--danger" role="alert">
          <WifiOffIcon size={20} color="var(--sig-danger)" />
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span className="banner-title">{s.offlineTitle}</span>
            <span className="banner-sub" style={{ color: "#f6d5d2" }}>
              {s.offlineBody(state.lastSeenSec)}
            </span>
          </div>
        </div>
      )}

      {notice && !state.offline && (
        <div className="banner banner--info" role="status">
          <span className="banner-sub" style={{ color: "var(--tx-primary)" }}>
            {notice}
          </span>
        </div>
      )}

      {/* Unified flat borderless status panel: Header + Metrics + Hairline + Flush Actuator Strip */}
      <section className="panel-tight">
        <div className="panel-body">
          <div className="phase-header">
            {hdr.icon}
            <div className="phase-header-text">
              <span className="phase-eyebrow">{hdr.eyebrow}</span>
              <h1 className="phase-title">{hdr.title}</h1>
              <p className="phase-sub">{hdr.sub}</p>
            </div>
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

          {/* Pre-Flight 5s sensor checklist */}
          {state.mode === DryerMode.PREFLIGHT && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[
                { bit: 1, label: "Temp & Humidity (SHT45)" },
                { bit: 2, label: "Air & Acidity (BME680)" },
                { bit: 4, label: "Thermal Camera (MLX90640)" },
                { bit: 8, label: "Heater / UV / Fan Interlock" },
              ].map((item) => {
                const ok = (state.preflightMask & item.bit) !== 0;
                return (
                  <div key={item.bit} className="check-row">
                    <div className="check-left">
                      {ok ? (
                        <CheckIcon size={18} color="var(--sig-ok)" />
                      ) : (
                        <AlertIcon size={18} color="var(--sig-danger)" />
                      )}
                      <span>{item.label}</span>
                    </div>
                    <span style={{ color: ok ? "var(--sig-ok)" : "var(--sig-danger)", fontSize: 12 }}>
                      {ok ? "OK" : "CHECK"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* M03 / M04 / Aeration Active Cycle — Circular Donut Gauges */}
          {isActiveCycle && (
            <>
              <div className="metric-grid-2">
                <MetricCard
                  variant="donut"
                  label={s.metricMoisture}
                  value={`${state.moisturePct.toFixed(1)}%`}
                  caption={s.metricTarget}
                  progress={moistureProgress}
                  ringColor="var(--gauge-silver)"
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
                  label={s.metricHumidity}
                  value={`${state.humidityRh.toFixed(0)}%`}
                  progress={rhProgress}
                  ringColor="var(--sig-cool)"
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
              </div>

              <div className="metric-grid-3">
                <div className="card" style={{ padding: 10 }}>
                  <span className="label-caps">{s.metricElapsed}</span>
                  <span className="metric-card-value metric-card-value--sm">
                    {formatDuration(state.elapsedSec)}
                  </span>
                </div>
                <div className="card" style={{ padding: 10 }}>
                  <span className="label-caps">{s.metricRemaining}</span>
                  <span className="metric-card-value metric-card-value--sm">
                    {formatDuration(state.remainingSec)}
                  </span>
                </div>
                <div className="card" style={{ padding: 10 }}>
                  <span className="label-caps">{s.metricCloudRests}</span>
                  <span className="metric-card-value metric-card-value--sm">
                    {state.restingCycles}
                  </span>
                </div>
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
                value={String(state.restingCycles)}
                compact
              />
            </div>
          )}

          {/* M12b MANUAL COOLDOWN */}
          {state.mode === DryerMode.MANUAL_COOLDOWN && (
            <>
              <div className="metric-grid-2">
                <MetricCard
                  variant="value"
                  label={s.metricTemp}
                  value={`${state.tempC.toFixed(1)}°C`}
                  caption={s.metricLimit}
                />
                <MetricCard
                  variant="value"
                  label={s.metricTrayMax}
                  value={`${state.thermalMaxC.toFixed(1)}°C`}
                  valueColor="var(--sig-cool)"
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span className="small-dim">{s.metricRemaining}</span>
                  <span style={{ fontWeight: 700 }}>{formatDuration(state.remainingSec)}</span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(100, Math.max(10, (state.elapsedSec / Math.max(1, state.elapsedSec + state.remainingSec)) * 100))}%`,
                      backgroundColor: "var(--sig-cool)",
                    }}
                  />
                </div>
              </div>
            </>
          )}

          {/* M11 FAULT */}
          {state.mode === DryerMode.FAULT && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {(faultKeys.length > 0 ? faultKeys : (["mlx90640"] as const)).map((key) => (
                <div key={key} className="check-row">
                  <div className="check-left">
                    <AlertIcon size={18} color="var(--sig-danger)" />
                    <span>{s.faults[key]}</span>
                  </div>
                </div>
              ))}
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

      {/* Primary Action Stack per mode — NO PIN on Start or Stop! */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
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
          <>
            <HoldToStopButton
              idleTitle={s.holdStopBtn}
              idleSubtitle={s.holdStopSub}
              holdingLabel={s.holdingCount}
              stoppingLabel={s.holdingStopping}
              holdingSubtitle={s.holdPromptSub}
              disabled={controlsLocked}
              onComplete={() => setStopModalOpen(true)}
            />
            <ActionButton
              variant="secondary"
              compact
              title={s.openThermalBtn}
              onClick={onOpenThermal}
            />
          </>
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
          <ActionButton
            variant="amber"
            title={s.retryCheckBtn}
            subtitle={s.retryCheckSub}
            disabled={controlsLocked}
            onClick={() => execCommand(CommandType.RETRY_CHECK)}
          />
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
          <ActionButton
            variant="secondary"
            compact
            title={s.openThermalBtn}
            onClick={onOpenThermal}
          />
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
    </main>
  );
}
