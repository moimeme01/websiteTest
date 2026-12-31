"use client";
import { useEffect, useRef, useState } from "react";
import { allowAlerts, alertState, isApplePad, stopAlerts, testAlert, type AlertState } from "@/lib/alerts";

/** The share button of Safari. */
function ShareIcon() {
  return (
    <svg width="17" height="20" viewBox="0 0 17 20" aria-hidden="true" fill="none" stroke="#0a6cdf" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: "-4px" }}>
      <path d="M8.5 12.5V1.5M5 4.5l3.5-3.5L12 4.5M5.5 8H2v10.5h13V8h-3.5" />
    </svg>
  );
}

const SAYS: Record<AlertState, string> = {
  on: "Alerts are on for this device.",
  ask: "Alerts are off for this device.",
  blocked: "Alerts are blocked for this site.",
  install: "This is an iPad or iPhone: open the site from the Home Screen first, as shown below.",
  https: "Alerts need a secure address, one that starts with https.",
  none: "This browser can't show alerts. Try a recent Safari, Chrome, Edge or Firefox.",
};

/** Alerts on this device, and how to get them on an iPad. */
export default function Alerts() {
  const [state, setState] = useState<AlertState | null>(null);
  const [pad, setPad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    setPad(isApplePad());
    alertState().then(setState, () => setState("none"));
    if (window.location.hash === "#alerts") box.current?.scrollIntoView();
  }, []);
  const run = async (fn: () => Promise<AlertState | void>, done = "") => {
    setBusy(true);
    setMsg("");
    setError("");
    try {
      const s = await fn();
      if (s) setState(s);
      setMsg(done);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <section ref={box} id="alerts" className="card col" style={{ gap: 12 }}>
      <h2 style={{ margin: 0 }}>Alerts</h2>
      <p className="lbl" style={{ margin: 0 }}>
        A break in the lounge ends with a sound on the page. With alerts allowed, your device also tells you when the app is closed or the screen is locked. It does the same when a friend invites you to the friends' island. Allow them on each device you use.
      </p>
      {state && (
        <div className="row wrap">
          <b className={`alert-state ${state}`}>{SAYS[state]}</b>
          {state === "ask" && (
            <button type="button" className="btn go" disabled={busy} onClick={() => run(allowAlerts)}>
              Allow alerts
            </button>
          )}
          {state === "on" && (
            <>
              <button type="button" className="btn ghost sm" disabled={busy} onClick={() => run(testAlert, "Sent. It arrives in a few seconds.")}>
                Send a test alert
              </button>
              <button type="button" className="btn ghost sm" disabled={busy} onClick={() => run(stopAlerts)}>
                Turn off
              </button>
            </>
          )}
        </div>
      )}
      {state === "blocked" && (
        <span className="lbl">
          {pad ? "On your iPad, open Settings, then Notifications, choose Airport and switch on Allow Notifications." : "Click the icon next to the address, allow notifications for this site, then load the page again."}
        </span>
      )}
      <span role="status" style={{ fontSize: 13 }}>
        {msg && <span style={{ color: "var(--ok)" }}>{msg}</span>}
        {error && <span className="error">{error}</span>}
      </span>
      <div className="pad-help">
        <h3>On an iPad or iPhone</h3>
        <p className="lbl">Apple only allows alerts for a site that you open from the Home Screen. You do this once, with iPadOS or iOS 16.4 or newer.</p>
        <ol>
          <li>
            Open this site in <b>Safari</b>, tap Share <ShareIcon /> and choose <b>Add to Home Screen</b>.
          </li>
          <li>
            Open <b>Airport</b> from the new icon on your Home Screen, and log in.
          </li>
          <li>
            Come back here (Settings, Session) and tap <b>Allow alerts</b>. Your iPad asks once more: tap <b>Allow</b>.
          </li>
          <li>
            Tap <b>Send a test alert</b> to check it. The alerts also show on the lock screen.
          </li>
        </ol>
        <p className="lbl">Nothing arrives? Look at Settings, Notifications, Airport on your iPad, and switch off Focus or Do Not Disturb.</p>
      </div>
      <div className="pad-help">
        <h3>On a Mac, with the logo of Airport</h3>
        <p className="lbl">In Safari, Apple shows the Safari logo on every alert. An app in your Dock shows its own. This needs macOS Sonoma or newer.</p>
        <ol>
          <li>
            Open this site in <b>Safari</b>. In the menu at the top, choose <b>File</b>, then <b>Add to Dock</b>.
          </li>
          <li>
            Open <b>Airport</b> from your Dock, and log in if it asks.
          </li>
          <li>
            Come back here in that app (Settings, Session) and click <b>Allow alerts</b>.
          </li>
          <li>
            Were alerts already on in Safari? Click <b>Turn off</b> there, or each alert comes twice.
          </li>
        </ol>
      </div>
    </section>
  );
}
