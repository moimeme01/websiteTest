"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import PlaneThumb from "./PlaneThumb";
import { WHATS_NEW, type NewsSlide } from "@/config/whats-new";
import { api } from "@/lib/client";
import type { WarTag } from "@/lib/war";

const DEMO_WAR: WarTag = { period: "Blocus", country: "Belgium", branch: "Army", week: 1, colors: ["#1d1d1b", "#f4c430", "#c8372d"] };

function Art({ art }: { art: NonNullable<NewsSlide["art"]> }) {
  if (art.kind === "planes")
    return (
      <div className="news-planes">
        {art.models.map((m, i) => (
          <PlaneThumb key={m} model={m} seed={`news${i}`} alt="" war={art.war ? { ...DEMO_WAR, branch: ["Army", "Navy", "Air Force"][i % 3] } : null} />
        ))}
      </div>
    );
  return <div className={`news-icon news-${art.icon}`} aria-hidden="true" />;
}

const K_SEEN = "airport.whatsnew.seen.";
/** Version closed since the page was loaded (works even without localStorage). */
let closedNow = "";

/** Did this browser already close the tour of this version? */
function closedHere(user: string, version: string) {
  if (closedNow === user + version) return true;
  try {
    return localStorage.getItem(K_SEEN + user) === version;
  } catch {
    return false; // private mode
  }
}

/**
 * "What's new": the new things of this version, shown once after an update.
 * Closing it is remembered in the settings (seenVersion) and in the browser.
 * The `seen` prop alone is not enough: the layout is not rendered again when
 * you change page, so it keeps its old value until the next full reload.
 */
export default function WhatsNew({ user, version, seen, fresh }: { user: string; version: string; seen: string; fresh: boolean }) {
  const entry = WHATS_NEW.find((e) => e.version === version);
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const router = useRouter();
  const path = usePathname();

  const remember = useCallback(() => {
    closedNow = user + version;
    try {
      localStorage.setItem(K_SEEN + user, version);
    } catch {
      /* private mode: the settings still remember it */
    }
    api("/api/settings", "PUT", { seenVersion: version }).catch(() => {});
  }, [user, version]);

  useEffect(() => {
    if (seen === version || closedHere(user, version)) return;
    // A brand-new airport doesn't need a changelog: remember the version silently.
    if (fresh || !entry) {
      remember();
      return;
    }
    if (path !== "/focus") setOpen(true);
  }, [user, seen, version, fresh, entry, path, remember]);

  if (!open || !entry) return null;
  const slide = entry.slides[i];
  const close = () => {
    setOpen(false);
    remember();
  };
  const last = i === entry.slides.length - 1;

  return (
    <div className="overlay" role="presentation" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog news" role="dialog" aria-modal="true" aria-labelledby="news-title">
        <div className="between">
          <span className="chip dark">What&apos;s new · v{version}</span>
          <button type="button" className="btn ghost" onClick={close} aria-label="Close">
            ✕
          </button>
        </div>
        <h2 id="news-title" style={{ fontSize: 15 }}>{entry.title}</h2>
        <div className="news-slide">
          {slide.art && <Art art={slide.art} />}
          <h3>{slide.title}</h3>
          <p>{slide.text}</p>
          {slide.link && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                close();
                if (slide.link?.href) router.push(slide.link.href);
                if (slide.link?.event) {
                  const ev = slide.link.event;
                  if (path !== "/") router.push("/");
                  setTimeout(() => window.dispatchEvent(new Event(ev)), path !== "/" ? 900 : 50);
                }
              }}
            >
              {slide.link.label}
            </button>
          )}
        </div>
        <div className="between">
          <div className="news-dots" aria-label={`Slide ${i + 1} of ${entry.slides.length}`}>
            {entry.slides.map((_, j) => (
              <button key={j} type="button" className={j === i ? "on" : ""} aria-label={`Slide ${j + 1}`} onClick={() => setI(j)} />
            ))}
          </div>
          <div className="row" style={{ gap: 8 }}>
            {i > 0 && (
              <button type="button" className="btn ghost" onClick={() => setI(i - 1)}>
                Back
              </button>
            )}
            <button type="button" className="btn" onClick={() => (last ? close() : setI(i + 1))}>
              {last ? "Let's go" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
