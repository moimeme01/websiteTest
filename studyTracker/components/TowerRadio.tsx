"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { fmtTime } from "@/lib/time";
import { Wave } from "./VoiceProvider";

export type RadioLine = { id: number | string; name: string; /** The colour of this person, the same as over their plane. */ color: string; text: string; at: number; /** A voice message instead of text. */ voice?: { peaks: string; sec: number; playing: boolean; /** How much of it was played, 0–1. */ part: number; toggle: () => void } };

/** The chat of planes that stand near each other, as the radio of the tower. */
export default function TowerRadio({ title = "Tower radio", label, channel, lines, talking, before, empty, note, ask, mic, error, placeholder, send, onClose }: { /** Over the messages: a recap of the last time. */ before?: ReactNode; /** A question under the screen. */ ask?: ReactNode; /** The button to send a voice message. */ mic?: ReactNode; title?: string; label: string; channel: string; lines: RadioLine[]; /** Somebody writes now. */ talking: { name: string; color: string } | null; empty: string; note?: ReactNode; error?: string; placeholder: string; send: (t: string) => Promise<boolean>; /** Shows a button to fold it away. */ onClose?: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  /** Talk was pressed with nothing written: the hint calls for attention. Counts the presses. */
  const [missed, setMissed] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const hint = useId();
  const list = useRef<HTMLDivElement>(null);
  const last = lines[lines.length - 1]?.id;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last, talking?.name]);
  return (
    <section className={`radio${title === "Tower radio" ? "" : " lounge"}`} aria-label={label}>
      <div className="between">
        <h2>{title}</h2>
        <span className="radio-channel">{channel}</span>
        {onClose && (
          <button type="button" className="radio-fold" aria-label="Hide the radio" onClick={onClose}>
            –
          </button>
        )}
      </div>
      <div className="radio-screen" ref={list} role="log" aria-live="polite" tabIndex={0}>
        {before && <p className="radio-before">{before}</p>}
        {lines.length === 0 && !talking && <p>{empty}</p>}
        {lines.map((m) =>
          m.voice ? (
            <div key={m.id} className="radio-voice">
              <button type="button" onClick={m.voice.toggle} aria-label={m.voice.playing ? "Stop" : `Play the voice message of ${m.name}, ${m.voice.sec} seconds`}>
                <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
                  <path d={m.voice.playing ? "M2 2h10v10H2z" : "M3 1v12l10-6z"} fill="currentColor" />
                </svg>
              </button>
              <span>
                <b style={{ background: m.color }}>{m.name}</b>
                <small>
                  {m.voice.sec} s · {fmtTime(new Date(m.at))}
                </small>
                <Wave peaks={m.voice.peaks} part={m.voice.part} />
              </span>
            </div>
          ) : (
            <div key={m.id} title={fmtTime(new Date(m.at))}>
              <b style={{ background: m.color }}>{m.name}</b>
              {m.text}
            </div>
          ),
        )}
        {talking && (
          <div className="radio-talking">
            <b style={{ background: talking.color }}>{talking.name}</b>is talking…
          </div>
        )}
        <i aria-hidden="true" />
      </div>
      {ask}
      {note && <p className="radio-note">{note}</p>}
      {error && <div className="error">{error}</div>}
      <p key={missed} id={hint} className={`radio-hint${missed && !text.trim() ? " missed" : ""}`} role={missed ? "status" : undefined}>
        {text.trim() ? "Press Talk, and the others can read it." : missed ? "First write your message in the white box, then press Talk." : mic ? "Write a message and press Talk, or hold the microphone to speak." : "Write a message and press Talk. The others can read it."}
      </p>
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          if (!text.trim()) {
            setMissed(missed + 1);
            box.current?.focus();
            return;
          }
          setMissed(0);
          setBusy(true);
          if (await send(text)) setText("");
          setBusy(false);
        }}
      >
        <input ref={box} className="in" aria-describedby={hint} value={text} maxLength={280} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
        <button className="btn" disabled={busy}>
          Talk
        </button>
        {mic}
      </form>
    </section>
  );
}
