"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTimer } from "./TimerProvider";
import { useJourney } from "./JourneyProvider";
import { drawWidget, type WidgetScene } from "@/lib/runway-widget";

/**
 * What this browser can put on top of other apps:
 *  - "window": a small window of our own (Chrome, Edge and Firefox on a computer);
 *  - "video": a floating video, which we draw ourselves (Safari, Chrome on Android);
 *  - "none".
 */
export type WidgetKind = "window" | "video" | "none";

type PipApi = { requestWindow: (o: { width: number; height: number; disallowReturnToOpener?: boolean }) => Promise<Window> };
const pipApi = () => (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture;

export function widgetKind(): WidgetKind {
  if (typeof window === "undefined") return "none";
  if (pipApi()) return "window";
  // Opened from the Home Screen of an iPhone or iPad, Safari refuses floating videos.
  if ((navigator as { standalone?: boolean }).standalone) return "none";
  return document.pictureInPictureEnabled && "requestPictureInPicture" in HTMLVideoElement.prototype && "captureStream" in HTMLCanvasElement.prototype ? "video" : "none";
}

type Widget = { on: boolean; kind: WidgetKind; open: boolean; error: string; show: () => Promise<void> };
const Ctx = createContext<Widget>({ on: false, kind: "none", open: false, error: "", show: async () => {} });
export const useWidget = () => useContext(Ctx);

const W = 248;
const H = 64;
/** The floating video of a phone, in points and in pixels. */
const VIDEO = { w: 200, h: 112.5, k: 3.2 };
/** Pictures per second. The land moves slowly. */
const FPS = 12;

/** Keeps the timer on top of the other apps, when it is switched on in Settings. */
export default function WidgetProvider({ on, children }: { on: boolean; children: React.ReactNode }) {
  const { timer, base } = useTimer();
  const { plan, stops } = useJourney();
  const [kind, setKind] = useState<WidgetKind>("none");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const pip = useRef<Window | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const opening = useRef(false);
  const active = timer.state === "running" || timer.state === "paused";
  const live = useRef({ timer, base, plan, stops });
  live.current = { timer, base, plan, stops };
  useEffect(() => setKind(widgetKind()), []);

  /** Counted here from the last answer of the server: the page behind may be asleep. */
  const scene = useCallback((): WidgetScene => {
    const { timer: t, base: b, plan: p, stops: st } = live.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sec = Math.max(0, b.ms + (t.state === "running" ? Date.now() - b.at : 0)) / 1000;
    return { sec: still ? Math.floor(sec) : sec, paused: t.state !== "running", from: p?.from ?? "", stops: st };
  }, []);

  /* ---- A small window (computers) ---- */
  const openWindow = useCallback(async () => {
    const win = await pipApi()!.requestWindow({ width: W, height: H, disallowReturnToOpener: false });
    pip.current = win;
    const doc = win.document;
    doc.title = "Study timer";
    doc.documentElement.lang = "en";
    const style = doc.createElement("style");
    style.textContent = `html,body{margin:0;height:100%;overflow:hidden;background:#0f1116}canvas{display:block;width:100vw;height:100vh}
button{position:absolute;padding:0;border:0;background:none;cursor:pointer}button svg{display:block;width:100%;height:100%}button:focus-visible{outline:2px solid #1d1d1b;outline-offset:2px}`;
    doc.head.append(style);
    const screen = doc.createElement("canvas");
    screen.setAttribute("role", "img");
    screen.setAttribute("aria-label", "Study timer");
    const hide = doc.createElement("button");
    hide.type = "button";
    hide.title = "Hide the timer";
    hide.setAttribute("aria-label", "Hide the timer");
    hide.innerHTML = '<svg viewBox="0 0 24 23"><rect x="1" y="1" width="22" height="21" rx="4" fill="#fff" stroke="#1d1d1b" stroke-width="1.8"/><path d="M6 13h12v2H6z" fill="#1d1d1b"/></svg>';
    hide.onclick = () => win.close();
    doc.body.append(screen, hide);
    // Drawn on a canvas of this page, because only this page has the letters of the clock.
    const paper = document.createElement("canvas");
    let last = 0;
    const loop = (now: number) => {
      if (win.closed) return;
      win.requestAnimationFrame(loop);
      if (now - last < 1000 / FPS - 4) return;
      last = now;
      const [vw, vh, dpr] = [win.innerWidth || W, win.innerHeight || H, win.devicePixelRatio || 1];
      const k = Math.min(vh / H, vw / W);
      // In a tall window, the picture stays in the middle.
      const tall = Math.max(H, Math.min(99, vh / k));
      const top = Math.max(0, (vh - tall * k) / 2);
      const [pw, ph] = [Math.round(vw * dpr), Math.round(vh * dpr)];
      if (paper.width !== pw || paper.height !== ph) {
        paper.width = screen.width = pw;
        paper.height = screen.height = ph;
      }
      Object.assign(hide.style, { width: `${24 * k}px`, height: `${23 * k}px`, right: `${8 * k}px`, top: `${top + 6 * k}px` });
      const g = paper.getContext("2d")!;
      g.setTransform(k * dpr, 0, 0, k * dpr, 0, top * dpr);
      drawWidget(g, scene(), vw / k, tall);
      const out = screen.getContext("2d")!;
      out.clearRect(0, 0, pw, ph);
      out.drawImage(paper, 0, 0);
    };
    win.requestAnimationFrame(loop);
    win.addEventListener("pagehide", () => {
      if (pip.current === win) pip.current = null;
      setOpen(false);
    });
  }, [scene]);

  /* ---- A floating video (phones, tablets, Safari) ---- */
  const drawing = on && kind === "video" && active;
  useEffect(() => {
    const el = video.current;
    if (!drawing || !el) return;
    const paper = document.createElement("canvas");
    paper.width = VIDEO.w * VIDEO.k;
    paper.height = VIDEO.h * VIDEO.k;
    const g = paper.getContext("2d")!;
    const draw = () => {
      g.setTransform(VIDEO.k, 0, 0, VIDEO.k, 0, 0);
      drawWidget(g, scene(), VIDEO.w, VIDEO.h);
    };
    draw();
    // Only the clock while nobody sees it, the whole film when it floats.
    let id = 0;
    const pace = (fps: number) => {
      clearInterval(id);
      id = window.setInterval(draw, 1000 / fps);
    };
    pace(1);
    const stream = paper.captureStream();
    el.srcObject = stream;
    const play = () => {
      el.play().catch(() => {});
    };
    play();
    const enter = () => {
      setOpen(true);
      pace(FPS);
    };
    const leave = () => {
      setOpen(false);
      pace(1);
    };
    // The pause button of the system would only stop the picture, not the session.
    const again = () => document.pictureInPictureElement === el && play();
    el.addEventListener("enterpictureinpicture", enter);
    el.addEventListener("leavepictureinpicture", leave);
    el.addEventListener("pause", again);
    return () => {
      clearInterval(id);
      el.removeEventListener("enterpictureinpicture", enter);
      el.removeEventListener("leavepictureinpicture", leave);
      el.removeEventListener("pause", again);
      if (document.pictureInPictureElement === el) document.exitPictureInPicture().catch(() => {});
      stream.getTracks().forEach((t) => t.stop());
      el.srcObject = null;
      setOpen(false);
    };
  }, [drawing, scene]);

  const show = useCallback(async () => {
    if (opening.current || pip.current) return;
    opening.current = true;
    setError("");
    try {
      if (kind === "window") {
        await openWindow();
        setOpen(true);
      } else if (kind === "video" && video.current) {
        video.current.play().catch(() => {});
        await video.current.requestPictureInPicture();
      }
    } catch {
      setError("The browser did not open the widget. Try the button again.");
    } finally {
      opening.current = false;
    }
  }, [kind, openWindow]);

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

  const value = useMemo(() => ({ on, kind, open, error, show }), [on, kind, open, error, show]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {on && kind === "video" && <video ref={video} className="widget-video" muted playsInline aria-hidden="true" tabIndex={-1} />}
    </Ctx.Provider>
  );
}

/** Next to the timer: brings the hidden widget back. */
export function ShowWidget() {
  const { on, kind, open, error, show } = useWidget();
  const { timer } = useTimer();
  if (!on || kind === "none" || open || (timer.state !== "running" && timer.state !== "paused")) return null;
  return (
    <button type="button" className="btn ghost widget-show" onClick={show} title={error || "Keep the timer on top of your other apps"}>
      <svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M17 6V1H1v12h6" />
        <path d="M10 8h7v5h-7z" fill="currentColor" />
      </svg>
      {error ? "Try again" : "Show widget"}
    </button>
  );
}
