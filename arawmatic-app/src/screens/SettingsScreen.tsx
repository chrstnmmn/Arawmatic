import { useEffect, useState } from "react";
import {
  DryerMode,
  type AlertSettings,
  type AppLanguage,
  type DemoScenario,
  type DeviceStatePayload,
} from "../../shared/types";
import { ActionButton } from "../components/ActionButton";
import { LockIcon, QrIcon, ShareIcon } from "../components/BareIcons";
import { OnOffPair } from "../components/OnOffPair";
import { t } from "../i18n/strings";
import {
  ApiError,
  sendTestAlert,
  setStoredDemoToken,
  verifyDemoPin,
} from "../lib/api";
import {
  getLocalPushStatus,
  isIosDevice,
  isStandalonePwa,
  subscribeToWebPush,
  syncExistingPushSubscription,
  unsubscribeFromWebPush,
  type BeforeInstallPromptEvent,
  type LocalPushStatus,
  type SubscribePushResult,
} from "../lib/pwa";

interface SettingsScreenProps {
  state: DeviceStatePayload;
  language: AppLanguage;
  demoUnlocked: boolean;
  installPrompt: BeforeInstallPromptEvent | null;
  onUpdateSettings: (patch: Partial<AlertSettings>) => Promise<void>;
  onRefreshState: () => Promise<void>;
  onDemoUnlocked: (demoToken: string) => void;
  onDemoScenario: (scenario: DemoScenario) => Promise<void>;
  onUnpair: () => void;
  onInstallClick: () => void;
}

const DEMO_BUTTONS: { id: DemoScenario; label: string }[] = [
  { id: "idle", label: "Idle" },
  { id: "preflight", label: "Pre-Flight" },
  { id: "sun_baking", label: "Sun-Baking" },
  { id: "hotspot", label: "Hotspot 41.2°C" },
  { id: "aeration", label: "Aeration" },
  { id: "complete", label: "Complete" },
  { id: "cooldown", label: "Cooldown" },
  { id: "fault", label: "Fault" },
  { id: "recovery", label: "Recovery" },
  { id: "offline", label: "Offline" },
];

export function SettingsScreen({
  state,
  language,
  demoUnlocked,
  installPrompt,
  onUpdateSettings,
  onRefreshState,
  onDemoUnlocked,
  onDemoScenario,
  onUnpair,
  onInstallClick,
}: SettingsScreenProps) {
  const s = t(language);
  const [emailInput, setEmailInput] = useState(state.settings.backupEmail);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinValue, setPinValue] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showInstallTip, setShowInstallTip] = useState(false);
  const [localPushStatus, setLocalPushStatus] = useState<LocalPushStatus>("checking");

  const isIosBrowser = isIosDevice() && !isStandalonePwa();

  useEffect(() => {
    let active = true;
    getLocalPushStatus().then((status) => {
      if (!active) return;
      setLocalPushStatus(status);
      if (status === "subscribed") {
        void syncExistingPushSubscription();
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const describeSubscribeFailure = (res: Exclude<SubscribePushResult, { ok: true }>): string => {
    if (res.reason === "unsupported_ios_browser") return s.settingsPushIosHint;
    if (res.reason === "permission_denied") return s.settingsPushDeniedMsg;
    if (res.reason === "vapid_not_configured") return s.settingsPushNotConfiguredMsg;
    if (res.reason === "unsupported") return s.settingsPushStatusUnsupported;
    return res.detail
      ? `${s.settingsPushErrorPrefix}: ${res.detail}`
      : `${s.settingsPushErrorPrefix}.`;
  };

  const handlePushToggle = async (next: "on" | "off") => {
    setFeedback(null);
    if (next === "on") {
      // Call subscribeToWebPush() first so iOS Notification.requestPermission() stays inside the user tap
      const subRes = await subscribeToWebPush();
      if (subRes.ok) {
        setLocalPushStatus("subscribed");
        await onUpdateSettings({ pushEnabled: true });
        setFeedback(s.settingsPushEnabledMsg);
      } else {
        if (subRes.reason === "unsupported_ios_browser") {
          setLocalPushStatus("unsupported_ios_browser");
        } else if (subRes.reason === "permission_denied") {
          setLocalPushStatus(
            typeof Notification !== "undefined" && Notification.permission === "denied"
              ? "denied"
              : "not_subscribed"
          );
        } else if (subRes.reason === "unsupported") {
          setLocalPushStatus("unsupported");
        }
        setFeedback(describeSubscribeFailure(subRes));
      }
    } else {
      await unsubscribeFromWebPush();
      setLocalPushStatus(await getLocalPushStatus());
      await onUpdateSettings({ pushEnabled: false });
    }
  };

  const handleTestAlert = async () => {
    setFeedback(null);
    if (!state.settings.pushEnabled && !state.settings.emailEnabled) {
      setFeedback(s.settingsPushTurnOnFirst);
      return;
    }

    // Preserve iOS user gesture: subscribe/requestPermission before any other await
    if (
      state.settings.pushEnabled &&
      (localPushStatus === "not_subscribed" ||
        localPushStatus === "subscribed" ||
        localPushStatus === "checking")
    ) {
      const subRes = await subscribeToWebPush();
      if (subRes.ok) {
        setLocalPushStatus("subscribed");
      } else {
        if (subRes.reason === "unsupported_ios_browser") {
          setLocalPushStatus("unsupported_ios_browser");
        } else if (subRes.reason === "permission_denied") {
          setLocalPushStatus(
            typeof Notification !== "undefined" && Notification.permission === "denied"
              ? "denied"
              : "not_subscribed"
          );
        } else if (subRes.reason === "unsupported") {
          setLocalPushStatus("unsupported");
        }
        if (!state.settings.emailEnabled) {
          setFeedback(describeSubscribeFailure(subRes));
          return;
        }
      }
    }

    setBusy(true);
    try {
      const res = await sendTestAlert();
      await onRefreshState();
      const { delivered, attempted, errors } = res.delivery.pushResult;
      const parts = [`Push: ${delivered}/${attempted}`];
      if (res.delivery.emailResult.sent) {
        parts.push(`Email: sent (${res.delivery.emailResult.provider})`);
      }
      let msg = `Test alert sent (${parts.join(" • ")}).`;
      if (delivered > 0) {
        msg += ` ${s.settingsPushSentLockHint}`;
      }
      if (errors.length > 0) {
        msg += ` (${errors.join(", ")})`;
      }
      setFeedback(msg);
    } finally {
      setBusy(false);
    }
  };

  const pushStatusText =
    localPushStatus === "subscribed"
      ? s.settingsPushStatusReady
      : localPushStatus === "not_subscribed"
        ? s.settingsPushStatusNotSub
        : localPushStatus === "denied"
          ? s.settingsPushStatusDenied
          : localPushStatus === "unsupported_ios_browser"
            ? s.settingsPushIosHint
            : localPushStatus === "unsupported"
              ? s.settingsPushStatusUnsupported
              : null;

  const pushStatusColor =
    localPushStatus === "subscribed"
      ? "var(--sig-ok)"
      : localPushStatus === "denied"
        ? "var(--sig-danger)"
        : localPushStatus === "not_subscribed" || localPushStatus === "unsupported_ios_browser"
          ? "var(--sig-amber)"
          : "var(--tx-muted)";

  const handleSaveEmail = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await onUpdateSettings({ backupEmail: emailInput.trim() });
      setFeedback(s.settingsEmailSaved);
    } finally {
      setBusy(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setPinError(null);
    try {
      const res = await verifyDemoPin(pinValue.trim());
      setStoredDemoToken(res.demoToken);
      setPinModalOpen(false);
      setPinValue("");
      onDemoUnlocked(res.demoToken);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setPinError(s.demoPinWrong);
      } else {
        setPinError(s.pairError);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="app-main">
      {feedback && (
        <div className="banner banner--info" role="status">
          <span className="banner-sub" style={{ color: "var(--tx-primary)" }}>
            {feedback}
          </span>
        </div>
      )}

      {/* Push Alerts — Rectangular ON | OFF */}
      <section className="panel">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ flex: 1 }}>
            <h2 className="section-title">{s.settingsPushTitle}</h2>
            <p className="small-dim">{s.settingsPushSub}</p>
          </div>
          <OnOffPair<"on" | "off">
            inline
            value={state.settings.pushEnabled ? "on" : "off"}
            leftValue="on"
            leftLabel={s.settingsOn}
            rightValue="off"
            rightLabel={s.settingsOff}
            onChange={handlePushToggle}
          />
        </div>

        {pushStatusText && (
          <p className="small-dim" style={{ color: pushStatusColor }}>
            {pushStatusText}
          </p>
        )}

        {isIosBrowser && localPushStatus !== "unsupported_ios_browser" && (
          <p className="small-dim">{s.settingsPushIosHint}</p>
        )}

        {state.settings.pushEnabled && localPushStatus === "not_subscribed" && (
          <ActionButton
            variant="amber"
            compact
            title={s.settingsPushEnableThisPhone}
            disabled={busy}
            onClick={() => void handlePushToggle("on")}
          />
        )}

        <ActionButton
          variant="secondary"
          compact
          title={s.settingsPushTest}
          disabled={busy}
          onClick={() => void handleTestAlert()}
        />
      </section>

      {/* Backup Email — Rectangular ON | OFF */}
      <section className="panel">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ flex: 1 }}>
            <h2 className="section-title">{s.settingsEmailTitle}</h2>
            <p className="small-dim">{s.settingsEmailSub}</p>
          </div>
          <OnOffPair<"on" | "off">
            inline
            value={state.settings.emailEnabled ? "on" : "off"}
            leftValue="on"
            leftLabel={s.settingsOn}
            rightValue="off"
            rightLabel={s.settingsOff}
            onChange={(next) => onUpdateSettings({ emailEnabled: next === "on" })}
          />
        </div>

        <input
          className="input"
          type="email"
          placeholder={s.settingsEmailPlaceholder}
          value={emailInput}
          onChange={(e) => setEmailInput(e.target.value)}
        />
        <ActionButton
          variant="secondary"
          compact
          title={s.settingsEmailSave}
          disabled={busy}
          onClick={handleSaveEmail}
        />
        <p
          className="small-dim"
          style={{
            color: state.emailProviderConfigured ? "var(--sig-ok)" : "var(--tx-muted)",
          }}
        >
          {state.emailProviderConfigured ? s.settingsEmailReady : s.settingsEmailNotReady}
        </p>
      </section>

      {/* Language — Rectangular ENGLISH | TAGALOG-ENGLISH */}
      <section className="panel">
        <div>
          <h2 className="section-title">{s.settingsLangTitle}</h2>
          <p className="small-dim">{s.settingsLangSub}</p>
        </div>
        <OnOffPair<AppLanguage>
          value={language}
          leftValue="en"
          leftLabel={s.settingsLangEn}
          rightValue="tl_en"
          rightLabel={s.settingsLangTl}
          onChange={(next) => onUpdateSettings({ language: next })}
        />
      </section>

      {/* Paired Unit */}
      <section className="panel">
        <div className="phase-header">
          <div className="phase-header-text">
            <h2 className="section-title">{s.settingsUnitTitle}</h2>
            <p className="small-dim">
              {state.unitName} — {state.farmName}
            </p>
          </div>
          <QrIcon size={22} color="var(--tx-secondary)" />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <ActionButton
            variant="secondary"
            compact
            title={s.settingsInstallBtn}
            onClick={() => {
              if (installPrompt) onInstallClick();
              else setShowInstallTip((v) => !v);
            }}
          />
          <ActionButton
            variant="secondary"
            compact
            title={s.settingsUnpairBtn}
            onClick={onUnpair}
          />
        </div>

        {showInstallTip && (
          <div className="card edge-row" style={{ flexDirection: "row" }}>
            <span className="small-dim" style={{ flex: 1 }}>
              {isIosDevice()
                ? s.installIosStep
                : installPrompt
                  ? s.installAndroidStep
                  : s.installAndroidMenuStep}
            </span>
            <ShareIcon size={18} color="var(--tx-secondary)" />
          </div>
        )}
      </section>

      {/* Service / Defense Demo Mode (PIN Locked — switches to AMBER with dark ink when active!) */}
      <section
        className="panel"
        style={
          demoUnlocked || state.isDemo
            ? { backgroundColor: "var(--btn-amber)", color: "var(--tx-inverse)" }
            : undefined
        }
      >
        <div className="phase-header">
          <div className="phase-header-text">
            <h2
              className="section-title"
              style={demoUnlocked || state.isDemo ? { color: "var(--tx-inverse)" } : undefined}
            >
              {s.demoCardTitle}
            </h2>
            <p
              className="small-dim"
              style={demoUnlocked || state.isDemo ? { color: "var(--tx-inverse-sub)" } : undefined}
            >
              {demoUnlocked || state.isDemo ? s.demoCardSubActive : s.demoCardSubLocked}
            </p>
          </div>
          <LockIcon
            size={22}
            color={demoUnlocked || state.isDemo ? "var(--tx-inverse)" : "var(--tx-secondary)"}
          />
        </div>

        {!demoUnlocked ? (
          <ActionButton
            variant="secondary"
            compact
            title={s.demoUnlockBtn}
            onClick={() => {
              setPinError(null);
              setPinValue("");
              setPinModalOpen(true);
            }}
          />
        ) : (
          <>
            <ul className="demo-explain-list">
              {s.demoExplainItems.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
              {DEMO_BUTTONS.map((b) => {
                const isActive =
                  (b.id === "offline" && state.offline) ||
                  (!state.offline &&
                    ((b.id === "idle" && state.mode === DryerMode.IDLE) ||
                      (b.id === "preflight" && state.mode === DryerMode.PREFLIGHT) ||
                      (b.id === "sun_baking" && state.mode === DryerMode.SUN_BAKING) ||
                      (b.id === "hotspot" && state.mode === DryerMode.CLOUD_REST) ||
                      (b.id === "aeration" && state.mode === DryerMode.AERATION) ||
                      (b.id === "complete" && state.mode === DryerMode.COMPLETE) ||
                      (b.id === "cooldown" && state.mode === DryerMode.MANUAL_COOLDOWN) ||
                      (b.id === "fault" && state.mode === DryerMode.FAULT) ||
                      (b.id === "recovery" && state.mode === DryerMode.RECOVERY)));
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onDemoScenario(b.id)}
                    style={{
                      minHeight: 40,
                      padding: "8px 8px",
                      borderRadius: "var(--r-sm)",
                      backgroundColor: isActive
                        ? "var(--tx-inverse)"
                        : "rgba(11, 13, 16, 0.14)",
                      color: isActive ? "var(--tx-primary)" : "var(--tx-inverse)",
                      fontSize: 12,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {b.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onDemoScenario("exit")}
              style={{
                minHeight: 44,
                borderRadius: "var(--r-btn)",
                backgroundColor: "var(--tx-inverse)",
                color: "var(--tx-primary)",
                fontSize: 13,
                fontWeight: 700,
                whiteSpace: "nowrap",
              }}
            >
              {s.demoExitBtn}
            </button>
          </>
        )}
      </section>

      {/* Demo Mode PIN Modal (PIN is ONLY here, never on Start/Stop!) */}
      {pinModalOpen && (
        <div
          className="modal-backdrop modal-backdrop--center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-pin-title"
          onClick={() => setPinModalOpen(false)}
        >
          <form
            className="modal-card"
            onSubmit={handlePinSubmit}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="phase-header">
              <h2 id="demo-pin-title" className="phase-title" style={{ flex: 1, minWidth: 0 }}>
                {s.demoPinModalTitle}
              </h2>
              <LockIcon size={22} color="var(--sig-amber)" />
            </div>
            <p className="muted-text">{s.demoPinModalSub}</p>
            <input
              className="input"
              type="password"
              inputMode="numeric"
              autoFocus
              placeholder={s.demoPinPlaceholder}
              value={pinValue}
              onChange={(e) => setPinValue(e.target.value)}
            />
            {pinError && (
              <div className="banner banner--danger" role="alert">
                <span className="banner-sub" style={{ color: "#f6d5d2" }}>
                  {pinError}
                </span>
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <ActionButton
                variant="secondary"
                compact
                title={s.demoPinCancel}
                onClick={() => setPinModalOpen(false)}
              />
              <ActionButton
                type="submit"
                variant="amber"
                compact
                title={s.demoPinConfirm}
                disabled={busy || !pinValue.trim()}
              />
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
