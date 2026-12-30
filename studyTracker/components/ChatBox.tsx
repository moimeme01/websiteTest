"use client";
import type { ChatMessage } from "@/lib/social";
import { HOST, VISITOR, cssAt } from "@/lib/people-colors";
import TowerRadio from "./TowerRadio";

/** The chat between two neighbouring gates. `host`: this is my airport, and the friend is the visitor. */
export default function ChatBox({ name, host, messages, typing, studying, error, send }: { name: string; host: boolean; messages: ChatMessage[]; typing: boolean; studying: boolean; error: string; send: (t: string) => Promise<boolean> }) {
  const first = name.split(" ")[0];
  const mine = cssAt(host ? HOST : VISITOR);
  const theirs = cssAt(host ? VISITOR : HOST);
  return (
    <TowerRadio
      label={`Chat with ${name}`}
      channel="121.9 MHz"
      lines={messages.map((m) => ({ id: m.id, name: m.mine ? "You" : first, color: m.mine ? mine : theirs, text: m.text, at: m.at }))}
      talking={typing ? { name: first, color: theirs } : null}
      empty="Say hello: your message appears over your plane, on both screens."
      note={studying ? `${first} is studying. Keep it short, they may answer at the break.` : `Only you and ${first} hear this.`}
      error={error}
      placeholder={`Message ${first}`}
      send={send}
    />
  );
}
