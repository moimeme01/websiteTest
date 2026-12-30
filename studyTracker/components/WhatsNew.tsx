"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Compare } from "./VersionCompare";
import { VERSIONS, mediaOf } from "@/config/version-gallery";
import { WHATS_NEW } from "@/config/whats-new";
import { api } from "@/lib/client";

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
  const gallery = WHATS_NEW.find((e) => e.version === version)?.gallery;
  const entry = VERSIONS.find((v) => v.version === gallery);
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const box = useRef<HTMLDivElement>(null);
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
    if (path !== "/focus" && path !== "/zone") setOpen(true);
  }, [user, seen, version, fresh, entry, path, remember]);

  const close = useCallback(() => {
    setOpen(false);
    remember();
  }, [remember]);

  // Escape closes the panel, but first an enlarged example.
  useEffect(() => {
    if (!open) return;
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => e.key === "Escape" && !box.current?.querySelector(".zoomed") && close();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, close]);

  if (!open || !entry) return null;
  const f = entry.features[i];
  const ex = f.examples[n];
  const last = i === entry.features.length - 1;
  const show = (j: number) => {
    setI(j);
    setN(0);
    box.current?.scrollTo(0, 0);
  };

  return (
    <div className="overlay" role="presentation" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog news" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="news-title">
        <div className="news-top">
          <span className="chip dark">New in {entry.version}</span>
          <h2 id="news-title">{entry.title}</h2>
          <button type="button" className="btn ghost" onClick={close} aria-label="Close">
            ✕
          </button>
        </div>
        {entry.features.length > 1 && (
          <div className="news-tabs" role="group" aria-label="New things">
            {entry.features.map((x, j) => (
              <button key={x.title} type="button" aria-pressed={j === i} onClick={() => show(j)}>
                <b>{j + 1}</b> <span>{x.tab ?? x.title}</span>
              </button>
            ))}
          </div>
        )}
        <div className="news-body">
          <div className="news-text">
            <div aria-live="polite">
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
            {f.examples.length > 1 && (
              <div className="pills" role="group" aria-label="Example">
                {f.examples.map((e, j) => (
                  <button key={e.name} type="button" className={`pill${j === n ? " on" : ""}`} aria-pressed={j === n} onClick={() => setN(j)}>
                    {e.label ?? e.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Compare toggle title={f.title} before={f.missing ? null : mediaOf(entry.version, ex.before ?? ex.name, "before")} now={mediaOf(entry.version, ex.name, "now")} missing={f.missing} from={entry.previous} to={entry.version}>
            {f.href && f.href.to !== path && (
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  close();
                  router.push(f.href!.to);
                }}
              >
                {f.href.label}
              </button>
            )}
            <div className="news-nav">
              {i > 0 && (
                <button type="button" className="btn ghost" onClick={() => show(i - 1)}>
                  Back
                </button>
              )}
              <button type="button" className="btn" onClick={() => (last ? close() : show(i + 1))}>
                {last ? "Let's go" : "Next"}
              </button>
            </div>
          </Compare>
        </div>
      </div>
    </div>
  );
}
