"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ZoneMember, ZoneState } from "@/lib/friends-zone";
import type { GatePlane } from "@/lib/social";
import { Iso, type RGB } from "@/lib/iso";
import { BOARD_ROWS, drawAtHome, drawBoard, drawPeople, drawRoom, drawSea, loungeCamera, overHead, type BoardRow, type Sitter } from "@/lib/lounge-scene";
import { cssAt } from "@/lib/people-colors";
import { endOf, fmtLeft } from "@/lib/rest";
import { guestOf } from "@/lib/zone-scene";
import { Wave } from "./VoiceProvider";
import type { Speaks } from "./ZoneCanvas";

const SKIN: RGB[] = [[240, 192, 150], [198, 146, 104], [130, 84, 58], [226, 172, 130]];
const sitter = (m: Pick<ZoneMember, "username" | "plane" | "gate">): Sitter => {
  const g = guestOf(m, m.gate);
  return { gate: m.gate, shirt: g.shirt!, hair: g.hair!, skin: SKIN[[...m.username].reduce((a, c) => a + c.charCodeAt(0), 0) % SKIN.length] };
};
/** Everybody who is in the lounge now. */
export const resting = (state: ZoneState | null) => state?.members.filter((m) => m.arrived && m.rest) ?? [];
const first = (m: ZoneMember) => m.name.split(" ")[0];

/** The rows of the board, the next to leave on top. When there are too many, mine is always one of them. */
function boardOf(members: ZoneMember[], now: number): BoardRow[] {
  const list = [...members].sort((a, b) => a.rest!.until - b.rest!.until);
  const shown = list.slice(0, BOARD_ROWS);
  const me = list.find((m) => m.me);
  if (me && !shown.includes(me)) shown[BOARD_ROWS - 1] = me;
  return shown.map((m) => {
    const left = endOf(m.rest!) - now;
    return { name: first(m).toUpperCase().slice(0, 9), time: fmtLeft(left), boarding: left <= 0 };
  });
}

/** The lounge, live: who is on a break, and the departure board with their time. */
export default function LoungeCanvas({ state, night, side, says, speaks }: { /** Pixels on the right that the open radio covers. */ side: number; state: ZoneState; night: boolean; says: Map<string, { id: number; text: string }>; speaks: Speaks | null }) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [now, setNow] = useState(() => Date.now());
  /** The room and the furniture with the people, drawn once. */
  const layers = useRef<{ back: HTMLCanvasElement; front: HTMLCanvasElement; s: Iso } | null>(null);
  const people = resting(state);

  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    // The board uses the font of the page: draw again when it has loaded.
    document.fonts?.load('700 20px "JetBrains Mono"').then(() => setNow(Date.now()), () => {});
    return () => clearInterval(id);
  }, []);

  const cam = useMemo(() => loungeCamera(size.w - side, size.h, size.w < 760 ? 120 : 76, 90), [size, side]);
  const json = JSON.stringify(people.map(sitter));
  useEffect(() => {
    if (!size.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const make = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(size.w * dpr);
      canvas.height = Math.round(size.h * dpr);
      return { canvas, s: new Iso(canvas.getContext("2d")!, cam.ox * dpr, cam.oy * dpr, cam.k * dpr) };
    };
    const back = make();
    drawSea(back.s.ctx, back.canvas.width, back.canvas.height, night, dpr);
    drawRoom(back.s, night);
    const front = make();
    drawPeople(front.s, JSON.parse(json));
    layers.current = { back: back.canvas, front: front.canvas, s: back.s };
    ref.current!.width = back.canvas.width;
    ref.current!.height = back.canvas.height;
    setNow(Date.now());
  }, [size, cam, json, night]);

  const board = JSON.stringify(boardOf(people, now));
  useEffect(() => {
    const l = layers.current;
    if (!l) return;
    const c = ref.current!.getContext("2d")!;
    c.drawImage(l.back, 0, 0);
    drawBoard(l.s.like(c), JSON.parse(board));
    c.drawImage(l.front, 0, 0);
  }, [board, now, size, json, night]);

  const at = new Iso(null as unknown as CanvasRenderingContext2D, cam.ox, cam.oy, cam.k);
  return (
    <div ref={box} className="zone-canvas">
      <canvas ref={ref} role="img" aria-label={`The lounge: ${people.map((m) => (m.me ? "you" : first(m))).join(", ")}`} />
      {size.w > 0 &&
        people.map((m) => {
          const [x, y] = overHead(at, m.gate);
          const left = endOf(m.rest!) - now;
          const said = says.get(m.username);
          return (
            <div key={m.username} className="zone-plate" style={{ opacity: 1, transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)` }}>
              {speaks?.username === m.username && (
                <span className={`speaks${speaks.live ? " live" : ""}`}>
                  {speaks.live && "●"}
                  <Wave peaks={speaks.peaks} part={speaks.part} />
                </span>
              )}
              {said && (
                <span key={said.id} className="bubble" style={{ borderColor: cssAt(m.gate) }}>
                  {said.text}
                </span>
              )}
              <span className="plate">
                <b style={{ background: cssAt(m.gate) }}>{m.me ? "You" : first(m)}</b>
                <span className="st">{left > 0 ? fmtLeft(left) : "Boarding"}</span>
              </span>
            </div>
          );
        })}
    </div>
  );
}

function Picture({ draw, id }: { draw: (c: CanvasRenderingContext2D, w: number, h: number, dpr: number) => void; id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const how = useRef(draw);
  how.current = draw;
  useEffect(() => {
    const canvas = ref.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    how.current(canvas.getContext("2d")!, canvas.width, canvas.height, dpr);
  }, [id]);
  return <canvas ref={ref} className="zone-picture" aria-hidden="true" />;
}

/** A small still picture of the lounge as it is now. */
export function LoungePicture({ state, night }: { state: ZoneState; night: boolean }) {
  const people = resting(state);
  return (
    <Picture
      id={`${night}${people.map((m) => m.username)}`}
      draw={(c, w, h, dpr) => {
        drawSea(c, w, h, night, dpr);
        const { k, ox, oy } = loungeCamera(w, h, 4 * dpr, 0);
        const s = new Iso(c, ox, oy, k);
        drawRoom(s, night);
        drawBoard(s, boardOf(people, Date.now()));
        drawPeople(s, people.map(sitter));
      }}
    />
  );
}

/** My plane back at my own airport. */
export function HomePicture({ plane, night }: { plane: GatePlane; night: boolean }) {
  return <Picture id={`${night}${plane.model}${plane.seed}`} draw={(c, w, h, dpr) => drawAtHome(c, w, h, plane, night, dpr)} />;
}
