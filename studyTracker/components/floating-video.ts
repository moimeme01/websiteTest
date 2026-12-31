"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { videoPainter, type WidgetScene } from "@/lib/runway-widget";

/** The floating video of a phone, in points and in pixels. */
const VIDEO = { w: 200, h: 112.5, k: 3.2 };
/** Pictures per second of the floating video. The small window has as many as the screen. */
const FPS = 30;

/** Like setInterval, from a worker: a browser slows down the timers of a page that is behind another one. */
function ticker(run: () => void) {
  let id = 0;
  let worker: Worker | null = null;
  try {
    const url = URL.createObjectURL(new Blob(["let i;onmessage=(e)=>{clearInterval(i);i=setInterval(()=>postMessage(0),e.data)}"], { type: "text/javascript" }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = run;
  } catch {
    worker = null;
  }
  return {
    pace: (fps: number) => {
      if (worker) return worker.postMessage(1000 / fps);
      clearInterval(id);
      id = window.setInterval(run, 1000 / fps);
    },
    stop: () => {
      clearInterval(id);
      worker?.terminate();
    },
  };
}

/** Can this browser float a video that we draw ourselves? */
export const canFloat = () => document.pictureInPictureEnabled && "requestPictureInPicture" in HTMLVideoElement.prototype && "captureStream" in HTMLCanvasElement.prototype;

/** The timer as a video, drawn from `scene` while `drawing`. `float` puts it on top of the other apps: call it inside a click. */
export function useFloatingVideo(drawing: boolean, scene: () => WidgetScene) {
  const video = useRef<HTMLVideoElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = video.current;
    if (!drawing || !el) return;
    const paper = document.createElement("canvas");
    paper.width = VIDEO.w * VIDEO.k;
    paper.height = VIDEO.h * VIDEO.k;
    const paint = videoPainter(paper.getContext("2d", { alpha: false })!, VIDEO.w, VIDEO.h, VIDEO.k);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const draw = () => {
      const now = scene();
      paint(still.matches ? { ...now, sec: Math.floor(now.sec) } : now);
    };
    draw();
    // Only the clock while nobody sees it, the whole film when it floats.
    const { pace, stop } = ticker(draw);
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
      stop();
      el.removeEventListener("enterpictureinpicture", enter);
      el.removeEventListener("leavepictureinpicture", leave);
      el.removeEventListener("pause", again);
      if (document.pictureInPictureElement === el) document.exitPictureInPicture().catch(() => {});
      stream.getTracks().forEach((t) => t.stop());
      el.srcObject = null;
      setOpen(false);
    };
  }, [drawing, scene]);
  const float = useCallback(async () => {
    if (!video.current) return;
    video.current.play().catch(() => {});
    await video.current.requestPictureInPicture();
  }, []);
  return { video, open, float };
}
