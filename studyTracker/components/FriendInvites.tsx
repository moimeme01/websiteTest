"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import PlaneThumb from "./PlaneThumb";
import { desktopState, useSocial } from "./SocialProvider";
import { useNight } from "./useNight";
import { BASE_PATH } from "@/config/base-path";
import { alertState } from "@/lib/alerts";
import { api } from "@/lib/client";

const KEY = "airport.invites.";
/** The newest invitation this browser has notified about, shared by its tabs. */
function claim(user: string, at: number) {
  try {
    if (at <= (Number(localStorage.getItem(KEY + user)) || 0)) return false;
    localStorage.setItem(KEY + user, String(at));
  } catch {
    /* private mode: at worst it comes twice */
  }
  return true;
}

/**
 * "Olivia invites you to the friends' zone": a boarding pass that stays on every
 * page until I answer, or until it ends. In a background tab there is a
 * notification of the computer too, when that is allowed.
 */
export default function FriendInvites({ user }: { user: string }) {
  const { invites, reload } = useSocial();
  const { night } = useNight();
  const router = useRouter();
  /** Answered here, while the server still lists it. */
  const [gone, setGone] = useState<string[]>([]);
  const place = night ? "the campfire" : "the friends' zone";
  const join = useRef(() => {});
  join.current = () => router.push("/world?zone=fly");

  useEffect(() => {
    if (document.visibilityState === "visible" || desktopState() !== "granted") return;
    for (const i of invites) {
      if (!claim(user, i.at)) continue;
      alertState()
        .then((state) => {
          // The server has sent it to this browser already.
          if (state === "on") return;
          const n = new Notification(`${i.name} invites you to ${place}`, { body: i.there.length ? `Already there: ${i.there.join(", ")}` : undefined, tag: `invite-${i.username}`, icon: `${BASE_PATH}/icon-192.png` });
          n.onclick = () => {
            window.focus();
            n.close();
          };
        })
        .catch(() => {
          /* phones refuse this: the pass is on the page */
        });
    }
  }, [invites, user, place]);

  const i = invites.find((x) => !gone.includes(`${x.username}-${x.at}`));
  const hide = () => setGone((g) => [...g, `${i!.username}-${i!.at}`]);
  const no = () => {
    hide();
    api("/api/zone", "POST", { decline: i!.username }).then(reload, () => {});
  };
  return (
    <div role="status">
      {i && (
        <section key={`${i.username}-${i.at}`} className="started" aria-label="An invitation">
          <div className="pass-head">
            <span>INVITATION</span>
            <button type="button" onClick={no} aria-label="Not now, close">
              ✕
            </button>
          </div>
          <div className="started-body">
            <div className="started-who">
              <span className="pass-lbl">From</span>
              <b className="started-name">{i.name}</b>
              <span>invites you to {place}</span>
              {i.there.length > 0 && (
                <>
                  <span className="pass-lbl">Already there</span>
                  <b>{i.there.join(", ")}</b>
                </>
              )}
            </div>
            <div className="started-stub">
              <PlaneThumb model={i.plane.model ?? "cub"} seed={i.plane.seed} war={i.plane.paint} alt="" />
              <button
                type="button"
                className="btn go"
                onClick={() => {
                  hide();
                  join.current();
                }}
              >
                Join
              </button>
              <button type="button" className="btn ghost" onClick={no}>
                Not now
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
