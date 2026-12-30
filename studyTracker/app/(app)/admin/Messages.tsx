"use client";
import { useState } from "react";
import { SUPPORT_KINDS } from "@/config/support";
import { api } from "@/lib/client";
import type { supportInbox } from "@/lib/support";
import { fmtAgo } from "@/lib/time";

/** The support messages, and the state of the mail. */
export default function Messages({ inbox, run }: { inbox: ReturnType<typeof supportInbox>; run: (fn: () => Promise<string>) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<number | null>(null);
  const once = async (fn: () => Promise<string>) => {
    setBusy(true);
    await run(fn);
    setBusy(false);
  };
  const again = (id: number) =>
    once(async () => {
      if (!(await api<{ sent: boolean }>("/api/admin/support", "POST", { id })).sent) throw new Error("The mail did not leave. The reason is under the message.");
      return "The mail is sent.";
    });
  return (
    <div className="col" style={{ maxWidth: 820 }}>
      <section className="card col" style={{ gap: 12 }}>
        <h2 style={{ margin: 0 }}>Mail</h2>
        {inbox.missing.length ? (
          <p style={{ margin: 0, lineHeight: 1.5 }}>
            Messages are kept here, but not mailed yet. Copy <code>mail.env.example</code> to <code>data/mail.env</code> on the server and fill in: {inbox.missing.join(", ")}.
          </p>
        ) : (
          <div className="row wrap">
            <span>The mail settings are filled in.</span>
            <button type="button" className="btn ghost sm" disabled={busy} onClick={() => once(async () => (await api("/api/admin/support", "POST", {}), "The test mail is sent. Look in your mailbox."))}>
              Send me a test mail
            </button>
          </div>
        )}
      </section>
      <section className="card">
        <h2>Support messages</h2>
        {inbox.messages.length === 0 && <div className="empty">No messages yet</div>}
        {inbox.messages.map((m) => (
          <article key={m.id} className="support-msg">
            <div className="between wrap">
              <span>
                <span className={`chip${m.kind === "problem" ? " warm" : m.kind === "idea" ? " ok" : ""}`}>{SUPPORT_KINDS.find((k) => k.id === m.kind)?.name}</span> <b>{m.name}</b> <span className="lbl">@{m.username}, {fmtAgo(new Date(m.at))}</span>
              </span>
              <span className="lbl">{m.sent_at ? "Mailed" : m.error ? "Not mailed" : "Waiting"}</span>
            </div>
            <p>{m.text}</p>
            {!m.sent_at && m.error && <p className="error">{m.error}</p>}
            <div className="row wrap">
              {m.email && (
                <a className="btn ghost sm" href={`mailto:${encodeURIComponent(m.email)}`}>
                  Answer {m.email}
                </a>
              )}
              {!m.sent_at && !inbox.missing.length && (
                <button type="button" className="btn ghost sm" disabled={busy} onClick={() => again(m.id)}>
                  Mail it again
                </button>
              )}
              <button type="button" className={`btn sm ${sure === m.id ? "danger" : "danger-soft"}`} disabled={busy} onClick={() => (sure === m.id ? once(async () => (await api("/api/admin/support", "DELETE", { id: m.id }), "Message deleted.")) : setSure(m.id))}>
                {sure === m.id ? "Click again to confirm" : "Delete"}
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
