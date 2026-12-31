"use client";
import { useEffect, useState } from "react";
import Dialog from "./Dialog";
import Postcard, { useSiteInvite } from "./Postcard";
import { api } from "@/lib/client";
import type { Invitable } from "@/lib/zone-invites";
import { fmtAgo, fmtClock } from "@/lib/time";

const doing = ({ status: s }: Invitable) => (s.kind === "studying" ? `Studying alone${s.ms === null ? "" : ` · ${fmtClock(s.ms)}`}` : s.kind === "break" ? "On a break" : s.kind === "online" ? "Online" : s.seen ? `Seen ${fmtAgo(new Date(s.seen))}` : "Away");

/** Ask friends to come to the friends' zone, or send a postcard to somebody without an account. */
export default function InviteFriends({ night, secret, onClose }: { night: boolean; /** To a private island. */ secret: boolean; onClose: () => void }) {
  const [list, setList] = useState<Invitable[] | null>(null);
  /** Invited in this window. (An example friend takes off at once and leaves the list of the server.) */
  const [done, setDone] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const site = useSiteInvite();
  const [card, setCard] = useState(false);
  useEffect(() => {
    api<{ friends: Invitable[] }>("/api/zone?friends=1").then((r) => setList(r.friends), (e: Error) => setError(e.message));
  }, []);
  const place = secret ? "private island" : night ? "campfire" : "zone";
  if (card && site) return <Postcard invite={site} onClose={() => setCard(false)} />;
  return (
    <Dialog label={`Invite friends to the ${place}`} className="invite-friends" onClose={onClose}>
      <div className="between">
        <h2>Invite friends to the {place}</h2>
        <button type="button" className="x" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <p>They get a boarding pass on their screen. If they accept, their plane flies here.{secret && " They see this island on their map from now on."}</p>
      {list?.length === 0 && <p className="lbl">All your friends are here already.</p>}
      {!!list?.length && (
        <ul>
          {list.map((f) => {
            const sent = f.invited || done.includes(f.username);
            return (
              <li key={f.username}>
                <span>
                  <b>{f.name}</b>
                  <span className="lbl">{f.demo ? `Example friend · ${doing(f)}` : doing(f)}</span>
                </span>
                <button
                  type="button"
                  className={`btn sm${sent ? " ghost" : ""}`}
                  aria-label={sent ? `${f.name} is invited` : `Invite ${f.name}`}
                  disabled={sent || !!busy}
                  onClick={async () => {
                    setBusy(f.username);
                    setError("");
                    try {
                      await api("/api/zone", "POST", { invite: f.username });
                      setDone((d) => [...d, f.username]);
                    } catch (e) {
                      setError((e as Error).message);
                    }
                    setBusy("");
                  }}
                >
                  {sent ? "Invited ✓" : "Invite"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {site && (
        <div className="invite-outside">
          <b>Not on the site yet?</b>
          <div>
            {site.code ? (
              <span>
                <span className="pass-lbl">Invite code</span>
                <b>{site.code}</b>
              </span>
            ) : (
              <span>Send them your link.</span>
            )}
            <button type="button" className="btn go" onClick={() => setCard(true)}>
              Share…
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
