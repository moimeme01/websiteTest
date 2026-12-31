"use client";
import Link from "next/link";
import { useState } from "react";
import { BASE_PATH } from "@/config/base-path";
import { MIN_PASSWORD, RESET_CODE_MS } from "@/config/accounts";
import { api } from "@/lib/client";
import AuthSky from "../AuthSky";

const HOURS = RESET_CODE_MS / 3_600_000;

/** Forgotten password: ask the admin for a code, then choose a new password with it. */
export default function ForgotForm({ hasCode }: { hasCode: boolean }) {
  const [step, setStep] = useState<"ask" | "sent" | "code">(hasCode ? "code" : "ask");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const go = (s: typeof step) => {
    setError("");
    setStep(s);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (step === "ask") {
        await api("/api/auth/forgot", "POST", { username, email, note });
        setStep("sent");
      } else {
        await api("/api/auth/forgot", "POST", { username, code, password });
        window.location.assign(`${BASE_PATH}/`);
        return;
      }
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  const user = (
    <label className="field">
      Username
      <input className="in" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={21} required />
    </label>
  );
  return (
    <main className="auth">
      <AuthSky />
      <form className="auth-card" onSubmit={submit}>
        <div className="lbl auth-kicker">Airport · study tracker</div>
        {step === "sent" ? (
          <>
            <h1>Request sent</h1>
            <p role="status">
              If this account exists, the person who runs this site now checks your request. They may ask you first if it is really you.
            </p>
            <p>
              After a yes, the code arrives at <b>{email}</b>. It works once, for {HOURS} hours. Your old password works until you use it.
            </p>
            <button type="button" className="btn go" onClick={() => go("code")}>
              I have a code
            </button>
          </>
        ) : (
          <>
            <h1>{step === "ask" ? "Forgot your password?" : "Choose a new password"}</h1>
            {step === "ask" && <p>The person who runs this site checks every request, so the answer can take some time.</p>}
            {user}
            {step === "ask" ? (
              <>
                <label className="field">
                  Your email, for the code
                  <input className="in" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={200} required />
                </label>
                <label className="field">
                  A word to the admin (optional)
                  <input className="in" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
                </label>
              </>
            ) : (
              <>
                <label className="field">
                  Temporary code
                  <input className="in reset-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} maxLength={20} required />
                </label>
                <label className="field">
                  New password
                  <span className="hint">At least {MIN_PASSWORD} characters.</span>
                  <span className="row">
                    <input className="in" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={MIN_PASSWORD} required />
                    <button type="button" className="btn ghost sm" onClick={() => setShow(!show)} aria-pressed={show}>
                      {show ? "Hide" : "Show"}
                    </button>
                  </span>
                </label>
              </>
            )}
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            <button className="btn go" disabled={busy}>
              {busy ? "One moment…" : step === "ask" ? "Send my request" : "Save and log in"}
            </button>
          </>
        )}
        <p className="lbl">
          <Link href="/login">Back to log in</Link>
          {step !== "sent" && (
            <>
              {" · "}
              <button type="button" className="link" onClick={() => go(step === "ask" ? "code" : "ask")}>
                {step === "ask" ? "I have a code" : "Ask for a code"}
              </button>
            </>
          )}
        </p>
      </form>
    </main>
  );
}
