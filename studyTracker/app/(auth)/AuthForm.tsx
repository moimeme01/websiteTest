"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BASE_PATH } from "@/config/base-path";
import { api } from "@/lib/client";
import { MIN_PASSWORD } from "@/config/accounts";
import PlaneThumb from "@/components/PlaneThumb";

type Props = {
  mode: "login" | "register";
  /** Register: the very first account (runs the site, takes over older data). */
  first?: boolean;
  oldSessions?: number;
  needCode?: boolean;
  closed?: boolean;
};

const FLEET = ["cub", "a380", "m-eagle"];

export default function AuthForm({ mode, first, oldSessions = 0, needCode, closed }: Props) {
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isNew = mode === "register";

  // Sign up: say if the username is free, shortly after the last key.
  const [check, setCheck] = useState<{ state: "free" | "taken" | "invalid"; message: string; idea?: string } | null>(null);
  useEffect(() => {
    setCheck(null);
    const u = username.trim();
    if (!isNew || closed || !u) return;
    let old = false;
    const id = setTimeout(async () => {
      // No answer: no message. The server checks again when the account is created.
      const r = await api<typeof check>(`/api/auth/username?u=${encodeURIComponent(u)}`).catch(() => null);
      if (!old) setCheck(r);
    }, 350);
    return () => {
      old = true;
      clearTimeout(id);
    };
  }, [username, isNew, closed]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/api/auth/${mode}`, "POST", isNew ? { username, name, password, code, remember } : { username, password, remember });
      // A running session is still in the database: go straight back to it.
      const timer = await api<{ state: string }>("/api/timer").catch(() => ({ state: "idle" }));
      window.location.assign(BASE_PATH + (timer.state === "running" || timer.state === "paused" ? "/focus" : "/"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect");
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth-sky" aria-hidden="true">
        <span className="cloud c1" />
        <span className="cloud c2" />
        <span className="cloud c3" />
        {FLEET.map((m, i) => (
          <div key={m} className={`auth-plane p${i + 1}`}>
            <PlaneThumb model={m} seed={`auth${i}`} alt="" />
          </div>
        ))}
      </div>
      <form className="auth-card" onSubmit={submit}>
        <div className="lbl auth-kicker">Airport · study tracker</div>
        <h1>{isNew ? (first ? "Open your airport" : "Create your account") : "Welcome back"}</h1>
        {first && (
          <p className="auth-note">
            This first account runs the site: it gets the Admin page.
            {oldSessions > 0 && ` The ${oldSessions} session${oldSessions === 1 ? "" : "s"} you already saved will move into it.`}
          </p>
        )}
        {isNew && closed ? (
          <p className="auth-note">New accounts are closed for now. Ask the person who runs this site.</p>
        ) : (
          <>
            {isNew && (
              <label className="field">
                Your name
                <input className="in" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={40} required />
              </label>
            )}
            <label className="field">
              Username
              {isNew && <span className="hint">Friends find you with it. Letters, numbers, dots and dashes.</span>}
              <input className="in" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={20} required autoFocus={!isNew} aria-describedby={isNew ? "name-check" : undefined} aria-invalid={check ? check.state !== "free" : undefined} />
            </label>
            {isNew && (
              <div id="name-check" className={`name-check ${check?.state ?? ""}`} role="status">
                {check?.message}
                {check?.idea && (
                  <button type="button" className="link" onClick={() => setUsername(check.idea!)}>
                    Use {check.idea}
                  </button>
                )}
              </div>
            )}
            <label className="field">
              Password
              {isNew && <span className="hint">At least {MIN_PASSWORD} characters.</span>}
              <span className="row">
                <input className="in" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={isNew ? "new-password" : "current-password"} minLength={isNew ? MIN_PASSWORD : undefined} required />
                <button type="button" className="btn ghost sm" onClick={() => setShow(!show)} aria-pressed={show}>
                  {show ? "Hide" : "Show"}
                </button>
              </span>
            </label>
            {isNew && needCode && (
              <label className="field">
                Invite code
                <input className="in" value={code} onChange={(e) => setCode(e.target.value)} required />
              </label>
            )}
            <label className="check">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              Keep me logged in on this device
            </label>
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            <button className="btn go" disabled={busy || (isNew && check?.state === "taken")}>
              {busy ? "One moment…" : isNew ? "Create account" : "Log in"}
            </button>
          </>
        )}
        {!first && (
          <p className="lbl">
            {isNew ? (
              <>
                Already have an account? <Link href="/login">Log in</Link>
              </>
            ) : (
              <>
                New here? <Link href="/register">Create an account</Link>. Forgot your password? The admin can give you a new one.
              </>
            )}
          </p>
        )}
      </form>
    </main>
  );
}
