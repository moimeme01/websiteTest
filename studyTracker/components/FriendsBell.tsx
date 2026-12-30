"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import PlaneThumb from "./PlaneThumb";
import { desktopState, useSocial } from "./SocialProvider";
import { api } from "@/lib/client";
import { fmtAgo } from "@/lib/time";

/** The bell next to Start session: friends who are studying now. The number counts those you have not seen yet. */
export default function FriendsBell() {
  const { studying, reload } = useSocial();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [desktop, setDesktop] = useState<NotificationPermission | "none">("none");
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const newest = studying.reduce((a, s) => Math.max(a, s.id), 0);
  const unread = studying.filter((s) => s.unread).length;

  // Open means seen, also for someone who starts while the list is open.
  useEffect(() => {
    if (!open || !unread) return;
    api("/api/settings", "PUT", { bellSeen: newest }).then(reload, () => {});
  }, [open, unread, newest, reload]);

  useEffect(() => {
    if (!open) return;
    setDesktop(desktopState());
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div className="bell" ref={box}>
      <button ref={button} type="button" className="bell-btn" aria-expanded={open} aria-label={unread ? `Friends studying now, ${unread} new` : "Friends studying now"} title="Friends studying now" onClick={() => setOpen(!open)}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
          <path d="M6 17v-6a6 6 0 0 1 12 0v6l2 2H4zM10 22h4" />
        </svg>
        {unread > 0 && <span className="badge">{unread}</span>}
      </button>
      {open && (
        <section className="bell-list" aria-label="Friends studying now">
          <h2>Friends studying</h2>
          {studying.length === 0 && <p className="lbl">Nobody is studying right now. You will see here when a friend starts.</p>}
          {studying.length > 0 && (
            <ul>
              {studying.map((s) => (
                <li key={s.id}>
                  <PlaneThumb model={s.plane.model ?? "cub"} seed={s.plane.seed} war={s.plane.paint} alt="" />
                  <div className="bell-who">
                    <b>{s.name}</b>
                    {s.course && (
                      <span className="bell-course">
                        <span className="swatch" style={{ background: s.color ?? "#c4c4bd" }} />
                        <span className="pass-name">{s.course}</span>
                      </span>
                    )}
                    <span>
                      Started {fmtAgo(new Date(s.startedAt))}
                      {s.onBreak && ", on a break"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn ghost sm"
                    aria-label={`Visit ${s.name}`}
                    onClick={() => {
                      setOpen(false);
                      router.push(`/world?visit=${encodeURIComponent(s.username)}`);
                    }}
                  >
                    Visit
                  </button>
                </li>
              ))}
            </ul>
          )}
          {desktop === "default" && (
            <button type="button" className="link bell-more" onClick={async () => setDesktop(await Notification.requestPermission())}>
              Also notify me on this computer
            </button>
          )}
        </section>
      )}
    </div>
  );
}
