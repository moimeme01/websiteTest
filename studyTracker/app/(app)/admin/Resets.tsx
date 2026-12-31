"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { RESET_CODE_MS } from "@/config/accounts";
import { api } from "@/lib/client";
import type { ResetRequest } from "@/lib/resets";
import { fmtAgo, fmtDate, fmtTime } from "@/lib/time";

const STATE = { open: "Waiting", refused: "Refused", approved: "Code sent", used: "New password chosen", ended: "Ended" };
const HOURS = RESET_CODE_MS / 3_600_000;

type Made = { code: string; until: number; mailed: boolean };

function Request({ r, onMade }: { r: ResetRequest; onMade: (m: Made) => void }) {
  const router = useRouter();
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const first = r.name.split(" ")[0];
  const answer = async (action: "approve" | "refuse") => {
    setBusy(true);
    setError("");
    try {
      const m = await api<Made>("/api/admin/resets", "POST", { id: r.id, action, asked });
      if (action === "approve") onMade(m);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <article className="reset">
      <h3>Is this really {first}?</h3>
      <p>
        <b>{r.name}</b> <span className="lbl">@{r.username}, {fmtAgo(new Date(r.at))}</span>
        <br />
        The code goes to <b>{r.email}</b>
        {r.note && (
          <>
            <br />“{r.note}”
          </>
        )}
      </p>
      <ul>
        {r.checks.map((c) => (
          <li key={c.text}>
            <b className={c.good ? "good" : "look"}>{c.good ? "OK" : "Check"}</b>
            <span>{c.text}</span>
          </li>
        ))}
      </ul>
      <p className="auth-note">
        <b>Ask {first} first,</b> by phone or in a chat you already have with them. Do not ask at the address in the request.
      </p>
      <label className="check">
        <input type="checkbox" checked={asked} onChange={(e) => setAsked(e.target.checked)} />I asked {first}, and it was them
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row wrap">
        <button type="button" className="btn go" disabled={!asked || busy} onClick={() => answer("approve")}>
          Approve and send the code
        </button>
        <button type="button" className="btn danger-soft" disabled={busy} onClick={() => answer("refuse")}>
          Refuse
        </button>
      </div>
    </article>
  );
}

/** Forgotten passwords: check who asks, then send the code or refuse. */
export default function Resets({ list, mailReady }: { list: ResetRequest[]; mailReady: boolean }) {
  /** The codes made on this page. The server does not keep them. */
  const [made, setMade] = useState<Record<number, Made>>({});
  if (!list.length) return null;
  const open = list.filter((r) => r.state === "open");
  return (
    <section className="card resets">
      <h2>Forgotten passwords</h2>
      {open.length > 0 && !mailReady && <p className="lbl">The mailbox is not set up yet, so you have to send the code yourself.</p>}
      {open.map((r) => (
        <Request key={r.id} r={r} onMade={(m) => setMade((o) => ({ ...o, [r.id]: m }))} />
      ))}
      {list
        .filter((r) => r.state !== "open")
        .map((r) => (
          <div key={r.id} className="reset-old">
            <div className="between wrap">
              <span>
                <b>{r.name}</b> <span className="lbl">@{r.username}, {fmtAgo(new Date(r.at))}</span>
              </span>
              <span className="lbl">{r.state === "approved" ? (r.mailed ? `Code sent, works until ${fmtDate(new Date(r.until!))}, ${fmtTime(new Date(r.until!))}` : "Code not mailed") : STATE[r.state]}</span>
            </div>
            {made[r.id] && r.state === "approved" && (
              <div className="reset-made" role="status">
                <code className="temp">{made[r.id].code}</code>
                <p>
                  {made[r.id].mailed ? `It is on its way to ${r.email}.` : `The mail did not leave. Give this code to ${r.name.split(" ")[0]} yourself.`} It works once, for {HOURS} hours. You see it only now.
                </p>
              </div>
            )}
            {r.state === "approved" && r.error && <p className="error">{r.error}</p>}
          </div>
        ))}
    </section>
  );
}
