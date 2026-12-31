"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTimer } from "./TimerProvider";
import { useJourney } from "./JourneyProvider";
import { canFloat, useFloatingVideo } from "./floating-video";
import { BASE_PATH } from "@/config/base-path";
import { isApplePad } from "@/lib/alerts";
import { api } from "@/lib/client";
import type { WidgetScene } from "@/lib/runway-widget";
import { openLayers, type Layers } from "@/lib/widget-layers";

/**
 * What this browser can put on top of other apps:
 *  - "window": a small window of our own (Chrome, Edge and Firefox on a computer);
 *  - "video": a floating video, which we draw ourselves (Safari, Chrome on Android);
 *  - "safari": opened from the Home Screen of an iPhone or iPad, where Apple refuses floating videos: Safari does it;
 *  - "none".
 */
export type WidgetKind = "window" | "video" | "safari" | "none";

type PipApi = { requestWindow: (o: { width: number; height: number; disallowReturnToOpener?: boolean }) => Promise<Window> };
const pipApi = () => (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture;

export function widgetKind(): WidgetKind {
  if (typeof window === "undefined") return "none";
  if (pipApi()) return "window";
  // Opened from the Home Screen of an iPhone or iPad, Safari refuses floating videos.
  if ((navigator as { standalone?: boolean }).standalone) return isApplePad() ? "safari" : "none";
  return canFloat() ? "video" : "none";
}

type Widget = { on: boolean; kind: WidgetKind; open: boolean; error: string; show: () => Promise<void> };
const Ctx = createContext<Widget>({ on: false, kind: "none", open: false, error: "", show: async () => {} });
export const useWidget = () => useContext(Ctx);

const W = 248;
const H = 64;
/** Keeps the timer on top of the other apps, when it is switched on in Settings. */
export default function WidgetProvider({ on, children }: { on: boolean; children: React.ReactNode }) {
  const { timer, base } = useTimer();
  const { plan, stops } = useJourney();
  const [kind, setKind] = useState<WidgetKind>("none");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const pip = useRef<Window | null>(null);
  const layers = useRef<Layers | null>(null);
  const opening = useRef(false);
  const active = timer.state === "running" || timer.state === "paused";
  const live = useRef({ timer, base, plan, stops });
  live.current = { timer, base, plan, stops };
  useEffect(() => setKind(widgetKind()), []);

  /** Counted here from the last answer of the server: the page behind may be asleep. */
  const scene = useCallback((): WidgetScene => {
    const { timer: t, base: b, plan: p, stops: st } = live.current;
    const sec = Math.max(0, b.ms + (t.state === "running" ? Date.now() - b.at : 0)) / 1000;
    return { sec, paused: t.state !== "running", from: p?.from ?? "", stops: st };
  }, []);

  /* ---- A small window (computers) ---- */
  const openWindow = useCallback(async () => {
    const win = await pipApi()!.requestWindow({ width: W, height: H, disallowReturnToOpener: false });
    pip.current = win;
    layers.current = openLayers(win, W, H, scene);
    win.addEventListener("pagehide", () => {
      if (pip.current !== win) return;
      layers.current?.stop();
      layers.current = null;
      pip.current = null;
      setOpen(false);
    });
  }, [scene]);
  // Started, paused, corrected by the server, or another journey.
  useEffect(() => layers.current?.sync(), [timer, base, plan, stops]);

  /* ---- A floating video (phones, tablets, Safari) ---- */
  const { video, open: floats, float } = useFloatingVideo(on && kind === "video" && active, scene);

  const show = useCallback(async () => {
    if (opening.current || pip.current) return;
    opening.current = true;
    setError("");
    try {
      if (kind === "window") {
        await openWindow();
        setOpen(true);
      } else if (kind === "video") await float();
    } catch {
      setError("The browser did not open the widget. Try the button again.");
    } finally {
      opening.current = false;
    }
  }, [kind, openWindow, float]);

  // Opens with the session. Only inside a click, because a browser refuses it otherwise.
  useEffect(() => {
    if (!on || kind !== "window") return;
    const run = () => {
      if (navigator.userActivation?.isActive !== false) show();
    };
    window.addEventListener("airport:run", run);
    return () => window.removeEventListener("airport:run", run);
  }, [on, kind, show]);
  // The session is over, or the widget was switched off.
  const idle = timer.state === "idle" || timer.state === "stopped";
  const was = useRef(false);
  useEffect(() => {
    if (!idle) was.current = true;
    else if (was.current) {
      was.current = false;
      pip.current?.close();
    }
  }, [idle]);
  useEffect(() => {
    if (!on) pip.current?.close();
  }, [on]);
  useEffect(() => () => pip.current?.close(), []);

  const value = useMemo(() => ({ on, kind, open: open || floats, error, show }), [on, kind, open, floats, error, show]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {on && kind === "video" && <video ref={video} className="widget-video" muted playsInline aria-hidden="true" tabIndex={-1} />}
    </Ctx.Provider>
  );
}

const ICON = (
  <svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M17 6V1H1v12h6" />
    <path d="M10 8h7v5h-7z" fill="currentColor" />
  </svg>
);

/** In the app of the Home Screen: a link that iPadOS opens in Safari itself. Ready before the tap, because a link is never refused. */
function SafariLink() {
  const [href, setHref] = useState("");
  useEffect(() => {
    api<{ key: string }>("/api/widget").then(({ key }) => setHref(`x-safari-${window.location.origin}${BASE_PATH}/widget#k=${key}`), () => {});
  }, []);
  if (!href) return null;
  return (
    <a className="btn ghost widget-show" href={href} title="Opens Safari, which keeps the timer on top of your other apps">
      {ICON}
      Show widget
    </a>
  );
}

/** Next to the timer: brings the hidden widget back. */
export function ShowWidget() {
  const { on, kind, open, error, show } = useWidget();
  const { timer } = useTimer();
  if (!on || kind === "none" || open || (timer.state !== "running" && timer.state !== "paused")) return null;
  if (kind === "safari") return <SafariLink />;
  return (
    <button type="button" className="btn ghost widget-show" onClick={show} title={error || "Keep the timer on top of your other apps"}>
      {ICON}
      {error ? "Try again" : "Show widget"}
    </button>
  );
}
