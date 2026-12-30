"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { fmtTime } from "@/lib/time";

export type RadioLine = { id: number; name: string; /** The colour of this person, the same as over their plane. */ color: string; text: string; at: number };

/** The chat of planes that stand near each other, as the radio of the tower. */
export default function TowerRadio({ label, channel, lines, talking, empty, note, error, placeholder, send, onClose }: { label: string; channel: string; lines: RadioLine[]; /** Somebody writes now. */ talking: { name: string; color: string } | null; empty: string; note?: ReactNode; error?: string; placeholder: string; send: (t: string) => Promise<boolean>; /** Shows a button to fold it away. */ onClose?: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const last = lines[lines.length - 1]?.id;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last, talking?.name]);
  return (
    <section className="radio" aria-label={label}>
      <div className="between">
        <h2>Tower radio</h2>
        <span className="radio-channel">{channel}</span>
        {onClose && (
          <button type="button" className="radio-fold" aria-label="Hide the radio" onClick={onClose}>
            –
          </button>
        )}
      </div>
      <div className="radio-screen" ref={list} role="log" aria-live="polite" tabIndex={0}>
        {lines.length === 0 && !talking && <p>{empty}</p>}
        {lines.map((m) => (
          <div key={m.id} title={fmtTime(new Date(m.at))}>
            <b style={{ background: m.color }}>{m.name}</b>
            {m.text}
          </div>
        ))}
        {talking && (
          <div className="radio-talking">
            <b style={{ background: talking.color }}>{talking.name}</b>is talking…
          </div>
        )}
        <i aria-hidden="true" />
      </div>
      {note && <p className="radio-note">{note}</p>}
      {error && <div className="error">{error}</div>}
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim() || busy) return;
          setBusy(true);
          if (await send(text)) setText("");
          setBusy(false);
        }}
      >
        <input className="in" value={text} maxLength={280} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
        <button className="btn" disabled={busy || !text.trim()}>
          Talk
        </button>
      </form>
    </section>
  );
}
