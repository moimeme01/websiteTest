"use client";
import { useEffect, useRef, useState } from "react";
import { BASE_PATH } from "@/config/base-path";
import type { Media } from "@/config/version-gallery";

/** Seconds between the end of the longest film of a pair and the next round. */
const PAUSE_S = 1.5;

type CompareProps = { title: string; before: Media | null; now: Media | null; missing?: string; from?: string; to: string; /** On a phone: one picture at a time, with a Before / Now switch. */ toggle?: boolean; children?: React.ReactNode };

/** Two recordings side by side. Films start together, and start again together. */
export function Compare({ title, before, now, missing, from, to, toggle, children }: CompareProps) {
  const box = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [zoom, setZoom] = useState<{ media: Media; label: string } | null>(null);
  const [shown, setShown] = useState<"before" | "now">("now");
  const films = !!before?.video || !!now?.video;
  // Another example in the same place: its films need the same care.
  const files = `${before?.src} ${now?.src}`;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
  }, []);

  // They play only while they are on the screen, not paused and not enlarged.
  const still = paused || !!zoom;
  useEffect(() => {
    const el = box.current;
    if (!el || !films) return;
    const list = [...el.querySelectorAll("video")];
    let seen = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      if (seen && !still) list.forEach((x) => !x.ended && x.play().catch(() => {}));
      else list.forEach((x) => x.pause());
    };
    const again = () => {
      if (!list.every((x) => x.ended)) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        list.forEach((x) => (x.currentTime = 0));
        if (seen && !still) list.forEach((x) => x.play().catch(() => {}));
      }, PAUSE_S * 1000);
    };
    const eye = new IntersectionObserver(
      ([e]) => {
        seen = e.isIntersecting;
        go();
        again();
      },
      { threshold: 0.35 },
    );
    eye.observe(el);
    list.forEach((x) => x.addEventListener("ended", again));
    return () => {
      eye.disconnect();
      clearTimeout(timer);
      list.forEach((x) => x.removeEventListener("ended", again));
    };
  }, [films, files, still]);

  const restart = () => {
    box.current?.querySelectorAll("video").forEach((x) => {
      x.currentTime = 0;
      x.play().catch(() => {});
    });
    setPaused(false);
  };

  const side = (label: string, version: string, media: Media | null, chip: string) => (
    <figure className={label.toLowerCase()}>
      <figcaption>
        <span className={chip}>{label}</span> Version {version}
      </figcaption>
      {media ? (
        <button type="button" className="shot" onClick={() => setZoom({ media, label: `${title}, ${label.toLowerCase()}` })} aria-label={`Enlarge: ${title}, ${label.toLowerCase()}`}>
          <Picture key={media.src} media={media} still={paused} alt={`${title}, ${label.toLowerCase()} (version ${version})`} />
        </button>
      ) : (
        <div className="shot none">{missing ?? "No recording."}</div>
      )}
    </figure>
  );

  return (
    <>
      {toggle && from && (
        <div className="compare-switch" role="group" aria-label="Version">
          {(["before", "now"] as const).map((x) => (
            <button key={x} type="button" aria-pressed={shown === x} onClick={() => setShown(x)}>
              {x === "before" ? "Before" : "Now"}
            </button>
          ))}
        </div>
      )}
      <div className={`compare${toggle ? ` one ${from ? shown : "now"}` : ""}`} ref={box}>
        {from && side("Before", from, before, "chip")}
        {side("Now", to, now, "chip dark")}
      </div>
      <div className="row wrap compare-foot">
        {films && (
          <>
            <button type="button" className="btn ghost" onClick={() => setPaused(!paused)}>
              {paused ? "Play" : "Pause"}
            </button>
            <button type="button" className="btn ghost" onClick={restart}>
              From the start
            </button>
          </>
        )}
        {children}
      </div>
      {zoom && (
        <Overlay label={zoom.label} className="zoomed" onClose={() => setZoom(null)}>
          <Picture media={zoom.media} alt={zoom.label} controls />
        </Overlay>
      )}
    </>
  );
}

function Picture({ media, alt, still = false, controls = false }: { media: Media; alt: string; still?: boolean; controls?: boolean }) {
  const src = BASE_PATH + media.src;
  const size = { width: media.width, height: media.height };
  // Next's image service is not needed: the files are already small.
  // eslint-disable-next-line @next/next/no-img-element
  if (!media.video) return <img src={src} alt={alt} loading="lazy" {...size} />;
  return <video src={src} poster={still && media.poster ? BASE_PATH + media.poster : undefined} aria-label={alt} muted playsInline preload="metadata" controls={controls} autoPlay={controls} loop={controls} {...size} />;
}

/** A dialog that closes with Escape, the button, or a click next to it. */
export function Overlay({ label, className, onClose, children }: { label: string; className: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`dialog ${className}`} role="dialog" aria-modal="true" aria-label={label}>
        <div className="between">
          <b>{label}</b>
          <button type="button" className="btn ghost sm" onClick={onClose} autoFocus>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
