import { useCallback, useEffect, useState } from "react";
import {
  DryerMode,
  type AlertSettings,
  type AppLanguage,
  type CommandTypeValue,
  type DemoScenario,
  type DeviceStatePayload,
} from "../shared/types";
import { AlertsDrawer } from "./components/AlertsDrawer";
import { BottomTabBar, type AppTab } from "./components/BottomTabBar";
import { TopAppBar } from "./components/TopAppBar";
import { t } from "./i18n/strings";
import {
  ApiError,
  acknowledgeAlerts,
  fetchDeviceState,
  getStoredDemoToken,
  getStoredSessionToken,
  sendDryerCommand,
  setStoredDemoToken,
  setStoredSessionToken,
  triggerDemoScenario,
  updateSettings,
} from "./lib/api";
import { registerServiceWorker, type BeforeInstallPromptEvent } from "./lib/pwa";
import { HistoryScreen } from "./screens/HistoryScreen";
import { LiveScreen } from "./screens/LiveScreen";
import { OnboardingScreen } from "./screens/OnboardingScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { ThermalScreen } from "./screens/ThermalScreen";

function readTabFromHash(): AppTab {
  const raw = window.location.hash.replace(/^#/, "");
  if (raw === "thermal" || raw === "history" || raw === "settings") return raw;
  return "live";
}

export function App() {
  const [paired, setPaired] = useState<boolean>(() => Boolean(getStoredSessionToken()));
  const [state, setState] = useState<DeviceStatePayload | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>(() => readTabFromHash());
  const [language, setLanguage] = useState<AppLanguage>("en");
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [demoToken, setDemoToken] = useState<string | null>(() => getStoredDemoToken());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [stateReceivedAtMs, setStateReceivedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const tick = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(tick);
  }, []);

  const s = t(language);
  const demoUnlocked = Boolean(demoToken);

  useEffect(() => {
    registerServiceWorker();
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleHashChange = () => setActiveTab(readTabFromHash());
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("hashchange", handleHashChange);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, []);

  const refreshState = useCallback(async () => {
    if (!paired) return;
    try {
      const next = await fetchDeviceState();
      setState(next);
      setStateReceivedAtMs(Date.now());
      setLanguage(next.settings.language);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setStoredSessionToken(null);
        setPaired(false);
        setState(null);
      }
    }
  }, [paired]);

  useEffect(() => {
    if (!paired) return;
    refreshState();

    let closed = false;
    let ws: WebSocket | null = null;
    let wsOpen = false;
    let retryTimer: number | null = null;
    let pingTimer: number | null = null;
    let backoffMs = 1000;

    const connectWs = () => {
      if (closed) return;
      const session = getStoredSessionToken();
      if (!session) return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${proto}//${window.location.host}/api/ws/client?token=${encodeURIComponent(session)}`;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        return;
      }

      ws.addEventListener("open", () => {
        wsOpen = true;
        backoffMs = 1000;
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) ws.send("ping");
        }, 25000);
      });

      ws.addEventListener("message", (evt) => {
        if (typeof evt.data !== "string" || evt.data === "pong") return;
        try {
          const msg = JSON.parse(evt.data) as { type?: string; state?: DeviceStatePayload };
          if (msg.type === "state" && msg.state) {
            setState(msg.state);
            setStateReceivedAtMs(Date.now());
            setLanguage(msg.state.settings.language);
          }
        } catch {
          // ignore malformed frame
        }
      });

      const scheduleReconnect = () => {
        wsOpen = false;
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (closed) return;
        retryTimer = window.setTimeout(connectWs, backoffMs);
        backoffMs = Math.min(10000, backoffMs * 2);
      };

      ws.addEventListener("close", scheduleReconnect);
      ws.addEventListener("error", () => {
        ws?.close();
      });
    };

    connectWs();

    // Fallback poll keeps data fresh if WS is temporarily offline
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !wsOpen) {
        refreshState();
      }
    }, 3000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshState();
        if (!wsOpen) connectWs();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      closed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (ws) ws.close();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [paired, refreshState]);

  const handleSelectTab = (tab: AppTab) => {
    setActiveTab(tab);
    window.location.hash = tab;
  };

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  const handleCommand = async (cmdType: CommandTypeValue) => {
    await sendDryerCommand(cmdType);
    await refreshState();
  };

  const handleUpdateSettings = async (patch: Partial<AlertSettings>) => {
    if (patch.language) setLanguage(patch.language);
    const res = await updateSettings(patch);
    setState((prev) =>
      prev
        ? {
            ...prev,
            settings: res.settings,
            emailProviderConfigured: res.emailProviderConfigured,
          }
        : prev
    );
  };

  const handleDemoScenario = async (scenario: DemoScenario) => {
    try {
      await triggerDemoScenario(scenario);
      if (scenario === "exit") {
        setStoredDemoToken(null);
        setDemoToken(null);
      }
      await refreshState();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setStoredDemoToken(null);
        setDemoToken(null);
      }
    }
  };

  const handleUnpair = () => {
    setStoredSessionToken(null);
    setStoredDemoToken(null);
    setDemoToken(null);
    setState(null);
    setPaired(false);
  };

  if (!paired) {
    return (
      <div className="app-shell">
        <OnboardingScreen
          language={language}
          installPrompt={installPrompt}
          onLanguageChange={setLanguage}
          onInstallClick={handleInstallClick}
          onPaired={() => setPaired(true)}
        />
      </div>
    );
  }

  if (!state) {
    return (
      <div className="app-shell" style={{ alignItems: "center", justifyContent: "center" }}>
        <span className="muted-text">Connecting to Arawmatic #01...</span>
      </div>
    );
  }

  const elapsedSinceRecv = Math.max(0, Math.floor((nowMs - stateReceivedAtMs) / 1000));
  const liveLastSeenSec = state.lastSeenSec + elapsedSinceRecv;
  const timeoutSec = state.offlineTimeoutSec || 12;
  const liveOffline = state.offline || liveLastSeenSec > timeoutSec;
  const liveState: DeviceStatePayload = {
    ...state,
    lastSeenSec: liveLastSeenSec,
    offline: liveOffline,
  };

  const statusTone = liveState.offline
    ? "danger"
    : liveState.isDemo
      ? "amber"
      : liveState.mode === DryerMode.FAULT
        ? "danger"
        : liveState.mode === DryerMode.CLOUD_REST ||
            liveState.mode === DryerMode.AERATION ||
            liveState.mode === DryerMode.MANUAL_COOLDOWN
          ? "cool"
          : "ok";

  const statusText = liveState.offline
    ? s.offlineNoHeartbeat(s.updatedAgo(liveState.lastSeenSec))
    : liveState.isDemo
      ? `${s.statusDemo} • ${s.updatedAgo(liveState.lastSeenSec)}`
      : `${s.statusLive} • ${s.updatedAgo(liveState.lastSeenSec)}`;

  const topbarTitle = liveState.offline ? s.statusHmiOff : liveState.unitName;

  return (
    <div className="app-shell">
      <TopAppBar
        unitName={topbarTitle}
        statusText={statusText}
        statusTone={statusTone}
        unreadCount={liveState.unreadAlertCount}
        onOpenAlerts={() => setAlertsOpen(true)}
      />

      {activeTab === "live" && (
        <LiveScreen
          state={liveState}
          language={language}
          demoUnlocked={demoUnlocked}
          onCommand={handleCommand}
          onDemoScenario={handleDemoScenario}
          onRetryConnection={refreshState}
          onOpenThermal={() => handleSelectTab("thermal")}
          onOpenHistory={() => handleSelectTab("history")}
        />
      )}

      {activeTab === "thermal" && <ThermalScreen state={liveState} language={language} />}

      {activeTab === "history" && <HistoryScreen language={language} />}

      {activeTab === "settings" && (
        <SettingsScreen
          state={liveState}
          language={language}
          demoUnlocked={demoUnlocked}
          installPrompt={installPrompt}
          onUpdateSettings={handleUpdateSettings}
          onDemoUnlocked={(tok) => setDemoToken(tok)}
          onDemoScenario={handleDemoScenario}
          onUnpair={handleUnpair}
          onInstallClick={handleInstallClick}
        />
      )}

      <BottomTabBar
        activeTab={activeTab}
        labels={{
          live: s.navLive,
          thermal: s.navThermal,
          history: s.navHistory,
          settings: s.navSettings,
        }}
        onSelect={handleSelectTab}
      />

      <AlertsDrawer
        open={alertsOpen}
        alerts={state.alerts}
        language={language}
        title={s.alertsTitle}
        markReadLabel={s.alertsMarkRead}
        emptyLabel={s.alertsEmpty}
        closeLabel={s.alertsClose}
        onMarkRead={async () => {
          await acknowledgeAlerts();
          await refreshState();
        }}
        onClose={() => setAlertsOpen(false)}
      />
    </div>
  );
}
export default App;
