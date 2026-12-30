"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { BASE_PATH } from "@/config/base-path";
import { AIRPORTS, airport, type Airport } from "@/lib/journey";

/** A country of public/geo/world.json: its two letters ("" without an airport), and its lands as x, y, x, y… in degrees. */
type Land = [string, number[][]];
type View = { lon: number; lat: number; /** Points per degree of latitude. */ k: number };
let world: Promise<Land[]> | null = null;
const loadWorld = () =>
  (world ??= fetch(`${BASE_PATH}/geo/world.json`).then((r) => {
    if (!r.ok) throw new Error();
    return r.json() as Promise<Land[]>;
  }).catch((e) => {
    world = null; // try again next time
    throw e;
  }));

const names = new Intl.DisplayNames(["en"], { type: "region" });
export const countryName = (code: string) => {
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
};
const MONO = "'JetBrains Mono', ui-monospace, Menlo, monospace";
const inside = (x: number, y: number, r: number[]) => {
  let on = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) on = !on;
  return on;
};
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Choose where the journey starts: a country on the map, then an airport. Or search. */
export default function AirportPicker({ value, onPick }: { value: string; onPick: (a: Airport) => void }) {
  const chosen = airport(value);
  const [lands, setLands] = useState<Land[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [country, setCountry] = useState(chosen?.country ?? "");
  const [hover, setHover] = useState("");
  const [text, setText] = useState("");
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const height = Math.round(Math.min(420, Math.max(240, width * 0.5)));

  useEffect(() => {
    loadWorld().then(setLands, () => setFailed(true));
    const el = box.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Saved from another place: show it.
  useEffect(() => {
    if (chosen) setCountry(chosen.country);
  }, [chosen]);

  const here = useMemo(() => AIRPORTS.filter((a) => a.country === country).sort((a, b) => a.city.localeCompare(b.city)), [country]);
  const counts = useMemo(() => {
    const n = new Map<string, number>();
    for (const a of AIRPORTS) n.set(a.country, (n.get(a.country) ?? 0) + 1);
    return n;
  }, []);

  /** The whole world, or the main land of one country with its airports. */
  const view = useMemo<View>(() => {
    const whole = { lon: 10, lat: 24, k: Math.max(width / 350, height / 178) };
    if (!country || !width) return whole;
    const main = lands?.find((l) => l[0] === country)?.[1][0];
    const xs: number[] = [];
    const ys: number[] = [];
    if (main) for (let i = 0; i < main.length; i += 2) xs.push(main[i]), ys.push(main[i + 1]);
    // Airports far away from the main land (islands overseas) are in the list under the map.
    const span = main ? Math.max(4, (Math.max(...xs) - Math.min(...xs)) * 0.5) : Infinity;
    const [cx, cy] = main ? [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2] : [0, 0];
    for (const a of here) if (!main || (Math.abs(a.lon - cx) < span * 1.6 && Math.abs(a.lat - cy) < span * 1.6)) xs.push(a.lon), ys.push(a.lat);
    if (!xs.length) return whole;
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const lat = (y0 + y1) / 2;
    const flat = Math.cos((lat * Math.PI) / 180);
    return { lon: (x0 + x1) / 2, lat, k: Math.min(70, (width - 70) / Math.max(0.5, (x1 - x0) * flat), (height - 50) / Math.max(0.5, y1 - y0)) };
  }, [country, lands, here, width, height]);
  /** Narrower towards the poles when one country is shown. */
  const flat = country ? Math.max(0.2, Math.cos((view.lat * Math.PI) / 180)) : 0.9;
  const X = (lon: number) => width / 2 + (lon - view.lon) * view.k * flat;
  const Y = (lat: number) => height / 2 - (lat - view.lat) * view.k;

  useEffect(() => {
    const el = canvas.current;
    if (!el || !width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = width * dpr;
    el.height = height * dpr;
    const g = el.getContext("2d")!;
    g.scale(dpr, dpr);
    g.fillStyle = "#5cb2c4";
    g.fillRect(0, 0, width, height);
    g.fillStyle = "rgba(255,255,255,.35)";
    for (let i = 0; i < (width * height) / 9000; i++) g.fillRect((i * 137.5) % width, (i * 71.3) % height, 12, 2);
    const lit = hover || country;
    const shape = (l: Land) => {
      g.beginPath();
      // Land that goes over the edge of the world comes back on the other side.
      for (const shift of country ? [0] : [0, 360, -360])
        for (const r of l[1]) {
          if (shift && !r.some((v, i) => i % 2 === 0 && Math.abs(v + shift - view.lon) < 180)) continue;
          for (let i = 0; i < r.length; i += 2) g[i ? "lineTo" : "moveTo"](X(r[i] + shift), Y(r[i + 1]));
          g.closePath();
        }
    };
    g.lineJoin = "round";
    for (const l of lands ?? []) {
      shape(l);
      g.save();
      g.translate(0, 3);
      g.fillStyle = "#3f7f8d";
      g.fill();
      g.restore();
    }
    for (const l of [...(lands ?? [])].sort((a, b) => Number(a[0] === lit && !!lit) - Number(b[0] === lit && !!lit))) {
      const on = !!lit && l[0] === lit;
      shape(l);
      g.fillStyle = on ? "#ffc845" : l[0] ? "#7cc46d" : "#a9c79f";
      g.fill();
      g.strokeStyle = on ? "#1d1d1b" : "rgba(255,255,255,.6)";
      g.lineWidth = on ? 1.6 : 0.7;
      g.stroke();
    }
    if (!country) {
      g.fillStyle = "#1d1d1b";
      for (const a of AIRPORTS) g.fillRect(X(a.lon) - 0.8, Y(a.lat) - 0.8, 1.6, 1.6);
      if (chosen) {
        g.beginPath();
        g.arc(X(chosen.lon), Y(chosen.lat), 5, 0, 7);
        g.fillStyle = "#c8372d";
        g.fill();
        g.lineWidth = 1.5;
        g.strokeStyle = "#1d1d1b";
        g.stroke();
      }
      return;
    }
    const spots = here.map((a) => ({ a, x: X(a.lon), y: Y(a.lat), on: a === chosen })).sort((p, q) => Number(q.on) - Number(p.on));
    for (const p of spots) {
      g.beginPath();
      g.arc(p.x, p.y, p.on ? 6 : 3.5, 0, 7);
      g.fillStyle = p.on ? "#c8372d" : "#fff";
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = "#1d1d1b";
      g.stroke();
    }
    // Names where there is room; the others are in the list under the map.
    const used: number[][] = [];
    g.textBaseline = "top";
    for (const p of spots) {
      const size = p.on ? 15 : 11;
      g.font = `700 ${size}px ${MONO}`;
      const w = g.measureText(p.a.code).width + 10;
      const h = size + 6;
      for (const [dx, dy] of [[9, -h / 2], [-w - 9, -h / 2], [-w / 2, -h - 8], [-w / 2, 9], [8, 3], [8, -h - 3], [-w - 8, 3], [-w - 8, -h - 3]]) {
        const [x, y] = [p.x + dx, p.y + dy];
        if (x < 3 || y < 3 || x + w > width - 3 || y + h > height - 3) continue;
        // The chosen one always gets its name.
        if (!p.on && used.some((u) => x < u[0] + u[2] + 3 && u[0] < x + w + 3 && y < u[1] + u[3] + 3 && u[1] < y + h + 3)) continue;
        if (!p.on && spots.some((o) => o !== p && o.x > x - 5 && o.x < x + w + 5 && o.y > y - 5 && o.y < y + h + 5)) continue;
        used.push([x, y, w, h]);
        g.fillStyle = "#1d1d1b";
        g.fillRect(x - 1.5, y - 1.5, w + 3, h + 3);
        g.fillStyle = p.on ? "#c8372d" : "#fff";
        g.fillRect(x, y, w, h);
        g.fillStyle = p.on ? "#fff" : "#1d1d1b";
        g.fillText(p.a.code, x + 5, y + 3.5);
        break;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lands, width, height, view, country, hover, chosen, here]);

  const at = (e: React.MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const countryAt = (px: number, py: number) => {
    const lon = view.lon + (px - width / 2) / view.k / flat;
    const lat = view.lat - (py - height / 2) / view.k;
    return lands?.find((l) => l[0] && l[1].some((r) => [0, 360, -360].some((s) => inside(lon + s, lat, r))))?.[0] ?? "";
  };
  const nearest = (px: number, py: number) => {
    let hit: { a: Airport; d: number } | null = null;
    for (const a of country ? here : AIRPORTS) {
      const d = Math.hypot(X(a.lon) - px, Y(a.lat) - py);
      if (d < (country ? 18 : 12) && (!hit || d < hit.d)) hit = { a, d };
    }
    return hit?.a ?? null;
  };
  const click = (e: React.MouseEvent) => {
    const [x, y] = at(e);
    const near = nearest(x, y);
    if (country && near) return onPick(near);
    // On the world, an airport on a small island stands for its country.
    const c = countryAt(x, y) || near?.country || "";
    if (c) setCountry(c);
    setHover("");
  };
  const move = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    const [x, y] = at(e);
    const c = countryAt(x, y);
    setHover(c === country ? "" : c);
    canvas.current!.style.cursor = c || nearest(x, y) ? "pointer" : "default";
  };

  const q = plain(text.trim());
  const found = useMemo(() => {
    if (!q) return [];
    const rank = (a: Airport) => (plain(a.code) === q ? 0 : plain(a.city).startsWith(q) ? 1 : plain(a.code).startsWith(q) ? 2 : plain(countryName(a.country)).startsWith(q) ? 3 : plain(a.city).includes(q) ? 4 : 9);
    return AIRPORTS.map((a) => ({ a, r: rank(a) })).filter((x) => x.r < 9).sort((x, y) => x.r - y.r || x.a.city.localeCompare(y.a.city)).slice(0, 12).map((x) => x.a);
  }, [q]);
  const pick = (a: Airport) => {
    setText("");
    setCountry(a.country);
    onPick(a);
  };
  const button = (a: Airport) => (
    <button key={a.code} type="button" className={`pill${a === chosen ? " on" : ""}`} aria-pressed={a === chosen} onClick={() => pick(a)}>
      <b className="num">{a.code}</b> {a.city}
      {q ? `, ${countryName(a.country)}` : ""}
    </button>
  );

  return (
    <div className="picker">
      <div className="row wrap">
        <input className="in" type="search" style={{ flex: "1 1 220px", width: "auto" }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search a city, a country or a code" aria-label="Search an airport" />
        {country && (
          <button type="button" className="btn ghost" onClick={() => setCountry("")}>
            Whole world
          </button>
        )}
      </div>
      {q && (
        <div className="pills" aria-label="Airports found">
          {found.length ? found.map(button) : <span className="lbl">No airport found. Try a bigger city nearby.</span>}
        </div>
      )}
      <div className="picker-map" ref={box} style={{ height: height + 4 }}>
        <canvas ref={canvas} style={{ width: "100%", height }} role="img" aria-label={country ? `Map of ${countryName(country)} with ${here.length} airports. They are also in the list below.` : "Map of the world. Click a country, or use the search."} onClick={click} onPointerMove={move} onPointerLeave={() => setHover("")} />
        {!lands && <span className="picker-note">{failed ? "The map could not be loaded. The search still works." : "Loading the map…"}</span>}
        {lands && (hover || country) && (
          <span className="picker-note">
            {countryName(hover || country)} · {counts.get(hover || country) ?? 0} {counts.get(hover || country) === 1 ? "airport" : "airports"}
          </span>
        )}
        {lands && !hover && !country && <span className="picker-note">Choose a country</span>}
      </div>
      {!q && country && <div className="pills picker-list">{here.map(button)}</div>}
    </div>
  );
}
