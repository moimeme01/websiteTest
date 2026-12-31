"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import type { Person, StudyStart, Visit, Visitor } from "@/lib/social";
import type { Rest } from "@/lib/friends-zone";
import { hearRest } from "@/lib/rest";
import type { Meetings } from "@/lib/meetings";
import type { ZoneInvite } from "@/lib/zone-invites";
import type { VoiceMessage } from "@/lib/voice";

type Data = { /** How many friends I have (null: not known yet). */ friends: number | null; /** My plane is at the friends' zone or on a private island. */ inZone: boolean; /** Which private island. */ island: number | null; /** Its name, when it is one that stays, and if it is mine. */ kept: { name: string; mine: boolean } | null; /** Voice messages sent there. */ voices: VoiceMessage[]; requests: number; visitors: Visitor[]; /** Friends flying to my gate right now. */ incoming: Person[]; /** The same planes and those at my gate, for the boarding pass. */ visits: Visit[]; /** Invitations to the friends' zone. */ invites: ZoneInvite[]; /** Places to meet. */ meetings: Meetings; /** My break in the lounge. */ /** After a session on an island: where to now? */ where: Rest | null; rest: Rest | null; /** Friends with a running session, newest first. */ studying: StudyStart[] };
const NO_MEETINGS: Meetings = { mine: null, asked: [], mates: [] };
type Social = Data & { reload: () => Promise<void> };
const Ctx = createContext<Social>({ friends: null, inZone: false, island: null, kept: null, voices: [], requests: 0, visitors: [], incoming: [], visits: [], invites: [], meetings: NO_MEETINGS, rest: null, where: null, studying: [], reload: async () => {} });
export const useSocial = () => useContext(Ctx);

const EVERY_MS = 12_000;
/** Somebody is about to land: look more often. */
const SOON_MS = 2_500;
/** In a background tab, for the notifications of the computer. */
const HIDDEN_MS = 30_000;

/** Can this browser show notifications outside the page, and may we? (Only over https, or on localhost.) */
export const desktopState = (): NotificationPermission | "none" => (typeof window !== "undefined" && window.isSecureContext && "Notification" in window ? Notification.permission : "none");

/** Friend requests and planes parked at your gate, checked while the page is visible (and in the background when the computer may show notifications). */
export default function SocialProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>({ friends: null, inZone: false, island: null, kept: null, voices: [], requests: 0, visitors: [], incoming: [], visits: [], invites: [], meetings: NO_MEETINGS, rest: null, where: null, studying: [] });
  const last = useRef(0);
  const reload = useCallback(async () => {
    if (document.visibilityState !== "visible" && (desktopState() !== "granted" || Date.now() - last.current < HIDDEN_MS)) return;
    last.current = Date.now();
    try {
      const d = await api<Data>("/api/pulse");
      hearRest(d.rest);
      hearRest(d.where);
      // What is left changes all the time: the end is enough, and nothing is drawn again for it.
      if (d.rest) d.rest.left = 0;
      if (d.where) d.where.left = 0;
      setData((old) => (JSON.stringify(old) === JSON.stringify(d) ? old : d));
    } catch {
      /* offline: keep what we have */
    }
  }, []);
  const soon = data.incoming.length > 0;
  useEffect(() => {
    reload();
    const id = setInterval(reload, soon ? SOON_MS : EVERY_MS);
    // Back on the page: no need to wait for the next check.
    const seen = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [reload, soon]);
  return <Ctx.Provider value={{ ...data, reload }}>{children}</Ctx.Provider>;
}
