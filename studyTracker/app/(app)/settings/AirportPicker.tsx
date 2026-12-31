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

/** The closest zoom, in points per degree. */
const MAX_K = 160;
const near01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Choose where the journey starts: a country on the map, then an airport. Or
 * zoom in until the airports have their names, and click one. Or search.
 */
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
  /** Where I zoomed or moved to. Null: the whole world, or the chosen country. */
  const [pan, setPan] = useState<View | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  /** The last press moved the map: it is not a click. */
  const moved = useRef(false);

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
  const whole = useMemo<View>(() => ({ lon: 10, lat: 24, k: Math.max(width / 350, height / 178) || 1 }), [width, height]);
  const base = useMemo<View>(() => {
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
  }, [country, lands, here, width, height, whole]);
  const view = pan ?? base;
  /** Near enough for the names of the airports. */
  const close = pan ? pan.k >= whole.k * 3.2 : !!country;
  /** Narrower towards the poles, the more the closer the map is. */
  const flatOf = (v: View) => {
    const c = Math.max(0.2, Math.cos((v.lat * Math.PI) / 180));
    return v === base && country ? c : 0.9 + (c - 0.9) * near01(Math.log(v.k / whole.k) / Math.log(3));
  };
  const flat = flatOf(view);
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
    const alone = !!country && !pan;
    const shape = (l: Land) => {
      g.beginPath();
      // Land that goes over the edge of the world comes back on the other side.
      for (const shift of alone ? [0] : [0, 360, -360])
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
    if (!close) {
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
    const seen = pan ? AIRPORTS.filter((a) => X(a.lon) > -9 && X(a.lon) < width + 9 && Y(a.lat) > -9 && Y(a.lat) < height + 9) : here;
    const spots = seen.map((a) => ({ a, x: X(a.lon), y: Y(a.lat), on: a === chosen })).sort((p, q) => Number(q.on) - Number(p.on));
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
        // The zoom buttons stay free.
        if (x + w > width - 54 && y < 132) continue;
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
  }, [lands, width, height, view, close, country, hover, chosen, here]);

  /* ---- Zoom and move ---- */
  /** Never past the edges of the world, never smaller than it. */
  const limit = (v: View): View | null => {
    const k = Math.min(MAX_K, v.k);
    if (k <= whole.k * 1.01 && !country) return null;
    const n = { ...v, k: Math.max(whole.k, k) };
    const [w, h] = [Math.max(0, 175 - width / 2 / n.k / flatOf(n)), Math.max(0, 89 - height / 2 / n.k)];
    return { k: n.k, lon: Math.max(whole.lon - w, Math.min(whole.lon + w, n.lon)), lat: Math.max(whole.lat - h, Math.min(whole.lat + h, n.lat)) };
  };
  /** `f` times closer; the point (px, py) of the map stays where it is. */
  const zoomed = (v: View, f: number, px = width / 2, py = height / 2) => {
    const k = Math.max(whole.k, Math.min(MAX_K, v.k * f));
    const [lon, lat] = [v.lon + (px - width / 2) / v.k / flatOf(v), v.lat - (py - height / 2) / v.k];
    const n = { k, lat: lat + (py - height / 2) / k, lon: 0 };
    return limit({ ...n, lon: lon - (px - width / 2) / k / flatOf(n) });
  };
  const run = useRef(0);
  const rest = () => cancelAnimationFrame(run.current);
  useEffect(() => rest, []);
  /** A button: glide there. */
  const zoomBy = (f: number) => {
    rest();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setPan(zoomed(view, f));
    const from = view;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = near01((now - t0) / 220);
      setPan(zoomed(from, Math.pow(f, t * (2 - t))));
      if (t < 1) run.current = requestAnimationFrame(step);
    };
    run.current = requestAnimationFrame(step);
  };
  const seeAll = () => {
    rest();
    setPan(null);
    setCountry("");
  };
  const byWheel = useRef((_: WheelEvent) => {});
  byWheel.current = (e) => {
    if (!e.ctrlKey && !e.metaKey) return; // plain scrolling still scrolls the page
    e.preventDefault();
    rest();
    const r = canvas.current!.getBoundingClientRect();
    setPan(zoomed(view, Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top));
  };
  useEffect(() => {
    const el = canvas.current!;
    const on = (e: WheelEvent) => byWheel.current(e);
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);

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
    for (const a of country && !pan ? here : AIRPORTS) {
      const d = Math.hypot(X(a.lon) - px, Y(a.lat) - py);
      if (d < (close ? 18 : 12) && (!hit || d < hit.d)) hit = { a, d };
    }
    return hit?.a ?? null;
  };
  const click = (e: React.MouseEvent) => {
    if (moved.current) return;
    const [x, y] = at(e);
    const near = nearest(x, y);
    if (close && near) return onPick(near);
    // On the world, an airport on a small island stands for its country.
    const c = countryAt(x, y) || near?.country || "";
    if (c) {
      setCountry(c);
      // Close already: the map stays, the list under it changes.
      if (!close) setPan(null);
    }
    setHover("");
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (!fingers.current.size) moved.current = false;
    const [x, y] = at(e);
    fingers.current.set(e.pointerId, { x, y });
  };
  const up = (e: React.PointerEvent) => void fingers.current.delete(e.pointerId);
  const move = (e: React.PointerEvent) => {
    const [x, y] = at(e);
    const was = fingers.current.get(e.pointerId);
    if (was) {
      const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
      if (!moved.current && !other && Math.hypot(x - was.x, y - was.y) < 5) return;
      if (!moved.current) rest();
      moved.current = true;
      setHover("");
      canvas.current!.setPointerCapture(e.pointerId);
      fingers.current.set(e.pointerId, { x, y });
      setPan((p) => {
        const v = p ?? base;
        // Two fingers: their distance zooms.
        if (other) return zoomed(v, Math.hypot(x - other.x, y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)), (x + other.x) / 2, (y + other.y) / 2);
        return limit({ ...v, lon: v.lon - (x - was.x) / v.k / flatOf(v), lat: v.lat + (y - was.y) / v.k });
      });
      canvas.current!.style.cursor = "grabbing";
      return;
    }
    if (e.pointerType === "touch") return;
    const c = countryAt(x, y);
    setHover(c === country ? "" : c);
    canvas.current!.style.cursor = (close ? nearest(x, y) : c || nearest(x, y)) ? "pointer" : pan ? "grab" : c ? "pointer" : "default";
  };

  const q = plain(text.trim());
  const found = useMemo(() => {
    if (!q) return [];
    const rank = (a: Airport) => (plain(a.code) === q ? 0 : plain(a.city).startsWith(q) ? 1 : plain(a.code).startsWith(q) ? 2 : plain(countryName(a.country)).startsWith(q) ? 3 : plain(a.city).includes(q) ? 4 : 9);
    return AIRPORTS.map((a) => ({ a, r: rank(a) })).filter((x) => x.r < 9).sort((x, y) => x.r - y.r || x.a.city.localeCompare(y.a.city)).slice(0, 12).map((x) => x.a);
  }, [q]);
  const pick = (a: Airport) => {
    setText("");
    rest();
    setPan(null);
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
          <button type="button" className="btn ghost" onClick={seeAll}>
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
        <canvas ref={canvas} style={{ width: "100%", height, touchAction: pan ? "none" : "pan-y" }} role="img" aria-label={country ? `Map of ${countryName(country)} with ${here.length} airports. They are also in the list below.` : "Map of the world. Click a country, or use the search."} onClick={click} onPointerDown={down} onPointerUp={up} onPointerCancel={up} onPointerMove={move} onPointerLeave={() => setHover("")} />
        {!lands && <span className="picker-note">{failed ? "The map could not be loaded. The search still works." : "Loading the map…"}</span>}
        {lands && (hover || country) && (
          <span className="picker-note">
            {countryName(hover || country)} · {counts.get(hover || country) ?? 0} {counts.get(hover || country) === 1 ? "airport" : "airports"}
          </span>
        )}
        {lands && !hover && !country && <span className="picker-note">{close ? "Choose an airport" : "Choose a country, or zoom in"}</span>}
        <div className="zoom-ctl">
          <button type="button" onClick={() => zoomBy(1.8)} disabled={view.k >= MAX_K} aria-label="Zoom in" title="Zoom in">
            +
          </button>
          <button type="button" onClick={() => zoomBy(1 / 1.8)} disabled={view.k <= whole.k * 1.01} aria-label="Zoom out" title="Zoom out">
            −
          </button>
          <button type="button" onClick={seeAll} disabled={!country && !pan} aria-label="See the whole world" title="See the whole world">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" />
            </svg>
          </button>
        </div>
      </div>
      {!q && country && <div className="pills picker-list">{here.map(button)}</div>}
    </div>
  );
}
