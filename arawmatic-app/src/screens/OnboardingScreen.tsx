import { useCallback, useEffect, useState } from "react";
import type { AppLanguage } from "../../shared/types";
import { ActionButton } from "../components/ActionButton";
import { QrIcon, ShareIcon, SunIcon } from "../components/BareIcons";
import { OnOffPair } from "../components/OnOffPair";
import { QrScannerModal } from "../components/QrScannerModal";
import { t } from "../i18n/strings";
import { ApiError, setStoredSessionToken, verifyPairingToken } from "../lib/api";
import {
  isIosDevice,
  isStandalonePwa,
  type BeforeInstallPromptEvent,
} from "../lib/pwa";

interface OnboardingScreenProps {
  language: AppLanguage;
  installPrompt: BeforeInstallPromptEvent | null;
  onLanguageChange: (lang: AppLanguage) => void;
  onInstallClick: () => void;
  onPaired: () => void;
}

export function OnboardingScreen({
  language,
  installPrompt,
  onLanguageChange,
  onInstallClick,
  onPaired,
}: OnboardingScreenProps) {
  const s = t(language);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const standalone = isStandalonePwa();
  const isIos = isIosDevice();

  // Support magic link ?token=ARW-... auto-fill
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linkToken = params.get("token");
    if (linkToken) {
      setToken(linkToken);
    }
  }, []);

  const pairWithToken = useCallback(
    async (rawToken: string) => {
      const cleaned = rawToken.trim();
      if (!cleaned) return;
      setBusy(true);
      setError(null);
      try {
        const res = await verifyPairingToken(cleaned);
        setStoredSessionToken(res.sessionToken);
        if (window.location.search.includes("token=")) {
          window.history.replaceState({}, "", window.location.pathname + window.location.hash);
        }
        onPaired();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setError(s.pairInvalid);
        } else {
          setError(s.pairError);
        }
      } finally {
        setBusy(false);
      }
    },
    [onPaired, s.pairError, s.pairInvalid]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await pairWithToken(token);
  };

  const handleQrDetected = useCallback(
    (detected: string) => {
      setScannerOpen(false);
      setToken(detected);
      void pairWithToken(detected);
    },
    [pairWithToken]
  );

  return (
    <main className="app-main app-main--no-nav" style={{ justifyContent: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: "12px 0 6px" }}>
        <SunIcon size={40} color="var(--sig-amber)" />
        <span className="phase-eyebrow">{s.pairEyebrow}</span>
        <h1 className="phase-title" style={{ textAlign: "center", fontSize: 24 }}>
          {s.pairTitle}
        </h1>
        <p className="muted-text" style={{ textAlign: "center", maxWidth: 320 }}>
          {s.pairSub}
        </p>
      </div>

      <div className="panel">
        <OnOffPair<AppLanguage>
          value={language}
          leftValue="en"
          leftLabel={s.settingsLangEn}
          rightValue="tl_en"
          rightLabel={s.settingsLangTl}
          onChange={onLanguageChange}
        />

        <ActionButton
          variant="light"
          title={s.scanQrBtn}
          subtitle={s.scanQrBtnSub}
          disabled={busy}
          onClick={() => setScannerOpen(true)}
        />

        <div className="hairline" />

        <form
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <QrIcon size={18} color="var(--tx-muted)" />
            <label htmlFor="pairing-token" className="label-caps">
              {s.pairTokenLabel}
            </label>
          </div>

          <input
            id="pairing-token"
            className="input"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            placeholder={s.pairTokenPlaceholder}
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />

          {error && (
            <div className="banner banner--danger" role="alert">
              <span className="banner-sub" style={{ color: "#f6d5d2" }}>
                {error}
              </span>
            </div>
          )}

          <ActionButton
            type="submit"
            variant="amber"
            title={busy ? "..." : s.pairBtn}
            subtitle={s.pairBtnSub}
            disabled={busy || !token.trim()}
          />
        </form>
      </div>

      <div className="panel" style={{ gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <ShareIcon size={18} color="var(--tx-secondary)" />
          <h2 className="section-title">{s.installTitle}</h2>
        </div>

        {standalone ? (
          <p className="small-dim" style={{ color: "var(--sig-ok)" }}>
            {s.installDone}
          </p>
        ) : isIos ? (
          <p className="muted-text">{s.installIosStep}</p>
        ) : (
          <>
            <p className="muted-text">
              {installPrompt ? s.installAndroidStep : s.installAndroidMenuStep}
            </p>
            {installPrompt && (
              <ActionButton
                variant="secondary"
                compact
                title={s.installBtn}
                onClick={onInstallClick}
              />
            )}
          </>
        )}
      </div>
      <QrScannerModal
        open={scannerOpen}
        title={s.scanQrTitle}
        hint={s.scanQrHint}
        deniedMsg={s.scanQrDenied}
        unsupportedMsg={s.scanQrUnsupported}
        closeLabel={s.scanQrClose}
        onDetected={handleQrDetected}
        onClose={() => setScannerOpen(false)}
      />
    </main>
  );
}
