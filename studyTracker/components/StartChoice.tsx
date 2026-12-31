"use client";
import { useEffect, useRef, useState } from "react";
import Dialog from "./Dialog";
import ZonePicture from "./ZonePicture";
import { useNight } from "./useNight";
import { api } from "@/lib/client";
import { renderHangar } from "@/lib/hangar";
import PrivateFlight from "./PrivateFlight";
import Padlock from "./Padlock";
import type { Places } from "@/app/api/zone/route";
import type { Job } from "@/lib/job";

const KEY = "airport.zone.job";
/** Remember the course and activity during the flight to the zone. */
export function keepZoneJob(job: Job | null) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(job));
  } catch {
    /* private mode: the session starts without them */
  }
}
export function takeZoneJob(): Job | null {
  try {
    const job = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    sessionStorage.removeItem(KEY);
    return job;
  } catch {
    return null;
  }
}

const GUESTS = "airport.zone.guests";
/** Remember who gets a seat until my plane takes off to the new private island. */
export function keepGuests(names: string[], name: string | null) {
  try {
    sessionStorage.setItem(GUESTS, JSON.stringify({ guests: names, name }));
  } catch {
    /* private mode: invite them on the island */
  }
}
export function takeGuests(): { guests?: string[]; /** The island stays, under this name. */ name?: string | null } {
  try {
    const names = JSON.parse(sessionStorage.getItem(GUESTS) ?? "{}");
    sessionStorage.removeItem(GUESTS);
    return names;
  } catch {
    return {};
  }
}

/** "Tom", "Tom and Emma", "Tom, Emma and 2 more". */
export const nameList = (names: string[]) => (names.length <= 1 ? names.join("") : names.length <= 3 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`);

function HangarPicture() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) renderHangar(ref.current, { status: "building", model: "atr", size: 1, parts: 7, pieceFrac: 0.4, ready: null, seed: "2026-12-22", panel: null }, 2, 1);
  }, []);
  return <canvas ref={ref} className="hangar-picture" aria-hidden="true" />;
}

/** Start session: alone in the hangar, with friends at their zone, or on a private island. `onPrivate`: with these guests to a new one, or (null) back to the one where I am. `onIsland`: to one that stays. */
export default function StartChoice({ onAlone, onFriends, onPrivate, onIsland, onClose }: { onAlone: () => void; onFriends: () => void; onPrivate: (guests: string[] | null, name?: string | null) => void; onIsland: (island: number) => void; onClose: () => void }) {
  const { night } = useNight();
  const [places, setPlaces] = useState<Places | null>(null);
  /** Giving the seats of a private flight. */
  const [seats, setSeats] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    api<Places>("/api/zone?places=1")
      .then(setPlaces)
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);
  if (seats) return <PrivateFlight onFly={onPrivate} onBack={() => setSeats(false)} onClose={onClose} />;
  const zone = places?.zone ?? null;
  const mine = places?.islands.find((i) => i.joined && !i.name) ?? null;
  const kept = places?.islands.filter((i) => i.name) ?? [];
  const mates = mine?.members.filter((m) => !m.me).map((m) => m.name.split(" ")[0]) ?? [];
  const there = zone?.members.filter((m) => !m.me).map((m) => m.name.split(" ")[0]) ?? [];
  return (
    <Dialog label="Where do you want to study?" className="where" onClose={onClose}>
      <h2>Where do you want to study?</h2>
      <div className="where-cards">
        <button type="button" onClick={onAlone}>
          <HangarPicture />
          <span>
            <b>Hangar</b>
            Alone. Build your plane.
          </span>
        </button>
        <button type="button" onClick={onFriends}>
          {ready ? <ZonePicture state={zone} night={night} zoom={0.82} /> : <span className={`zone-picture${night ? " night" : ""}`} />}
          <span>
            <b>{night ? "Campfire" : "Friends' zone"}</b>
            {there.length ? `${nameList(there)} ${there.length === 1 ? "is" : "are"} there.` : "Nobody is there yet. Your friends can join you."}
          </span>
        </button>
        <button type="button" className="private" disabled={!ready} onClick={() => (mine ? onPrivate(null) : setSeats(true))}>
          {ready ? <ZonePicture state={mine} night={night} zoom={0.82} /> : <span className={`zone-picture${night ? " night" : ""}`} />}
          <span>
            <b>
              <Padlock />
              Private island
            </b>
            {mine ? (mates.length ? `You are there with ${nameList(mates)}.` : "You are there alone.") : "Only the friends you invite can see it."}
          </span>
        </button>
      </div>
      {kept.length > 0 && (
        <div className="where-kept">
          <span className="pass-lbl">Islands that stay</span>
          <div>
            {kept.map((i) => {
              const here = i.members.filter((m) => !m.me).map((m) => m.name.split(" ")[0]);
              return (
                <button key={i.island} type="button" onClick={() => onIsland(i.island!)}>
                  <b>
                    <Padlock />
                    {i.name}
                  </b>
                  <span className="lbl">{here.length ? `${nameList(here)} ${here.length === 1 ? "is" : "are"} there.` : i.joined ? "You are there alone." : i.invitedBy ? `${i.invitedBy} invites you.` : "Nobody is there now."}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Dialog>
  );
}
