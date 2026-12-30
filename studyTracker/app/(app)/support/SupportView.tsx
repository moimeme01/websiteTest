"use client";
import { useEffect, useRef, useState } from "react";
import DeskCanvas from "@/components/DeskCanvas";
import { SUPPORT_KINDS, type SupportKind } from "@/config/support";
import { api } from "@/lib/client";

export default function SupportView({ email: known, phone }: { email: string; phone: string }) {
  const [kind, setKind] = useState<SupportKind>("help");
  const [email, setEmail] = useState(known);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** When the last message left (the paper plane starts then). */
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const thanks = useRef<HTMLHeadingElement>(null);
  const k = SUPPORT_KINDS.find((x) => x.id === kind)!;
  useEffect(() => {
    if (done) thanks.current?.focus({ preventScroll: true });
  }, [done]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/support", "POST", { kind, email, text });
      setText("");
      setDone(true);
      setSentAt(performance.now());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="support">
      <div className="support-scene">
        <DeskCanvas sentAt={sentAt} />
      </div>
      <section className="card strong support-card">
        {done ? (
          <>
            <h2 ref={thanks} tabIndex={-1}>
              Your message is on its way
            </h2>
            <p>{email ? `Thank you. The answer comes to ${email}.` : "Thank you for your idea."}</p>
            <button type="button" className="btn ghost" onClick={() => setDone(false)}>
              Write another one
            </button>
          </>
        ) : (
          <form onSubmit={send}>
            <h2>Information desk</h2>
            <p>Ask for help, report a problem or suggest an improvement.</p>
            <div className="support-kinds" role="group" aria-label="What is it about?">
              {SUPPORT_KINDS.map((x) => (
                <button key={x.id} type="button" aria-pressed={x.id === kind} onClick={() => setKind(x.id)}>
                  {x.name}
                </button>
              ))}
            </div>
            <label className="field">
              Message
              <span className="hint">{k.hint}</span>
              <textarea className="in" required minLength={5} maxLength={4000} placeholder={k.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <label className="field">
              {k.answer ? "Your email, for the answer" : "Your email (optional)"}
              <input className="in" type="email" autoComplete="email" maxLength={200} required={k.answer} value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="btn go" disabled={busy}>
              {busy ? "Sending…" : "Send"}
            </button>
          </form>
        )}
        {phone && (
          <p className="support-phone">
            Or call <a href={`tel:${phone.replace(/[^+\d]/g, "")}`}>{phone}</a>
          </p>
        )}
      </section>
    </div>
  );
}
