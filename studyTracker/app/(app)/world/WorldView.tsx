"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import WorldMap, { type FlightPlan } from "@/components/WorldMap";
import StatusTag from "@/components/StatusTag";
import PlaneThumb from "@/components/PlaneThumb";
import { useSocial } from "@/components/SocialProvider";
import { api } from "@/lib/client";
import { BASE_PATH } from "@/config/base-path";
import type { Person, WorldAirport } from "@/lib/social";
import { Count } from "@/components/Motion";
import { fmtDuration } from "@/lib/time";
import Dialog from "@/components/Dialog";
import Postcard, { useSiteInvite } from "@/components/Postcard";
import ZonePicture from "@/components/ZonePicture";
import { nameList } from "@/components/StartChoice";
import { useNight } from "@/components/useNight";
import { ZONE } from "@/lib/zone";
import type { ZoneState } from "@/lib/friends-zone";

const ORDER = { studying: 0, break: 1, online: 2, away: 3 };

export default function WorldView({ airports, requests, username, flyTo, zone, toZone }: { airports: WorldAirport[]; requests: { incoming: Person[]; outgoing: Person[] }; username: string; /** From a notification (/world?visit=name): take off to this friend at once. */ flyTo: string | null; zone: ZoneState; /** From "Start session" (/world?zone=start): fly to the friends' zone, and start the timer there. From an invitation ("fly"): only fly. */ toZone: "start" | "fly" | null }) {
  const router = useRouter();
  const { reload, visitors, incoming } = useSocial();
  const [sel, setSel] = useState<string | null>(null);
  const [flight, setFlight] = useState<FlightPlan | null>(null);
  const [find, setFind] = useState("");
  const site = useSiteInvite();
  /** The postcard for a friend without an account. */
  const [card, setCard] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  /** The friend I want to visit studies at the zone: join them there? */
  const [invite, setInvite] = useState<{ who: string; zone: ZoneState } | null>(null);
  /** The zone during my flight there. */
  const [bound, setBound] = useState<{ zone: ZoneState; start: boolean } | null>(null);
  const { night } = useNight();
  const [drop, setDrop] = useState<string | null>(null);
  const me = airports[0];
  const friends = airports.slice(1);
  const picked = friends.find((f) => f.username === sel) ?? null;

  // Statuses change all the time: read the page again every 30 seconds (not during a flight).
  useEffect(() => {
    if (flight) return;
    const id = setInterval(() => document.visibilityState === "visible" && router.refresh(), 30_000);
    return () => clearInterval(id);
  }, [flight, router]);

  const act = async (fn: () => Promise<string>) => {
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
      router.refresh();
      reload();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  const ask = (who: string) =>
    act(async () => {
      const r = await api<{ result: string }>("/api/friends", "POST", { username: who });
      setFind("");
      return r.result === "accepted" ? "You are now friends. Their airport is on the map." : "Request sent. Their airport appears when they accept.";
    });
  const remove = (who: string, text: string) => act(async () => (await api(`/api/friends/${encodeURIComponent(who)}`, "DELETE", {}), setDrop(null), setSel(null), text));
  // Friends whose plane is at my gate, or on the way to it: we meet there. (Example friends fly home to receive you.)
  const guests = [...visitors, ...incoming].filter((v) => !v.demo).map((v) => v.username);
  const meet = (who: string) => router.push(`/?meet=${encodeURIComponent(who)}`);
  /** Take off to the friends' zone. `start`: the timer starts when I land. */
  const visitZone = async (start = false) => {
    if (leaving || flight) return;
    if (zone.joined) return router.push(start ? "/zone?start=1" : "/zone");
    setInvite(null);
    setLeaving(true);
    setMsg(null);
    try {
      setBound({ zone: await api<ZoneState>("/api/zone", "POST", { depart: true }), start });
    } catch (e) {
      return setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setLeaving(false);
    }
    setSel(ZONE);
    setFlight({ from: username, to: ZONE });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  /** Fly to a friend. If they study at the friends' zone, ask first where to meet (`only`: already answered). */
  const visit = async (who: string, only = false) => {
    if (leaving) return;
    setInvite(null);
    setLeaving(true);
    setMsg(null);
    try {
      if (!only) {
        const z = await api<ZoneState>("/api/zone");
        if (z.members.some((m) => m.username === who)) return setInvite({ who, zone: z });
      }
      // The friend may have taken off to me a moment ago. Then I stay home.
      if ((await api<{ host: boolean }>(`/api/gate/${encodeURIComponent(who)}`, "POST", { depart: true })).host) {
        reload();
        return meet(who);
      }
    } catch (e) {
      return setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setLeaving(false);
    }
    router.prefetch(`/world/${encodeURIComponent(who)}`);
    setSel(who);
    setFlight({ from: username, to: who });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!flyTo) {
      asked.current = null;
      return;
    }
    if (asked.current === flyTo || flight) return;
    asked.current = flyTo;
    // Used once: a reload or the Back button must not take off again.
    window.history.replaceState(null, "", `${BASE_PATH}/world`);
    if (!friends.some((f) => f.username === flyTo)) return;
    if (guests.includes(flyTo)) meet(flyTo);
    else visit(flyTo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyTo]);
  const started = useRef(false);
  useEffect(() => {
    if (!toZone) started.current = false;
    if (!toZone || started.current) return;
    started.current = true;
    window.history.replaceState(null, "", `${BASE_PATH}/world`);
    visitZone(toZone === "start");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toZone]);

  const place = night ? "campfire" : "friends' zone";
  const there = zone.members.filter((m) => !m.me);
  const host = invite && friends.find((f) => f.username === invite.who);
  const group = invite ? invite.zone.members.filter((m) => !m.me && m.username !== invite.who).map((m) => m.name.split(" ")[0]) : [];

  return (
    <>
      <div className="world-wrap">
        <WorldMap
          airports={airports}
          plane={me.plane}
          flight={flight}
          selected={sel}
          onPick={(u) => (u === username ? router.push("/airport") : setSel(u))}
          zone={bound?.zone ?? zone}
          onArrived={() => flight && router.push(flight.to === ZONE ? `/zone?landed=1${bound?.start ? "&start=1" : ""}` : `/world/${encodeURIComponent(flight.to)}?landed=1`)}
        />
        {sel === ZONE && !flight && (
          <section className="card strong world-card" aria-label={night ? "Campfire" : "Friends' zone"}>
            <div className="between">
              <h2 style={{ margin: 0 }}>{night ? "Campfire" : "Friends' zone"}</h2>
              <button type="button" className="x" onClick={() => setSel(null)} aria-label="Close">
                ✕
              </button>
            </div>
            {there.length ? (
              <ul className="zone-list">
                {there.map((m) => (
                  <li key={m.username}>
                    <b>{m.name}</b>
                    <StatusTag status={m.status} short />
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ margin: 0, lineHeight: 1.45 }}>Nobody is here yet. Study here, and your friends can join you.</p>
            )}
            <button type="button" className="btn go" disabled={leaving} onClick={() => visitZone()}>
              {zone.joined ? "Back to your plane" : `Fly to the ${place}`}
            </button>
            {msg && !msg.ok && <p className="error" style={{ margin: 0 }}>{msg.text}</p>}
          </section>
        )}
        {invite && host && (
          <Dialog label={`${host.name} is at the ${place}`} className="invite" onClose={() => setInvite(null)}>
            <ZonePicture state={invite.zone} night={night} />
            <div>
              <h2>
                {host.name.split(" ")[0]} is {group.length ? "studying with friends" : `at the ${place}`}
              </h2>
              <p>
                {group.length ? `${nameList([host.name.split(" ")[0], ...group])} are at the ${place}. Do you want to join them?` : `Do you want to join them there?`}
              </p>
              <div className="row wrap" style={{ gap: 10 }}>
                <button type="button" className="btn go" onClick={() => visitZone()}>
                  Join {group.length ? "the group" : host.name.split(" ")[0]}
                </button>
                <button type="button" className="btn ghost" onClick={() => visit(invite.who, true)}>
                  Only visit {host.name.split(" ")[0]}
                </button>
              </div>
            </div>
          </Dialog>
        )}
        {picked && !flight && (
          <section className="card strong world-card" aria-label={picked.name}>
            <div className="between">
              <h2 style={{ margin: 0 }}>{picked.name}</h2>
              <button type="button" className="x" onClick={() => setSel(null)} aria-label="Close">
                ✕
              </button>
            </div>
            <div className="row wrap" style={{ gap: 6 }}>
              <StatusTag status={picked.status} />
              <span className="st">Today {fmtDuration(picked.todayMs, { zero: "0h" })}</span>
              {picked.demo && <span className="chip">Example</span>}
              {picked.plane.war && <span className="chip war">{picked.plane.war.period}</span>}
            </div>
            <div className="row">
              {picked.plane.model ? <PlaneThumb model={picked.plane.model} seed={picked.plane.seed} alt="" war={picked.plane.paint} /> : null}
              <div>
                <b>{picked.plane.className ?? "Empty gate"}</b>
                <div className="lbl">{picked.plane.modelName ?? "No plane yet this week"}</div>
                <div className="lbl">
                  {fmtDuration(picked.plane.hoursMs, { zero: "0h" })} this week · {fmtDuration(picked.totalMs, { zero: "0h" })} this year
                </div>
              </div>
            </div>
            {guests.includes(picked.username) ? (
              <>
                <p style={{ margin: 0, lineHeight: 1.45 }}>{incoming.some((v) => v.username === picked.username) ? "Their plane is on the way to you." : "Their plane is parked at your gate."}</p>
                <button type="button" className="btn go" onClick={() => meet(picked.username)}>
                  Meet at your gate
                </button>
              </>
            ) : (
              <button type="button" className="btn go" disabled={leaving} onClick={() => visit(picked.username)}>
                Fly to {picked.name.split(" ")[0]}
              </button>
            )}
            {msg && !msg.ok && <p className="error" style={{ margin: 0 }}>{msg.text}</p>}
          </section>
        )}
      </div>

      <div className="split">
        <section className="card wide">
          <div className="between wrap">
            <h2>Your friends</h2>
            <span className="lbl">
              {friends.filter((f) => f.status.kind === "studying").length} of {friends.length} studying now
            </span>
          </div>
          {friends.length === 0 ? (
            <div className="empty">
              <b style={{ color: "var(--ink)" }}>No friends yet</b>
              <span>Ask for their username, then send them a request.</span>
            </div>
          ) : (
            <div className="scroll-x">
              <table className="t">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Now</th>
                    <th>Plane this week</th>
                    <th style={{ textAlign: "right" }}>Today</th>
                    <th style={{ textAlign: "right" }}>Week</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {[...friends]
                    .sort((a, b) => ORDER[a.status.kind] - ORDER[b.status.kind] || b.plane.hoursMs - a.plane.hoursMs)
                    .map((f) => (
                      <tr key={f.username} className={f.username === sel ? "sel" : undefined}>
                        <td>
                          <button type="button" className="link" onClick={() => { setSel(f.username); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                            {f.name}
                          </button>
                          <div className="lbl">
                            @{f.username}
                            {f.demo && " · example"}
                          </div>
                        </td>
                        <td>
                          <StatusTag status={f.status} />
                        </td>
                        <td>
                          {f.plane.className ?? "None yet"}
                          {f.plane.war && (
                            <span className="chip war" style={{ marginLeft: 8 }}>
                              Blocus
                            </span>
                          )}
                        </td>
                        <td className="num" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <Count still value={f.todayMs} />
                        </td>
                        <td className="num" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <Count still value={f.plane.hoursMs} />
                        </td>
                        <td>
                          <div className="row" style={{ justifyContent: "flex-end" }}>
                            <button type="button" className="btn ghost sm" onClick={() => (drop === f.username ? remove(f.username, `${f.name} is no longer your friend.`) : setDrop(f.username))} style={{ borderColor: "transparent", color: drop === f.username ? "var(--danger)" : "var(--muted)" }}>
                              {drop === f.username ? "Click again to remove" : "Remove"}
                            </button>
                            <button type="button" className="btn sm" onClick={() => (guests.includes(f.username) ? meet(f.username) : visit(f.username))} disabled={!!flight || leaving}>
                              {guests.includes(f.username) ? "Meet" : "Visit"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="side col">
          <section className="card">
            <h2>Add a friend</h2>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                if (find.trim()) ask(find);
              }}
            >
              <input className="in" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Their username" aria-label="Username" autoCapitalize="none" spellCheck={false} />
              <button className="btn">Ask</button>
            </form>
            <p className="lbl" style={{ marginBottom: 0 }}>
              Your username is <b>@{username}</b>. Friends see your airport, your hours, and when and what you study, never your notes. Change it in Settings → Account.
            </p>
            {msg && (
              <p role="status" className={msg.ok ? "" : "error"} style={{ marginBottom: 0, fontSize: 13 }}>
                {msg.text}
              </p>
            )}
            {site && (
              <div className="invite-link">
                <b>Not on the site yet?</b>
                <button type="button" className="btn go" onClick={() => setCard(true)}>
                  Invite with a link
                </button>
              </div>
            )}
            {card && site && <Postcard invite={site} onClose={() => setCard(false)} />}
          </section>
          {(requests.incoming.length > 0 || requests.outgoing.length > 0) && (
            <section className="card">
              <h2>Requests</h2>
              {requests.incoming.map((r) => (
                <div key={r.username} className="between req">
                  <span>
                    <b>{r.name}</b>
                    <span className="lbl"> @{r.username}</span>
                  </span>
                  <span className="row" style={{ gap: 6 }}>
                    <button type="button" className="btn sm" onClick={() => ask(r.username)}>
                      Accept
                    </button>
                    <button type="button" className="btn ghost sm" onClick={() => remove(r.username, "Request declined.")}>
                      Decline
                    </button>
                  </span>
                </div>
              ))}
              {requests.outgoing.map((r) => (
                <div key={r.username} className="between req">
                  <span>
                    {r.name}
                    <span className="lbl"> waiting for an answer</span>
                  </span>
                  <button type="button" className="btn ghost sm" onClick={() => remove(r.username, "Request taken back.")}>
                    Cancel
                  </button>
                </div>
              ))}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
