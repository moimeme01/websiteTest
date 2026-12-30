"use client";
import { useEffect, useRef, useState } from "react";
import Dialog from "./Dialog";
import ZonePicture from "./ZonePicture";
import { useNight } from "./useNight";
import { api } from "@/lib/client";
import { renderHangar } from "@/lib/hangar";
import type { ZoneState } from "@/lib/friends-zone";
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

/** "Tom", "Tom and Emma", "Tom, Emma and 2 more". */
export const nameList = (names: string[]) => (names.length <= 1 ? names.join("") : names.length <= 3 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`);

function HangarPicture() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) renderHangar(ref.current, { status: "building", model: "atr", size: 1, parts: 7, pieceFrac: 0.4, ready: null, seed: "2026-12-22", panel: null }, 2, 1);
  }, []);
  return <canvas ref={ref} className="hangar-picture" aria-hidden="true" />;
}

/** Start session: alone in the hangar, or with friends at their zone. */
export default function StartChoice({ onAlone, onFriends, onClose }: { onAlone: () => void; onFriends: () => void; onClose: () => void }) {
  const { night } = useNight();
  const [zone, setZone] = useState<ZoneState | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    api<ZoneState>("/api/zone")
      .then(setZone)
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);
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
      </div>
    </Dialog>
  );
}
