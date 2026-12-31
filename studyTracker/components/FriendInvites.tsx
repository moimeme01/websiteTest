"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Dialog from "./Dialog";
import Padlock from "./Padlock";
import PlaneThumb from "./PlaneThumb";
import { nameList } from "./StartChoice";
import { desktopState, useSocial } from "./SocialProvider";
import { useNight } from "./useNight";
import { BASE_PATH } from "@/config/base-path";
import { alertState } from "@/lib/alerts";
import { api } from "@/lib/client";
import type { ZoneInvite } from "@/lib/zone-invites";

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
 * notification of the computer too, when that is allowed. On a private island I
 * choose: leave it for that friend, or invite them there (lib/meetings.ts).
 */
export default function FriendInvites({ user }: { user: string }) {
  const { invites, meetings, island, kept, reload } = useSocial();
  const { night } = useNight();
  const router = useRouter();
  /** Answered here, while the server still lists it. */
  const [gone, setGone] = useState<string[]>([]);
  const placeOf = ({ island, kept }: { island: number | null; kept: string | null }) => (kept ? kept : island ? "a private island" : night ? "the campfire" : "the friends' zone");
  const join = (island: number | null) => router.push(`/world?zone=fly${island ? `&island=${island}` : ""}`);

  useEffect(() => {
    if (document.visibilityState === "visible" || desktopState() !== "granted") return;
    for (const i of invites) {
      if (!claim(user, i.at)) continue;
      alertState()
        .then((state) => {
          // The server has sent it to this browser already.
          if (state === "on") return;
          const n = new Notification(`${i.name} invites you to ${placeOf(i)}`, { body: i.there.length ? `Already there: ${i.there.join(", ")}` : undefined, tag: `invite-${i.username}`, icon: `${BASE_PATH}/icon-192.png` });
          n.onclick = () => {
            window.focus();
            n.close();
          };
        })
        .catch(() => {
          /* phones refuse this: the pass is on the page */
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invites, user, night]);

  // We agreed on the place: my plane takes off as soon as I look at the page.
  const yes = invites.find((x) => x.agreed);
  const sure = useRef("");
  useEffect(() => {
    if (!yes || sure.current === `${yes.username}-${yes.at}`) return;
    const go = () => {
      if (document.visibilityState !== "visible") return;
      sure.current = `${yes.username}-${yes.at}`;
      join(yes.island);
    };
    go();
    document.addEventListener("visibilitychange", go);
    return () => document.removeEventListener("visibilitychange", go);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yes?.username, yes?.at]);

  const [error, setError] = useState("");
  /** "Leave and join": asking where to meet this friend. */
  const [leave, setLeave] = useState<ZoneInvite | null>(null);
  const [busy, setBusy] = useState(false);
  const i = invites.find((x) => !x.agreed && !gone.includes(`${x.username}-${x.at}`));
  const first = (p: { name: string }) => p.name.split(" ")[0];
  const hide = (x: ZoneInvite) => setGone((g) => [...g, `${x.username}-${x.at}`]);
  const send = async (body: object) => {
    setBusy(true);
    setError("");
    try {
      await api("/api/zone", "POST", body);
      await reload();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const no = () => {
    hide(i!);
    api("/api/zone", "POST", { decline: i!.username }).then(reload, () => {});
  };
  const { mine, asked, mates } = meetings;
  const ask = asked[0];
  const stays = mates.length ? `${nameList(mates)} ${mates.length === 1 ? "stays" : "stay"} on this island.` : kept ? "This island stays." : "This island disappears.";
  /** Where to meet: at once when they are there already, else they are asked first. */
  const meet = async (place: "new" | "friends" | "theirs") => {
    const x = leave!;
    if (place === "theirs" || (place === "friends" && !x.island)) {
      setLeave(null);
      hide(x);
      return join(place === "theirs" ? x.island : null);
    }
    if (await send({ meet: x.username, place })) setLeave(null);
  };
  const head = (title: string, onClose: () => void, label = "Close") => (
    <div className="pass-head">
      <span>{title}</span>
      <button type="button" onClick={onClose} aria-label={label}>
        ✕
      </button>
    </div>
  );
  const problem = error && (
    <p className="error" role="alert">
      {error}
    </p>
  );
  const spot = (p: "new" | "friends") => (p === "new" ? "a new private island" : night ? "the campfire" : "the friends' zone");
  return (
    <div role="status" className="invites">
      {mine && (
        <section className="started" aria-label="Where you meet">
          {head("MEETING", () => send({ unmeet: true }))}
          <div className="started-who">
            <b className="started-name">{mine.refused ? `${first(mine)} can't come now` : `Waiting for ${first(mine)}`}</b>
            <span>{mine.refused ? "Your plane stays where it is." : `When ${first(mine)} accepts, your two planes fly to ${spot(mine.place)}.`}</span>
            {problem}
            <button type="button" className="btn ghost sm" disabled={busy} onClick={() => send({ unmeet: true })}>
              {mine.refused ? "OK" : "Cancel"}
            </button>
          </div>
        </section>
      )}
      {ask && (
        <section key={`${ask.username}-${ask.at}`} className="started" aria-label="A place to meet">
          {head("MEETING", () => send({ refuse: ask.username }), "Not now, close")}
          <div className="started-body">
            <div className="started-who">
              <span className="pass-lbl">From</span>
              <b className="started-name">{ask.name}</b>
              <span>wants to meet you on {spot(ask.place)}</span>
              {island ? <span className="lbl">{stays}</span> : null}
              {problem}
            </div>
            <div className="started-stub">
              <PlaneThumb model={ask.plane.model ?? "cub"} seed={ask.plane.seed} war={ask.plane.paint} alt="" />
              <button type="button" className="btn go" disabled={busy} onClick={() => router.push(`/world?zone=fly&meet=${encodeURIComponent(ask.username)}`)}>
                Accept
              </button>
              <button type="button" className="btn ghost" disabled={busy} onClick={() => send({ refuse: ask.username })}>
                Not now
              </button>
            </div>
          </div>
        </section>
      )}
      {i && island && !i.kept && (
        <section key={`${i.username}-${i.at}`} className="started" aria-label="An invitation">
          {head("INVITATION", no, "Not now, close")}
          <div className="started-who">
            <span className="pass-lbl">From</span>
            <b className="started-name">{i.name}</b>
            <span>wants to study with you</span>
            <div className="choices">
              <button type="button" disabled={busy} onClick={() => setLeave(i)}>
                <b>Leave and join {first(i)}</b>
                {stays}
              </button>
              {(!kept || kept.mine) && (
                <button type="button" disabled={busy} onClick={() => send({ here: i.username })}>
                  <b>Invite {first(i)} here</b>
                  {first(i)} then sees your private island.
                </button>
              )}
            </div>
            {!leave && problem}
            <button type="button" className="btn ghost sm" onClick={no}>
              Not now
            </button>
          </div>
        </section>
      )}
      {i && (!island || i.kept) && (
        <section key={`${i.username}-${i.at}`} className="started" aria-label="An invitation">
          {head("INVITATION", no, "Not now, close")}
          <div className="started-body">
            <div className="started-who">
              <span className="pass-lbl">From</span>
              <b className="started-name">{i.name}</b>
              <span>invites you to {placeOf(i)}</span>
              {i.kept && <span className="lbl">A private island that stays. After this you fly there when you like.</span>}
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
                  hide(i);
                  join(i.island);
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
      {leave && (
        <Dialog label={`Where do you meet ${first(leave)}?`} className="small" onClose={() => setLeave(null)}>
          <div className="between">
            <h2>Where do you meet {first(leave)}?</h2>
            <button type="button" className="x" onClick={() => setLeave(null)} aria-label="Close">
              ✕
            </button>
          </div>
          <div className="choices">
            {leave.island && (
              <button type="button" disabled={busy} onClick={() => meet("theirs")}>
                <b>
                  <Padlock />
                  {first(leave)}'s private island
                </b>
                {leave.there.length ? `With ${nameList(leave.there)}.` : `Only ${first(leave)} is there.`}
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => meet("new")}>
              <b>
                <Padlock />A new private island
              </b>
              Only you and {first(leave)}. {first(leave)} has to accept.
            </button>
            <button type="button" disabled={busy} onClick={() => meet("friends")}>
              <b>{night ? "The campfire" : "The friends' zone"}</b>
              All your friends can see it.{leave.island ? ` ${first(leave)} has to accept.` : ""}
            </button>
          </div>
          {problem}
          <button type="button" className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setLeave(null)}>
            {mates.length ? `Stay with ${nameList(mates)}` : "Stay here"}
          </button>
        </Dialog>
      )}
    </div>
  );
}
