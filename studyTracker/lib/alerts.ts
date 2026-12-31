/** Alerts of this browser that arrive with the app closed. The server side is lib/push.ts. */
import { BASE_PATH } from "@/config/base-path";
import { api } from "./client";

/**
 * `on`: they arrive. `ask`: a click can allow them. `blocked`: the user said no
 * to the browser. `install`: iPhone or iPad, only from the Home Screen.
 * `https`: the address is not secure. `none`: this browser can't.
 */
export type AlertState = "on" | "ask" | "blocked" | "install" | "https" | "none";

/** iPhone or iPad. An iPad says it is a Mac, but no Mac has a touch screen. */
export const isApplePad = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const fromHomeScreen = () => !!(navigator as { standalone?: boolean }).standalone || window.matchMedia("(display-mode: standalone)").matches;

const registration = () => navigator.serviceWorker.getRegistration(`${BASE_PATH}/`);

export async function alertState(): Promise<AlertState> {
  if (!window.isSecureContext) return "https";
  if (isApplePad() && !fromHomeScreen()) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "none";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission === "default") return "ask";
  return (await (await registration())?.pushManager.getSubscription()) ? "on" : "ask";
}

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Ask the browser. Call it inside a click: Safari refuses it anywhere else. */
export async function allowAlerts(): Promise<AlertState> {
  if ((await Notification.requestPermission()) !== "granted") return alertState();
  const reg = await navigator.serviceWorker.register(`${BASE_PATH}/sw.js`, { scope: `${BASE_PATH}/` });
  const worker = reg.active ?? reg.waiting ?? reg.installing;
  if (worker && worker.state !== "activated")
    await new Promise<void>((done) => {
      worker.addEventListener("statechange", () => worker.state === "activated" && done());
      setTimeout(done, 5000);
    });
  const { key } = await api<{ key: string }>("/api/push");
  const options = { userVisibleOnly: true, applicationServerKey: bytes(key) };
  const sub = await reg.pushManager.subscribe(options).catch(async (e) => {
    // Allowed for other keys of the server (a new installation): start again.
    const old = await reg.pushManager.getSubscription();
    if (!old) throw new Error(e?.name === "NotAllowedError" ? "The browser refused the alerts." : "This browser could not set up the alerts. Try again later.");
    await old.unsubscribe();
    return reg.pushManager.subscribe(options);
  });
  await api("/api/push", "POST", { subscribe: sub.toJSON() });
  return "on";
}

export async function stopAlerts(): Promise<AlertState> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (sub) {
    await api("/api/push", "POST", { unsubscribe: sub.endpoint });
    await sub.unsubscribe();
  }
  return alertState();
}

export async function testAlert() {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) throw new Error("Alerts are off on this device.");
  await api("/api/push", "POST", { test: sub.endpoint });
}

/** At each visit: the alerts belong to the login of now, for example after a log out. */
export async function keepAlerts() {
  if (!window.isSecureContext || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const sub = await (await registration())?.pushManager.getSubscription();
  if (sub) await api("/api/push", "POST", { subscribe: sub.toJSON() });
}
