"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { renderIsland, type HitSpot, type IsoModel, type LabelSpot } from "@/lib/iso";

type Props = {
  model: IsoModel;
  selected?: string | null;
  onSelect?: (key: string) => void;
  /** true = all labels, "terminals" = only T1/T2/T3, false = none. */
  labels?: boolean | "terminals";
  alt: string;
  maxWidth?: number;
};

const MIN_Z = 1;
const MAX_Z = 5;

/**
 * The airport island. It is drawn to fit what you have built so far, so it
 * fills the frame now and shrinks as the airport grows. Zoom with the
 * buttons, Ctrl/⌘ + scroll or a pinch, and drag to move around.
 */
export default function Island({ model, selected, onSelect, labels = true, alt, maxWidth }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const [hits, setHits] = useState<HitSpot[]>([]);
  const [labs, setLabs] = useState<LabelSpot[]>([]);
  const [aspect, setAspect] = useState(0.6);
  const [canvasW, setCanvasW] = useState(1);
  const [frameW, setFrameW] = useState(1);
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const json = JSON.stringify(model);

  useEffect(() => {
    if (!ref.current) return;
    const r = renderIsland(ref.current, JSON.parse(json));
    setHits(r.hits);
    setLabs(r.labels);
    setAspect(r.height / r.width);
    setCanvasW(r.width);
    setView({ z: 1, x: 0, y: 0 });
  }, [json]);

  // Keep the picture inside the frame.
  const clamp = useCallback((v: { z: number; x: number; y: number }) => {
    const el = viewRef.current;
    const z = Math.min(MAX_Z, Math.max(MIN_Z, v.z));
    if (!el) return { ...v, z };
    const w = el.clientWidth;
    const h = el.clientHeight;
    return { z, x: Math.min(0, Math.max(w - w * z, v.x)), y: Math.min(0, Math.max(h - h * z, v.y)) };
  }, []);

  const zoomAt = useCallback(
    (factor: number, cx?: number, cy?: number) => {
      const el = viewRef.current;
      if (!el) return;
      const px = cx ?? el.clientWidth / 2;
      const py = cy ?? el.clientHeight / 2;
      setView((v) => {
        const z = Math.min(MAX_Z, Math.max(MIN_Z, v.z * factor));
        const f = z / v.z;
        return clamp({ z, x: px - (px - v.x) * f, y: py - (py - v.y) * f });
      });
    },
    [clamp],
  );

  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFrameW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ctrl/⌘ + wheel (and trackpad pinch) zooms; plain scrolling still scrolls the page.
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (view.z <= 1) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) > 4) {
      d.moved = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (d.moved) setView((v) => clamp({ z: v.z, x: d.vx + dx, y: d.vy + dy }));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) {
      // Swallow the click that ends a drag.
      const stop = (ev: Event) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener("click", stop, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
    }
  };

  const zoomed = view.z > 1.001;
  return (
    <div className="island-wrap" style={{ maxWidth }}>
      <div
        ref={viewRef}
        className={`island-view${zoomed ? " zoomed" : ""}`}
        style={{ aspectRatio: `${1 / aspect}` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className="island" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, ["--z" as string]: view.z }}>
          <canvas ref={ref} role="img" aria-label={alt} className={(frameW * view.z) / canvasW >= 0.98 ? "crisp" : undefined} />
          {labels &&
            labs
              // On a small screen the satellites get their names once zoomed in.
              .filter((l) => l.kind === "terminal" || (labels === true && frameW * view.z > 480))
              .map((l) => (
                <span key={l.text + l.x} className={`mlab${l.kind === "terminal" ? " term" : ""}${l.built ? " built" : ""}`} style={{ left: `${l.x}%`, top: `${l.y}%` }}>
                  {l.text}
                </span>
              ))}
          {onSelect &&
            hits.map((h) => (
              <button
                key={h.key}
                type="button"
                className="hit"
                aria-label={`Open the plane of the week of ${h.key}`}
                aria-pressed={selected === h.key}
                onClick={() => onSelect(h.key)}
                style={{ left: `${h.x}%`, top: `${h.y}%`, width: `${h.r * 2}%`, aspectRatio: "1" }}
              />
            ))}
        </div>
        <div className="zoom-ctl" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => zoomAt(1.4)} disabled={view.z >= MAX_Z} aria-label="Zoom in" title="Zoom in">
            +
          </button>
          <button type="button" onClick={() => zoomAt(1 / 1.4)} disabled={!zoomed} aria-label="Zoom out" title="Zoom out">
            −
          </button>
          <button type="button" onClick={() => setView({ z: 1, x: 0, y: 0 })} disabled={!zoomed} aria-label="Fit the whole airport" title="Fit the whole airport">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" />
            </svg>
          </button>
        </div>
        {zoomed && <div className="zoom-hint">Drag to move</div>}
      </div>
    </div>
  );
}
