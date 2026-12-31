"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Dialog from "./Dialog";
import { api } from "@/lib/client";
import { cssAt } from "@/lib/people-colors";
import { fmtDuration, fmtShortDate, MONTH_NAMES, parseDay } from "@/lib/time";
import type { DiaryPage } from "@/lib/diary";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SHOWN = 6;

/** The logbook of the island where my plane is: of the friends' zone (`place` 0), or of a private island with a name. It lies open over the island. */
export default function Logbook({ place, name, onRead, onClose }: { place: number; name: string; onRead: () => void; onClose: () => void }) {
  /** Undefined: not known yet. Null: no page was written yet. */
  const [page, setPage] = useState<DiaryPage | null | undefined>(undefined);
  const [error, setError] = useState("");
  const turn = useCallback((day?: string) => api<{ page: DiaryPage | null }>(`/api/diary?place=${place}${day ? `&day=${day}` : ""}`).then((r) => (setPage(r.page), setError("")), (e: Error) => setError(e.message)), [place]);
  useEffect(() => {
    turn();
  }, [turn]);
  const read = useRef(onRead);
  read.current = onRead;
  // Opening the newest page takes the dot away from the book.
  const newest = page && !page.newer ? page.day : null;
  useEffect(() => {
    if (newest) api("/api/diary", "POST", { place, day: newest }).then(() => read.current(), () => {});
  }, [place, newest]);
  return (
    <Dialog label={`Logbook of ${name}`} className="logbook-box" onClose={onClose}>
      <div className="logbook-top">
        <h2>Logbook of {name}</h2>
        <button type="button" className="x" onClick={onClose} aria-label="Close the logbook">
          ✕
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {page && <Book page={page} turn={turn} />}
      {page === null && (
        <div className="logbook blank">
          <div className="logbook-page">
            <h3>The first page is still empty</h3>
            <p className="logbook-lines">{place ? "Study here today, or talk on the radio of this island." : "Study today, or talk with a friend on the tower radio."} The first page is written at midnight.</p>
          </div>
          <div className="logbook-page" />
        </div>
      )}
      <p className="lbl">{place ? "This logbook is only for the people of this island. It counts what they studied here. " : ""}The recap is made on this server by counting words, without AI, and only from what you could hear yourself.</p>
    </Dialog>
  );
}

function Crown() {
  return (
    <svg className="crown" viewBox="0 0 13 10" shapeRendering="crispEdges" role="img" aria-label="Best student of the day">
      <path fill="#1d1d1b" d="M0 1h3v1h1v1h1V1h1V0h1v1h1v2h1V2h1V1h3v8h-1v1H1V9H0z" />
      <path fill="#ffc93c" d="M1 2h1v1h1v1h1v1h1V3h1V1h1v2h1v2h1V4h1V3h1V2h1v6H1z" />
      <path fill="#e09a1a" d="M1 7h11v2H1z" />
      <path fill="#d8433b" d="M6 5h1v1H6z" />
    </svg>
  );
}

function Book({ page, turn }: { page: DiaryPage; turn: (day: string) => void }) {
  const d = parseDay(page.day);
  const most = Math.max(1, ...page.pilots.map((p) => p.ms));
  /** With many friends: the first ones and you, until you ask for everybody. */
  const [all, setAll] = useState(false);
  const rows = page.pilots.map((p, i) => ({ ...p, place: i + 1 }));
  const shown = all || rows.length <= SHOWN ? rows : [...rows.slice(0, SHOWN - 1), rows.slice(SHOWN - 1).find((p) => p.me) ?? rows[SHOWN - 1]];
  /** Which way the last page was turned. */
  const before = useRef(page.day);
  const way = page.day < before.current ? "back" : page.day > before.current ? "on" : "";
  useEffect(() => {
    before.current = page.day;
  }, [page.day]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const to = e.key === "ArrowLeft" ? page.older : e.key === "ArrowRight" ? page.newer : null;
      if (!to || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.("input, textarea, select")) return;
      turn(to);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [page.older, page.newer, turn]);

  const won = page.winners.filter((w) => w !== null);
  return (
      <article className={`logbook ${way}`} key={page.day} aria-label={`${DAYS[d.getDay()]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`}>
        <div className="logbook-page">
          <small>
            {DAYS[d.getDay()]} · {d.getFullYear()}
          </small>
          <h2>
            {d.getDate()} {MONTH_NAMES[d.getMonth()]}
          </h2>
          <h3>Hours flown</h3>
          <ol className="logbook-hours">
            {shown.map((p) => (
              <li key={p.username} value={p.place}>
                {p.best && <Crown />}
                <b style={{ background: cssAt(p.color) }}>{p.name}</b>
                <span aria-hidden="true">
                  <i style={{ width: `${(p.ms / most) * 100}%`, background: cssAt(p.color) }} />
                </span>
                <em>{fmtDuration(p.ms, { zero: "0h" })}</em>
              </li>
            ))}
          </ol>
          {rows.length > SHOWN && (
            <button type="button" className="logbook-more" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all ${rows.length}`}
            </button>
          )}
          <h3>Winners</h3>
          {won.length ? (
            <dl className="logbook-winners">
              {won.map((w) => (
                <div key={w.title}>
                  <dt>{w.title}</dt>
                  <dd>
                    {w.who} · {w.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="logbook-lines">Nobody this time.</p>
          )}
        </div>
        <div className="logbook-page">
          <h3>On the radio</h3>
          <p className="logbook-lines">{page.radio ? page.radio.join(" ") : "The radio was quiet."}</p>
          {page.quote && (
            <p className="logbook-lines">
              “{page.quote.text}” {page.quote.after}
            </p>
          )}
          <div className="logbook-stamp" aria-hidden="true">
            Flight
            <br />
            logged
          </div>
          <nav className="logbook-turn" aria-label="Turn the page">
            {page.older ? <button type="button" onClick={() => turn(page.older!)}>‹ {fmtShortDate(parseDay(page.older))}</button> : <span />}
            {page.newer && <button type="button" onClick={() => turn(page.newer!)}>{fmtShortDate(parseDay(page.newer))} ›</button>}
          </nav>
        </div>
      </article>
  );
}
