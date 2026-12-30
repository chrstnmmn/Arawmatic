import { deletePushSubscription, fetchVapidPublicKey, savePushSubscription } from "./api";

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const mediaStandalone = window.matchMedia?.("(display-mode: standalone)").matches;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(mediaStandalone || iosStandalone);
}

export function isIosDevice(): boolean {
  if (typeof window === "undefined") return false;
  return /iPad|iPhone|iPod/.test(window.navigator.userAgent);
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

export type LocalPushStatus =
  | "checking"
  | "subscribed"
  | "not_subscribed"
  | "denied"
  | "unsupported_ios_browser"
  | "unsupported";

export type SubscribePushResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "unsupported_ios_browser"
        | "unsupported"
        | "permission_denied"
        | "vapid_not_configured"
        | "error";
      detail?: string;
    };

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string | null {
  if (!buf) return null;
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function arrayBuffersEqual(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const viewA = new Uint8Array(a);
  for (let i = 0; i < viewA.length; i++) {
    if (viewA[i] !== b[i]) return false;
  }
  return true;
}

function extractSubscriptionPayload(sub: PushSubscription): PushSubscriptionJSON | null {
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh ?? arrayBufferToBase64Url(sub.getKey("p256dh"));
  const auth = json.keys?.auth ?? arrayBufferToBase64Url(sub.getKey("auth"));
  if (!sub.endpoint || !p256dh || !auth) return null;
  return {
    endpoint: sub.endpoint,
    keys: { p256dh, auth },
  };
}

export async function getLocalPushStatus(): Promise<LocalPushStatus> {
  if (isIosDevice() && !isStandalonePwa()) {
    return "unsupported_ios_browser";
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "denied") {
    return "denied";
  }
  if (Notification.permission !== "granted") {
    return "not_subscribed";
  }
  try {
    const reg =
      (await navigator.serviceWorker.getRegistration()) ?? (await registerServiceWorker());
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return sub ? "subscribed" : "not_subscribed";
  } catch {
    return "not_subscribed";
  }
}

export async function subscribeToWebPush(opts?: {
  forceResubscribe?: boolean;
}): Promise<SubscribePushResult> {
  if (isIosDevice() && !isStandalonePwa()) {
    return { ok: false, reason: "unsupported_ios_browser" };
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { ok: false, reason: "unsupported" };
  }

  // Critical for iOS Safari: requestPermission() must run before any other await
  if (Notification.permission === "denied") {
    return { ok: false, reason: "permission_denied" };
  }
  if (Notification.permission === "default") {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      return { ok: false, reason: "permission_denied" };
    }
  }

  try {
    const { publicKey, configured } = await fetchVapidPublicKey();
    if (!configured || !publicKey) {
      return { ok: false, reason: "vapid_not_configured" };
    }

    if (!(await navigator.serviceWorker.getRegistration())) {
      await registerServiceWorker();
    }
    const reg = await navigator.serviceWorker.ready;
    const expectedKey = urlBase64ToUint8Array(publicKey);

    let sub = await reg.pushManager.getSubscription();
    const keyMismatch =
      sub &&
      sub.options?.applicationServerKey &&
      !arrayBuffersEqual(sub.options.applicationServerKey, expectedKey);

    if (sub && (opts?.forceResubscribe || keyMismatch)) {
      const oldEndpoint = sub.endpoint;
      try {
        await sub.unsubscribe();
      } catch {
        // ignore unsubscribe error
      }
      if (oldEndpoint) {
        await deletePushSubscription(oldEndpoint).catch(() => {});
      }
      sub = null;
    }

    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedKey,
      });
    }

    const payload = extractSubscriptionPayload(sub);
    if (!payload) {
      return { ok: false, reason: "error", detail: "Missing subscription keys" };
    }

    await savePushSubscription(payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: "error", detail: err instanceof Error ? err.message : String(err) };
  }
}

export function syncAppBadge(unreadCount: number): void {
  if (typeof navigator === "undefined") return;
  const nav = navigator as Navigator & {
    setAppBadge?: (contents?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (unreadCount > 0 && typeof nav.setAppBadge === "function") {
      void nav.setAppBadge(unreadCount).catch(() => {});
    } else if (unreadCount <= 0 && typeof nav.clearAppBadge === "function") {
      void nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // ignore unsupported Badging API errors
  }
}

export async function syncExistingPushSubscription(): Promise<void> {
  if (typeof window === "undefined") return;
  if (isIosDevice() && !isStandalonePwa()) return;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return;
  }
  if (Notification.permission !== "granted") return;
  try {
    await subscribeToWebPush();
  } catch {
    // ignore background sync failures
  }
}

export async function unsubscribeFromWebPush(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await deletePushSubscription(sub.endpoint);
      await sub.unsubscribe();
    }
  } catch {
    // ignore
  }
}
