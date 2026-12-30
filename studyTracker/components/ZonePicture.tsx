"use client";
import { useEffect, useRef } from "react";
import type { ZoneState } from "@/lib/friends-zone";
import { guestOf, zonePicture } from "@/lib/zone-scene";

/** A still picture of the friends' zone as it is now, filling its box. */
export default function ZonePicture({ state, night, zoom = 1 }: { state: ZoneState | null; night: boolean; zoom?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const json = JSON.stringify(state && [state.gates, state.members.filter((m) => m.arrived).map((m) => ({ username: m.username, plane: m.plane, gate: m.gate }))]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = (canvas.width = Math.round(canvas.clientWidth * dpr));
    const H = (canvas.height = Math.round(canvas.clientHeight * dpr));
    const [gates, list] = JSON.parse(json) ?? [4, []];
    const K = 6;
    const { canvas: pic, ox, oy, z } = zonePicture(gates, night ? "camp" : "terminal", K, list.map((m: Parameters<typeof guestOf>[0] & { gate: number }) => guestOf(m, m.gate)));
    // The gates fill the picture.
    const f = (Math.max(W / (2.83 * (z.nose + 24)), H / (1.42 * (z.nose + 24))) / K) * zoom;
    const c = canvas.getContext("2d")!;
    c.imageSmoothingQuality = "high";
    c.drawImage(pic, W / 2 - ox * f, H * 0.56 - oy * f, pic.width * f, pic.height * f);
  }, [json, night, zoom]);
  return <canvas ref={ref} className={`zone-picture${night ? " night" : ""}`} aria-hidden="true" />;
}
