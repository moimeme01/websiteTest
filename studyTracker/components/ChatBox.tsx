"use client";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/lib/social";
import { fmtTime } from "@/lib/time";

/** History and input of the gate chat. */
export default function ChatBox({ name, messages, typing, studying, error, send }: { name: string; messages: ChatMessage[]; typing: boolean; studying: boolean; error: string; send: (t: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const first = name.split(" ")[0];
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length, typing]);
  return (
    <section className="card chat" aria-label={`Chat with ${name}`}>
      <div className="between">
        <h2 style={{ margin: 0 }}>Gate chat</h2>
        <span className="lbl">Only you and {first}</span>
      </div>
      {studying && <div className="chat-note">⚑ {first} is studying. Keep it short, they may answer at the break.</div>}
      <div className="chat-list" ref={list} role="log" aria-live="polite">
        {messages.length === 0 && !typing && <p className="lbl">Say hello: your message appears over your plane, on both screens.</p>}
        {messages.map((m) => (
          <div key={m.id} className={`msg${m.mine ? " mine" : ""}`}>
            <span>{m.text}</span>
            <time className="lbl">{fmtTime(new Date(m.at))}</time>
          </div>
        ))}
        {typing && <div className="lbl">{first} is typing…</div>}
      </div>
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
        <input className="in" value={text} maxLength={280} onChange={(e) => setText(e.target.value)} placeholder={`Message ${first}`} aria-label={`Message ${first}`} />
        <button className="btn" disabled={busy || !text.trim()}>
          Send
        </button>
      </form>
    </section>
  );
}
