"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { Visitor } from "@/lib/social";

type Social = { requests: number; visitors: Visitor[]; reload: () => Promise<void> };
const Ctx = createContext<Social>({ requests: 0, visitors: [], reload: async () => {} });
export const useSocial = () => useContext(Ctx);

const EVERY_MS = 12_000;

/** Friend requests and planes parked at your gate, checked while the page is visible. */
export default function SocialProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<{ requests: number; visitors: Visitor[] }>({ requests: 0, visitors: [] });
  const reload = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    try {
      const d = await api<typeof data>("/api/pulse");
      setData((old) => (JSON.stringify(old) === JSON.stringify(d) ? old : d));
    } catch {
      /* offline: keep what we have */
    }
  }, []);
  useEffect(() => {
    reload();
    const id = setInterval(reload, EVERY_MS);
    return () => clearInterval(id);
  }, [reload]);
  return <Ctx.Provider value={{ ...data, reload }}>{children}</Ctx.Provider>;
}
