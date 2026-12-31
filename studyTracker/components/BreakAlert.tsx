"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Dialog from "./Dialog";
import { tellZone } from "./AfterStudy";
import { keepZoneJob } from "./StartChoice";
import { desktopState, useSocial } from "./SocialProvider";
import { useTimer } from "./TimerProvider";
import { BASE_PATH } from "@/config/base-path";
import { BREAK_GRACE_MS, BREAK_MORE } from "@/config/lounge";
import { alertState, keepAlerts } from "@/lib/alerts";
import { playChime, wakeSound } from "@/lib/chime";
import { api } from "@/lib/client";
import { endOf } from "@/lib/rest";

/** This page rang for this break already. */
let rang = 0;

/** My break is over: a sound and a question, on every page. With the app closed, the server sends an alert (lib/lounge.ts). */
export default function BreakAlert() {
  const { rest, reload } = useSocial();
  const { timer, act, fly } = useTimer();
  const router = useRouter();
  const path = usePathname();
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = timer.state === "running" || timer.state === "paused";
  const until = rest && !running ? rest.until : 0;

  useEffect(() => {
    keepAlerts().catch(() => {});
    // An alert was clicked while this page was open.
    const go = (e: MessageEvent) => {
      // The boarding pass of an invitation shows on every page.
      if (e.data?.look) return void reload();
      if (typeof e.data?.open === "string" && e.data.open.startsWith("/") && window.location.pathname !== BASE_PATH + e.data.open) router.push(e.data.open);
    };
    navigator.serviceWorker?.addEventListener("message", go);
    return () => navigator.serviceWorker?.removeEventListener("message", go);
  }, [router, reload]);
  useEffect(() => {
    if (!until) return;
    window.addEventListener("pointerdown", wakeSound);
    window.addEventListener("keydown", wakeSound);
    return () => {
      window.removeEventListener("pointerdown", wakeSound);
      window.removeEventListener("keydown", wakeSound);
    };
  }, [until]);

  useEffect(() => {
    setOver(false);
    if (!until || !rest) return;
    const end = endOf(rest);
    const ring = () => {
      if (rang === until || Date.now() > end + BREAK_GRACE_MS) return;
      rang = until;
      setError("");
      setOver(true);
      playChime();
      // The server's alert does this when it is allowed; otherwise the page itself can.
      if (document.visibilityState !== "visible" && desktopState() === "granted")
        alertState()
          .then((s) => {
            if (s === "on") return;
            const n = new Notification("Your break is over", { body: "Your plane is ready for departure.", tag: "break", icon: `${BASE_PATH}/icon-192.png` });
            n.onclick = () => {
              window.focus();
              n.close();
            };
          })
          .catch(() => {});
    };
    const a = setTimeout(ring, Math.max(0, end - Date.now()));
    // No answer: the plane has flown home.
    const b = setTimeout(() => {
      setOver(false);
      reload();
    }, Math.max(0, end + BREAK_GRACE_MS + 1500 - Date.now()));
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until]);

  if (!over || running) return null;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      setOver(false);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const there = path === "/zone";
  return (
    <Dialog label="Your break is over" className="small" onClose={() => setOver(false)}>
      <div className="lbl boarding">Now boarding</div>
      <h2>Your break is over</h2>
      <p style={{ margin: 0, lineHeight: 1.5 }}>Your plane is ready at the gate. Without an answer it flies home in {Math.round(BREAK_GRACE_MS / 60_000)} minutes.</p>
      {error && <div className="error">{error}</div>}
      <div className="row wrap">
        <button
          type="button"
          className="btn go"
          disabled={busy || timer.state === "stopped"}
          onClick={() =>
            run(async () => {
              if (there) return act("start");
              keepZoneJob(null);
              router.push("/zone?start=1");
            })
          }
        >
          Start session
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await api("/api/zone", "POST", { longer: BREAK_MORE });
              reload();
              tellZone("look");
            })
          }
        >
          + {BREAK_MORE} min
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={busy}
          onClick={() =>
            run(async () => {
              if (there) return tellZone("home");
              await api("/api/zone", "POST", { leave: true });
              reload();
            })
          }
        >
          Fly home
        </button>
      </div>
      {!there && (
        <button type="button" className="link" onClick={() => { setOver(false); fly("in", "/zone"); }}>
          Go to the lounge
        </button>
      )}
    </Dialog>
  );
}
