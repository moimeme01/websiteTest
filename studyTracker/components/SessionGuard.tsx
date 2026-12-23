"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTimer } from "./TimerProvider";
import { BASE_PATH } from "@/config/base-path";
import { api } from "@/lib/client";
import { fmtDuration, fmtTime } from "@/lib/time";

/**
 * Protects the running session:
 *  - no connection: a small note, the timer goes on;
 *  - login expired: log in again right here, without leaving the page;
 *  - back after a long time away: ask if that time counts.
 */
export default function SessionGuard({ username, name }: { username: string; name: string }) {
  const { timer, elapsed, online, waiting, act, reload, flying } = useTimer();
  const router = useRouter();
  const [login, setLogin] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const live = timer.state === "running" || timer.state === "paused";

  useEffect(() => {
    const ask = () => setLogin(true);
    window.addEventListener("airport:login", ask);
    return () => window.removeEventListener("airport:login", ask);
  }, []);

  if (login)
    return (
      <div className="overlay top">
        <form
          className="dialog small"
          role="dialog"
          aria-modal="true"
          aria-labelledby="relogin"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await api("/api/auth/login", "POST", { username, password, remember: true });
              setPassword("");
              setLogin(false);
              await reload();
              router.refresh();
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2 id="relogin">Please log in again, {name}</h2>
          <p style={{ margin: 0 }}>{live ? `Your session is safe: it is ${timer.state === "paused" ? "paused" : "still running"} (${fmtDuration(elapsed, { zero: "just started" })}).` : "You were logged out. Nothing is lost."}</p>
          <input type="hidden" autoComplete="username" value={username} readOnly />
          <label className="field">
            Password
            <input className="in" type="password" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <div className="error">{error}</div>}
          <div className="between" style={{ alignItems: "center" }}>
            <a href={`${BASE_PATH}/login`} className="lbl">
              Use another account
            </a>
            <button className="btn" disabled={busy}>
              Log in
            </button>
          </div>
        </form>
      </div>
    );

  if (timer.away_ms && live && !flying) {
    const left = new Date(Date.now() - timer.away_ms);
    return (
      <div className="overlay top">
        <div className="dialog small" role="dialog" aria-modal="true" aria-labelledby="away">
          <h2 id="away">Your session is still running</h2>
          <p style={{ margin: 0, lineHeight: 1.5 }}>
            It is at <b>{fmtDuration(elapsed)}</b>. This app was closed or offline since {fmtTime(left)} ({fmtDuration(timer.away_ms)}). Were you still studying?
          </p>
          <div className="row wrap" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="btn ghost" onClick={() => act("stop", timer.away_ms)}>
              No, stop it at {fmtTime(left)}
            </button>
            <button type="button" className="btn" onClick={async () => { await api("/api/timer", "POST", { action: "ping" }).catch(() => {}); await reload(); }}>
              Yes, keep all of it
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!online || waiting > 0)
    return (
      <div className="net-note" role="status">
        <span className="dot" /> No connection. {live ? "Your session keeps running." : "Trying again…"}
      </div>
    );
  return null;
}
