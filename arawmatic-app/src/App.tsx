import { useCallback, useEffect, useRef, useState } from "react";
import {
  DryerMode,
  type AlertSettings,
  type AppLanguage,
  type CommandTypeValue,
  type DemoScenario,
  type DeviceStatePayload,
} from "../shared/types";
import { ActionButton } from "./components/ActionButton";
import { AlertsDrawer } from "./components/AlertsDrawer";
import { BottomTabBar, type AppTab } from "./components/BottomTabBar";
import { TopAppBar } from "./components/TopAppBar";
import { t } from "./i18n/strings";
import {
  ApiError,
  acknowledgeAlerts,
  clearAllAlerts,
  fetchDeviceState,
  getStoredDemoToken,
  getStoredSessionToken,
  sendDryerCommand,
  setStoredDemoToken,
  setStoredSessionToken,
  triggerDemoScenario,
  updateSettings,
} from "./lib/api";
import {
  registerServiceWorker,
  syncExistingPushSubscription,
  type BeforeInstallPromptEvent,
} from "./lib/pwa";
import { HistoryScreen } from "./screens/HistoryScreen";
import { LiveScreen } from "./screens/LiveScreen";
import { OnboardingScreen } from "./screens/OnboardingScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { ThermalScreen } from "./screens/ThermalScreen";

const TAB_ORDER: AppTab[] = ["live", "thermal", "history", "settings"];
type TabDirection = "forward" | "backward" | "fade";

function readTabFromHash(): AppTab {
  const raw = window.location.hash.replace(/^#/, "");
  if (raw === "thermal" || raw === "history" || raw === "settings") return raw;
  return "live";
}

export function App() {
  const [paired, setPaired] = useState<boolean>(() => Boolean(getStoredSessionToken()));
  const [state, setState] = useState<DeviceStatePayload | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>(() => readTabFromHash());
  const [tabDirection, setTabDirection] = useState<TabDirection>("fade");
  const [language, setLanguage] = useState<AppLanguage>("en");
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [demoToken, setDemoToken] = useState<string | null>(() => getStoredDemoToken());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [stateReceivedAtMs, setStateReceivedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connectSlow, setConnectSlow] = useState(false);
  const reconnectWsRef = useRef<(() => void) | null>(null);
  const sendWsCommandRef = useRef<((cmdType: CommandTypeValue) => boolean) | null>(null);
  const activeTabRef = useRef<AppTab>(activeTab);
  activeTabRef.current = activeTab;
  const isPreflightRef = useRef<boolean>(false);

  const elapsedSinceRecv = Math.max(0, Math.floor((nowMs - stateReceivedAtMs) / 1000));
  const liveLastSeenSec = state ? state.lastSeenSec + elapsedSinceRecv : 0;
  const timeoutSec = state?.offlineTimeoutSec || 12;
  const liveOffline = state ? state.offline || liveLastSeenSec > timeoutSec : false;
  const isPreflight = Boolean(paired && state && !liveOffline && state.mode === DryerMode.PREFLIGHT);
  isPreflightRef.current = isPreflight;

  const navigateToTab = useCallback(
    (nextTab: AppTab, opts?: { syncHash?: boolean; scrollTop?: boolean }) => {
      if (isPreflightRef.current && nextTab !== "live") {
        if (window.location.hash !== "#live") {
          window.location.hash = "live";
        }
        return;
      }
      if (nextTab === activeTabRef.current) {
        if (opts?.syncHash && window.location.hash !== `#${nextTab}`) {
          window.location.hash = nextTab;
        }
        return;
      }
      const prevIdx = TAB_ORDER.indexOf(activeTabRef.current);
      const nextIdx = TAB_ORDER.indexOf(nextTab);
      const dir: TabDirection = nextIdx > prevIdx ? "forward" : "backward";
      activeTabRef.current = nextTab;
      setTabDirection(dir);
      setActiveTab(nextTab);
      if (opts?.syncHash !== false && window.location.hash !== `#${nextTab}`) {
        window.location.hash = nextTab;
      }
      if (opts?.scrollTop !== false) {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    },
    []
  );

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
    const handleHashChange = () => navigateToTab(readTabFromHash(), { syncHash: false });
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("hashchange", handleHashChange);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, [navigateToTab]);

  useEffect(() => {
    if (!isPreflight) return;
    setAlertsOpen(false);
    navigateToTab("live", { syncHash: true, scrollTop: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [isPreflight, navigateToTab]);

  useEffect(() => {
    if (!paired || state) {
      setConnectSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setConnectSlow(true), 4000);
    return () => window.clearTimeout(timer);
  }, [paired, state]);

  const refreshState = useCallback(async () => {
    if (!paired) return;
    try {
      const next = await fetchDeviceState();
      setState(next);
      setStateReceivedAtMs(Date.now());
      setConnectError(null);
      setLanguage(next.settings.language);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setStoredSessionToken(null);
        setPaired(false);
        setState(null);
        setConnectError(null);
      } else {
        setConnectError("Could not reach the dryer server. Check your internet and try again.");
      }
    }
  }, [paired]);

  useEffect(() => {
    if (!paired) {
      reconnectWsRef.current = null;
      sendWsCommandRef.current = null;
      return;
    }
    refreshState();
    void syncExistingPushSubscription();

    let closed = false;
    let ws: WebSocket | null = null;
    let wsOpen = false;
    let lastWsActivityMs = Date.now();
    let retryTimer: number | null = null;
    let pingTimer: number | null = null;
    let backoffMs = 1000;

    const clearTimers = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const connectWs = () => {
      if (closed) return;
      const session = getStoredSessionToken();
      if (!session) return;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${proto}//${window.location.host}/api/ws/client?token=${encodeURIComponent(session)}`;
      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        retryTimer = window.setTimeout(connectWs, backoffMs);
        backoffMs = Math.min(10000, backoffMs * 2);
        return;
      }
      ws = socket;

      const scheduleReconnect = () => {
        if (ws !== socket) return;
        wsOpen = false;
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (closed) return;
        if (retryTimer !== null) window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(connectWs, backoffMs);
        backoffMs = Math.min(10000, backoffMs * 2);
      };

      socket.addEventListener("open", () => {
        if (ws !== socket) return;
        wsOpen = true;
        lastWsActivityMs = Date.now();
        backoffMs = 1000;
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws !== socket) return;
          if (Date.now() - lastWsActivityMs > 15000) {
            try {
              socket.close();
            } catch {
              scheduleReconnect();
            }
            return;
          }
          if (socket.readyState === WebSocket.OPEN) {
            try {
              socket.send("ping");
            } catch {
              scheduleReconnect();
            }
          }
        }, 10000);
      });

      socket.addEventListener("message", (evt) => {
        if (ws !== socket) return;
        lastWsActivityMs = Date.now();
        if (typeof evt.data !== "string" || evt.data === "pong") return;
        try {
          const msg = JSON.parse(evt.data) as { type?: string; state?: DeviceStatePayload };
          if (msg.type === "state" && msg.state) {
            setState(msg.state);
            setStateReceivedAtMs(Date.now());
            setConnectError(null);
            setLanguage(msg.state.settings.language);
          }
        } catch {
          // ignore malformed frame
        }
      });

      socket.addEventListener("close", scheduleReconnect);
      socket.addEventListener("error", () => {
        if (ws !== socket) return;
        try {
          socket.close();
        } catch {
          scheduleReconnect();
        }
      });
    };

    const forceReconnect = () => {
      if (closed) return;
      backoffMs = 1000;
      const old = ws;
      ws = null;
      wsOpen = false;
      clearTimers();
      if (old && old.readyState !== WebSocket.CLOSED) {
        try {
          old.close();
        } catch {
          // ignore
        }
      }
      connectWs();
    };

    reconnectWsRef.current = forceReconnect;
    sendWsCommandRef.current = (cmdType: CommandTypeValue): boolean => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "command", cmd_type: cmdType }));
          return true;
        } catch {
          return false;
        }
      }
      return false;
    };
    connectWs();

    // HTTP fallback poll runs whenever WS is closed OR quiet for >6s
    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        (!wsOpen || Date.now() - lastWsActivityMs > 6000)
      ) {
        refreshState();
      }
    }, 3000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshState();
        if (!wsOpen || Date.now() - lastWsActivityMs > 10000) {
          forceReconnect();
        }
      }
    };
    const onOnline = () => {
      refreshState();
      forceReconnect();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);

    return () => {
      closed = true;
      reconnectWsRef.current = null;
      sendWsCommandRef.current = null;
      clearTimers();
      if (ws) {
        const old = ws;
        ws = null;
        try {
          old.close();
        } catch {
          // ignore
        }
      }
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, [paired, refreshState]);

  const handleRetryConnection = useCallback(async () => {
    setConnectError(null);
    reconnectWsRef.current?.();
    await refreshState();
  }, [refreshState]);

  const handleSelectTab = (tab: AppTab) => {
    navigateToTab(tab, { syncHash: true });
  };

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  const handleCommand = async (cmdType: CommandTypeValue) => {
    if (sendWsCommandRef.current?.(cmdType)) {
      return;
    }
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
      <div
        className="app-shell"
        style={{
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          gap: 14,
          textAlign: "center",
        }}
      >
        <span className="muted-text">
          {connectError ?? "Connecting to Arawmatic #01..."}
        </span>
        {(connectError || connectSlow) && (
          <div style={{ width: "100%", maxWidth: 280, display: "flex", flexDirection: "column", gap: 8 }}>
            <ActionButton
              variant="amber"
              compact
              title="RETRY CONNECTION"
              onClick={() => void handleRetryConnection()}
            />
            <ActionButton
              variant="secondary"
              compact
              title={s.settingsUnpairBtn}
              onClick={handleUnpair}
            />
          </div>
        )}
      </div>
    );
  }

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
        alertsDisabled={isPreflight}
        onOpenAlerts={() => setAlertsOpen(true)}
      />

      <div key={activeTab} className={`tab-stage tab-stage--${tabDirection}`}>
        {activeTab === "live" && (
          <LiveScreen
            state={liveState}
            language={language}
            demoUnlocked={demoUnlocked}
            onCommand={handleCommand}
            onDemoScenario={handleDemoScenario}
            onRetryConnection={handleRetryConnection}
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
            onRefreshState={refreshState}
            onDemoUnlocked={(tok) => setDemoToken(tok)}
            onDemoScenario={handleDemoScenario}
            onUnpair={handleUnpair}
            onInstallClick={handleInstallClick}
          />
        )}
      </div>

      <BottomTabBar
        activeTab={activeTab}
        lockedToLive={isPreflight}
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
        clearAllLabel={s.alertsClearAll}
        emptyLabel={s.alertsEmpty}
        closeLabel={s.alertsClose}
        onMarkRead={async () => {
          await acknowledgeAlerts();
          await refreshState();
        }}
        onClearAll={async () => {
          await clearAllAlerts();
          await refreshState();
        }}
        onClose={() => setAlertsOpen(false)}
      />
    </div>
  );
}
export default App;
