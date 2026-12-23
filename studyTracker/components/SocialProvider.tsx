"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { Person, Visitor } from "@/lib/social";

type Data = { requests: number; visitors: Visitor[]; /** Friends flying to my gate right now. */ incoming: Person[] };
type Social = Data & { reload: () => Promise<void> };
const Ctx = createContext<Social>({ requests: 0, visitors: [], incoming: [], reload: async () => {} });
export const useSocial = () => useContext(Ctx);

const EVERY_MS = 12_000;
/** Somebody is about to land: look more often. */
const SOON_MS = 2_500;

/** Friend requests and planes parked at your gate, checked while the page is visible. */
export default function SocialProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>({ requests: 0, visitors: [], incoming: [] });
  const reload = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    try {
      const d = await api<Data>("/api/pulse");
      setData((old) => (JSON.stringify(old) === JSON.stringify(d) ? old : d));
    } catch {
      /* offline: keep what we have */
    }
  }, []);
  const soon = data.incoming.length > 0;
  useEffect(() => {
    reload();
    const id = setInterval(reload, soon ? SOON_MS : EVERY_MS);
    return () => clearInterval(id);
  }, [reload, soon]);
  return <Ctx.Provider value={{ ...data, reload }}>{children}</Ctx.Provider>;
}
