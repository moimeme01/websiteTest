"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { BASE_PATH } from "@/config/base-path";
import { api } from "@/lib/client";
import type { ChatMessage, Status } from "@/lib/social";

type Answer = { host?: boolean; messages: ChatMessage[]; typing: boolean; status: Status };
const EVERY_MS = 2_500;

/**
 * The chat between two neighbouring gates. `parked`: I am the visitor, and
 * every call keeps my plane there; it leaves when the page is closed.
 * `onHost`: this friend took off to my gate first, so I am the host.
 */
export function useGateChat(username: string | null, parked: boolean, start?: Status, onHost?: () => void) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typing, setTyping] = useState(false);
  const [status, setStatus] = useState<Status | null>(start ?? null);
  const [error, setError] = useState("");
  const after = useRef(0);
  const host = useRef(onHost);
  host.current = onHost;

  const call = useCallback(
    async (text?: string) => {
      if (!username) return;
      const a = await api<Answer>(`/api/gate/${encodeURIComponent(username)}`, "POST", { parked, text, after: after.current });
      if (a.host) return host.current?.();
      if (a.messages.length) {
        // Ask again from a little earlier: messages can become visible out of order.
        after.current = Math.max(after.current, a.messages[a.messages.length - 1].at - 10_000);
        setMessages((old) => [...old.filter((o) => !a.messages.some((m) => m.id === o.id)), ...a.messages].sort((x, y) => x.at - y.at || x.id - y.id).slice(-80));
      }
      setTyping(a.typing);
      setStatus((old) => (JSON.stringify(old) === JSON.stringify(a.status) ? old : a.status));
    },
    [username, parked],
  );

  useEffect(() => {
    if (!username) return;
    after.current = 0;
    setMessages([]);
    let busy = false;
    const beat = async () => {
      if (busy) return;
      busy = true;
      try {
        await call();
        setError("");
      } catch (e) {
        setError((e as Error).message);
      } finally {
        busy = false;
      }
    };
    beat();
    const id = setInterval(beat, EVERY_MS);
    const leave = () => parked && navigator.sendBeacon(`${BASE_PATH}/api/gate/${encodeURIComponent(username)}`, new Blob([JSON.stringify({ leave: true })], { type: "application/json" }));
    window.addEventListener("pagehide", leave);
    return () => {
      clearInterval(id);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [username, parked, call]);

  const send = useCallback(
    async (text: string) => {
      setError("");
      try {
        await call(text);
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      }
    },
    [call],
  );
  return { messages, typing, status, error, send };
}
