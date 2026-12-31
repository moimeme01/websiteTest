"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Dialog from "./Dialog";
import PaintStage, { sideAt } from "./PaintStage";
import PlaneThumb from "./PlaneThumb";
import { api } from "@/lib/client";
import { drawSticker, loadFonts, toPixels } from "@/lib/skin";
import { FINISHES, FONTS, lookOf, MAX_STICKERS, MIXES, NAME_MAX, PARTS, PATTERNS, planeName, seedOf, stickerText, STRIPES, TEXT_MAX, type Fill, type OwnPaint, type Paint, type Part, type Sticker } from "@/lib/paint";
import { STICKERS, stickerArt, type Art } from "@/config/stickers";
import { WORLD_AIRLINES } from "@/config/world-airlines";

const POTS: [string, string][] = [
  ["#fafaf7", "White"], ["#c9ccd1", "Silver"], ["#8a9099", "Grey"], ["#1d1d1b", "Black"], ["#7a4a2b", "Brown"], ["#e9d8b4", "Sand"],
  ["#c8372d", "Red"], ["#ff5a1f", "Bright orange"], ["#f08a24", "Orange"], ["#f4c430", "Yellow"], ["#c6e04a", "Lime"], ["#2f8f5b", "Green"],
  ["#3fb8a0", "Turquoise"], ["#58a6e0", "Light blue"], ["#1f4e9c", "Blue"], ["#1a2456", "Navy"], ["#7a2f8f", "Purple"], ["#e0408a", "Pink"],
];
/** For "Surprise me": colours that go together (body, second, tail, third, light). */
const SETS = [
  ["#ff5a1f", "#7a1fa0", "#f4c430", "#1d1d1b", "#ffffff"],
  ["#fafaf7", "#58a6e0", "#1f4e9c", "#f4c430", "#ffffff"],
  ["#1d1d1b", "#4a4f5a", "#c8372d", "#f08a24", "#fafaf7"],
  ["#1a2456", "#7a2f8f", "#e0408a", "#3fb8a0", "#ffffff"],
  ["#3fb8a0", "#c6e04a", "#1f4e9c", "#fafaf7", "#ffffff"],
  ["#e9d8b4", "#f08a24", "#7a4a2b", "#c8372d", "#fafaf7"],
  ["#e0408a", "#f4c430", "#7a2f8f", "#fafaf7", "#ffffff"],
  ["#2f8f5b", "#1d4a35", "#f4c430", "#e9d8b4", "#ffffff"],
  ["#58a6e0", "#fafaf7", "#ff5a1f", "#1a2456", "#ffffff"],
  ["#c9ccd1", "#58a6e0", "#1d1d1b", "#c8372d", "#ffffff"],
];
const FIRST: OwnPaint = {
  name: "",
  title: { c: "#1f4e9c", f: 1 },
  finish: "gloss",
  body: { c: "#fafaf7" },
  belly: { c: "#3fb8a0" },
  tail: { c: "#1f4e9c", c2: "#3fb8a0", m: "up" },
  wings: { c: "#d3d6d9" },
  engines: { c: "#1f4e9c" },
  stripe: { id: "swoosh", c: "#1f4e9c", c2: "#f4c430" },
  pattern: { id: "none", c: "#1d1d1b", size: 1, strong: 0.8, on: ["body"], fade: true },
  stickers: [{ a: "star", p: "tail", x: 0.46, y: 0.5, s: 0.5, r: 0, c: stickerArt("star")!.colors, e: 0, m: "both" }],
};
const PART_NAMES: Record<Part, string> = { body: "Body", belly: "Belly", tail: "Tail", wings: "Wings", engines: "Engines" };
const MIX_NAMES = { along: "Front to back", up: "Bottom to top", slant: "Slanted" };
const TRY: [string, string][] = [["cub", "Small propeller plane"], ["atr", "Regional propeller plane"], ["a320", "Airliner"], ["747-400", "Jumbo jet"], ["a380", "Double-decker"]];
const TABS = ["Airlines", "Colours", "Pattern", "Stripes", "Stickers", "Name"] as const;
const GROUPS: [Art["group"], string][] = [["logo", "Logos"], ["fun", "Pictures"], ["shape", "Shapes"]];
const big = (v: string) => v[0].toUpperCase() + v.slice(1);
const css = (f: Fill) => (f.c2 ? `linear-gradient(90deg, ${f.c}, ${f.c2})` : f.c);

function StickerPicture({ sticker }: { sticker: Pick<Sticker, "a" | "c" | "e" | "t" | "f"> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(sticker);
  useEffect(() => {
    const draw = () => {
      const g = ref.current?.getContext("2d");
      if (!g) return;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, 36, 36);
      g.translate(18, 18);
      const s = JSON.parse(key) as Sticker;
      const q = s.a === "text" ? Math.min(0.3, 1 / Math.max(1, (s.t ?? "").length)) : 0.32;
      g.scale(q, q);
      drawSticker(g, s);
      g.setTransform(1, 0, 0, 1, 0, 0);
      toPixels(g, 36, 36);
    };
    draw();
    if (key.includes('"text"')) void loadFonts().then(draw);
  }, [key]);
  return <canvas ref={ref} width={36} height={36} aria-hidden="true" />;
}

function Colour({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  const custom = !POTS.some(([c]) => c === value);
  return (
    <div className="paint-pots" role="group" aria-label={label}>
      {POTS.map(([c, name]) => (
        <button key={c} type="button" aria-label={name} title={name} aria-pressed={value === c} style={{ background: c }} onClick={() => onChange(c)} />
      ))}
      <label className={`any${custom ? " on" : ""}`} title="Any colour" style={custom ? { background: value } : undefined}>
        <input type="color" aria-label={`${label}: any colour`} value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  );
}
function Choice<T extends string | number>({ label, all, value, name, onChange }: { label: string; all: readonly T[]; value: T; name?: (v: T) => string; onChange: (v: T) => void }) {
  return (
    <div className="field" role="group" aria-label={label}>
      {label}
      <div className="paint-chips">
        {all.map((v) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
            {name ? name(v) : big(String(v))}
          </button>
        ))}
      </div>
    </div>
  );
}
function Slider({ label, min, max, step, value, unit, onChange }: { label: string; min: number; max: number; step: number; value: number; unit?: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label className="paint-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <b className="num">{unit ? unit(value) : value}</b>
    </label>
  );
}
const percent = (v: number) => `${Math.round(v * 100)}%`;

type State = { airline: string | null; own: OwnPaint; selected: number };

/**
 * The paint shop. Start from one of the 20 biggest airlines or from the last design,
 * then change everything: colours and mixes, finish, pattern, stripes, stickers, name.
 */
export default function PaintShop({ paint, model, note, onClose }: { paint: Paint | null; /** The plane to try it on. */ model: string | null; /** Why the plane at the gate does not change now. */ note?: string | null; onClose: () => void }) {
  const router = useRouter();
  const [{ list, at }, setHistory] = useState<{ list: State[]; at: number }>(() => ({ list: [{ airline: paint && "airline" in paint ? paint.airline : null, own: paint ? lookOf(paint) : FIRST, selected: -1 }], at: 0 }));
  const { airline, own, selected } = list[at];
  const last = useRef({ what: "", when: 0 });
  const [tab, setTab] = useState<(typeof TABS)[number]>(paint && !("airline" in paint) ? "Colours" : "Airlines");
  const [part, setPart] = useState<Part>("body");
  const [ang, setAng] = useState(-0.2 * Math.PI);
  const [plane, setPlane] = useState(model ?? "a320");
  const [ink, setInk] = useState(0);
  const [swap, setSwap] = useState(false);
  const [words, setWords] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = at > 0;

  /** A new step. Small steps of the same kind that follow each other quickly are one step for "Undo". */
  const go = (next: Partial<State>, what: string) => {
    const t = Date.now();
    const same = last.current.what === what && t - last.current.when < 900;
    last.current = { what, when: t };
    setHistory((h) => {
      const state = { ...h.list[h.at], ...next };
      if (same && h.at > 0) return { list: [...h.list.slice(0, h.at), state], at: h.at };
      const list = [...h.list.slice(0, h.at + 1), state].slice(-80);
      return { list, at: list.length - 1 };
    });
  };
  const jump = (by: number) => {
    last.current.what = "";
    setHistory((h) => ({ ...h, at: Math.min(h.list.length - 1, Math.max(0, h.at + by)) }));
  };
  const edit = (change: Partial<OwnPaint>, what: string) => go({ airline: null, own: { ...own, ...change } }, what);
  const fill = (change: Partial<Fill>) => edit({ [part]: { ...own[part], ...change } }, `fill ${part} ${Object.keys(change)}`);
  /** Selecting is not a step. */
  const select = (i: number) => {
    setHistory((h) => ({ ...h, list: h.list.map((s, j) => (j === h.at ? { ...s, selected: i } : s)) }));
    setInk(0);
    setSwap(false);
    if (i >= 0) setTab("Stickers");
    const q = own.stickers[i];
    if (q && q.m !== "both" && (q.m === "left") !== sideAt(ang) > 0) setAng(q.m === "left" ? -0.2 * Math.PI : 0.7 * Math.PI);
  };
  const stick = (i: number, change: Partial<Sticker>) => edit({ stickers: own.stickers.map((s, j) => (j === i ? { ...s, ...change } : s)) }, `sticker ${i} ${Object.keys(change)}`);
  const sticker = own.stickers[selected];
  const [where, setWhere] = useState<Sticker["p"]>("body");
  const add = (a: string, t?: string) => {
    const art = stickerArt(a);
    if (swap && sticker && art) {
      stick(selected, { a, c: art.colors, t: undefined, f: undefined });
      setSwap(false);
      return;
    }
    // Not all on the same spot.
    const n = own.stickers.filter((s) => s.p === where).length;
    const q: Sticker = { a, p: where, x: where === "body" ? 0.62 - ((n * 0.13) % 0.5) : where === "wings" ? 0.45 : 0.46, y: where === "body" ? 0.52 : 0.5, s: where === "body" ? 0.4 : 0.5, r: 0, c: art ? art.colors : ["#ffffff"], e: art ? 0 : 2, m: "both", ...(t ? { t, f: 1 } : {}) };
    go({ airline: null, own: { ...own, stickers: [...own.stickers, q] }, selected: own.stickers.length }, "");
    setInk(0);
  };
  const order = (by: number) => {
    const to = selected + by;
    if (to < 0 || to >= own.stickers.length) return;
    const all = [...own.stickers];
    [all[selected], all[to]] = [all[to], all[selected]];
    go({ airline: null, own: { ...own, stickers: all }, selected: to }, "");
  };
  const surprise = () => {
    const pick = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
    const [a, b, c, d, w] = pick(SETS);
    const logo = pick(STICKERS.filter((s) => s.group === "logo"));
    const fun = pick(STICKERS.filter((s) => s.group === "fun"));
    const pattern = Math.random() < 0.55 ? pick(PATTERNS.slice(1)) : "none";
    go(
      {
        airline: null,
        selected: -1,
        own: {
          name: own.name,
          title: { c: w, f: pick([0, 1, 2]) },
          finish: pick(FINISHES),
          body: Math.random() < 0.7 ? { c: a, c2: b, m: pick(MIXES) } : { c: a },
          belly: { c: pick([d, b, a]) },
          tail: Math.random() < 0.5 ? { c, c2: b, m: "up" } : { c },
          wings: Math.random() < 0.5 ? { c: d, c2: c, m: "along" } : { c: pick(["#d3d6d9", b]) },
          engines: { c: pick([c, d]) },
          stripe: { id: pick(STRIPES), c, c2: d },
          pattern: { id: pattern, c: pick([b, c, d]), size: 0.7 + Math.random(), strong: 0.5 + Math.random() * 0.5, on: pick([["body"], ["body", "wings"], ["body", "tail"]] as OwnPaint["pattern"]["on"][]), fade: Math.random() < 0.6 },
          stickers: [
            { a: logo.id, p: "tail", x: 0.46, y: 0.5, s: 0.55, r: 0, c: logo.colors, e: 1, m: "both" },
            { a: fun.id, p: "body", x: fun.id === "flames" || fun.id === "shark" ? 0.17 : 0.68, y: 0.48, s: 0.45, r: 0, c: fun.colors, e: 1, m: "both" },
          ],
        },
      },
      "",
    );
  };

  const save = async (p: Paint | null) => {
    setBusy(true);
    setError("");
    try {
      await api("/api/settings", "PUT", { paint: p });
      router.refresh();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const leave = () => (changed && !leaving ? setLeaving(true) : onClose());
  const nameless = !airline && !own.name.trim();
  const f = own[part];
  const art = sticker ? stickerArt(sticker.a) : null;

  return (
    <Dialog label="Paint your plane" className="paint-shop" onClose={leave}>
      <div className="paint-head">
        <h2>Paint your plane</h2>
        <button type="button" className="btn ghost sm" disabled={at === 0} onClick={() => jump(-1)}>
          Undo
        </button>
        <button type="button" className="btn ghost sm" disabled={at === list.length - 1} onClick={() => jump(1)}>
          Redo
        </button>
        <button type="button" className="btn ghost sm" onClick={surprise}>
          Surprise me
        </button>
        <span className="grow" />
        <button type="button" className="btn ghost sm" onClick={leave}>
          Close
        </button>
      </div>
      <div className="paint-body">
        <div className="paint-left">
          <PaintStage paint={own} model={plane} ang={ang} selected={selected} onTurn={setAng} onSelect={select} onSticker={stick} />
          <div className="row wrap" style={{ gap: 8 }}>
            <button type="button" className="btn ghost sm" onClick={() => setAng((a) => (sideAt(a) > 0 ? 0.7 : -0.2) * Math.PI)}>
              Other side
            </button>
            <label className="paint-try">
              Try it on
              <select value={plane} onChange={(e) => setPlane(e.target.value)}>
                {model && !TRY.some(([id]) => id === model) && <option value={model}>This week&apos;s plane</option>}
                {TRY.map(([id, name]) => (
                  <option key={id} value={id}>
                    {id === model ? `${name} (this week's)` : name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="lbl">Drag to turn the plane. Click a sticker, then drag it to move it, or pull its round corner to size and turn it.</p>
          <p className="lbl">Counts for this week&apos;s plane and the next ones. Your friends see it too. Planes of past weeks keep their paint.</p>
          {note && <p className="lbl paint-note">{note}</p>}
        </div>
        <div className="paint-right">
          <div className="tabs" role="tablist" aria-label="What to change">
            {TABS.map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>
          <div className="paint-panel" role="tabpanel" aria-label={tab}>
            {tab === "Airlines" && (
              <>
                <p className="lbl">The 20 biggest airlines in the world. Wear one as it is, or change it in the other tabs.</p>
                <div className="paint-airlines">
                  {WORLD_AIRLINES.map((a) => (
                    <button key={a.id} type="button" aria-pressed={airline === a.id} onClick={() => go({ airline: a.id, own: a.paint, selected: -1 }, "")}>
                      <PlaneThumb close model="a320" seed={seedOf("paint-shop", { airline: a.id })} alt="" />
                      {a.name}
                    </button>
                  ))}
                </div>
              </>
            )}
            {tab === "Colours" && (
              <>
                <div className="paint-parts" role="group" aria-label="Part of the plane">
                  {PARTS.map((p) => (
                    <button key={p} type="button" aria-pressed={part === p} onClick={() => setPart(p)}>
                      <i style={{ background: css(own[p]) }} />
                      {PART_NAMES[p]}
                    </button>
                  ))}
                </div>
                <div className="field">
                  {f.c2 ? "First colour" : "Colour"}
                  <Colour label={`${PART_NAMES[part]} colour`} value={f.c} onChange={(c) => fill({ c })} />
                </div>
                <label className="paint-check">
                  <input type="checkbox" checked={!!f.c2} onChange={(e) => fill(e.target.checked ? { c2: f.c === "#7a2f8f" ? "#ff5a1f" : "#7a2f8f", m: part === "engines" ? "up" : (f.m ?? "along") } : { c2: undefined, m: undefined })} />
                  Mix it with a second colour
                </label>
                {f.c2 && (
                  <>
                    <div className="field">
                      Second colour
                      <Colour label={`${PART_NAMES[part]} second colour`} value={f.c2} onChange={(c2) => fill({ c2 })} />
                    </div>
                    {part !== "engines" && <Choice label="Direction of the mix" all={MIXES} value={f.m ?? "along"} name={(m) => (part === "wings" ? { along: "Body to tip", up: "Back to front", slant: "Slanted" }[m] : MIX_NAMES[m])} onChange={(m) => fill({ m })} />}
                  </>
                )}
                <button type="button" className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => edit(Object.fromEntries(PARTS.map((p) => [p, f])), "")}>
                  Use this on the whole plane
                </button>
                <Choice label="Finish of the paint" all={FINISHES} value={own.finish} onChange={(finish) => edit({ finish }, "finish")} />
              </>
            )}
            {tab === "Pattern" && (
              <>
                <div className="paint-samples">
                  {PATTERNS.map((id) => (
                    <button key={id} type="button" aria-pressed={own.pattern.id === id} onClick={() => edit({ pattern: { ...own.pattern, id } }, "pattern")}>
                      <PlaneThumb close model="a320" seed={seedOf("paint-shop", { ...FIRST, name: "A", title: null, stickers: [], tail: { c: "#fafaf7" }, belly: { c: "#fafaf7" }, stripe: { ...FIRST.stripe, id: "none" }, pattern: { id, c: own.pattern.c === "#fafaf7" ? "#8a9099" : own.pattern.c, size: 1, strong: 1, on: ["body", "tail"], fade: false } })} alt="" />
                      {big(id)}
                    </button>
                  ))}
                </div>
                {own.pattern.id !== "none" && (
                  <>
                    <div className="field">
                      Colour of the pattern
                      <Colour label="Pattern colour" value={own.pattern.c} onChange={(c) => edit({ pattern: { ...own.pattern, c } }, "pattern c")} />
                    </div>
                    <Slider label="Size" min={0.4} max={2.5} step={0.05} value={own.pattern.size} unit={percent} onChange={(size) => edit({ pattern: { ...own.pattern, size } }, "pattern size")} />
                    <Slider label="Strength" min={0.1} max={1} step={0.05} value={own.pattern.strong} unit={percent} onChange={(strong) => edit({ pattern: { ...own.pattern, strong } }, "pattern strong")} />
                    <div className="row wrap" style={{ gap: 18 }}>
                      {(["body", "tail", "wings"] as const).map((p) => (
                        <label key={p} className="paint-check">
                          <input type="checkbox" checked={own.pattern.on.includes(p)} onChange={(e) => edit({ pattern: { ...own.pattern, on: e.target.checked ? [...own.pattern.on, p] : own.pattern.on.filter((q) => q !== p) } }, "")} />
                          On the {p}
                        </label>
                      ))}
                      <label className="paint-check">
                        <input type="checkbox" checked={own.pattern.fade} onChange={(e) => edit({ pattern: { ...own.pattern, fade: e.target.checked } }, "")} />
                        Fades out towards the nose
                      </label>
                    </div>
                  </>
                )}
              </>
            )}
            {tab === "Stripes" && (
              <>
                <div className="paint-samples">
                  {STRIPES.map((id) => (
                    <button key={id} type="button" aria-pressed={own.stripe.id === id} onClick={() => edit({ stripe: { ...own.stripe, id } }, "stripe")}>
                      <PlaneThumb close model="a320" seed={seedOf("paint-shop", { ...FIRST, name: "A", title: null, stickers: [], tail: { c: "#c9ccd1" }, engines: { c: "#c9ccd1" }, belly: { c: "#dfe2e5" }, stripe: { ...own.stripe, id } })} alt="" />
                      {big(id)}
                    </button>
                  ))}
                </div>
                {own.stripe.id !== "none" &&
                  (["c", "c2"] as const).map((c, i) => (
                    <div key={c} className="field">
                      {i ? "Second colour" : "First colour"}
                      <Colour label={i ? "Second stripe colour" : "First stripe colour"} value={own.stripe[c]} onChange={(v) => edit({ stripe: { ...own.stripe, [c]: v } }, `stripe ${c}`)} />
                    </div>
                  ))}
              </>
            )}
            {tab === "Stickers" && (
              <>
                {own.stickers.length > 0 && (
                  <div className="field" role="group" aria-label="On your plane">
                    On your plane ({own.stickers.length} of {MAX_STICKERS}), the last one is on top
                    <div className="paint-layers">
                      {own.stickers.map((s, i) => (
                        <button key={i} type="button" aria-pressed={selected === i} aria-label={`${s.t ?? stickerArt(s.a)?.name}, on the ${s.p}`} title={`${s.t ?? stickerArt(s.a)?.name}, on the ${s.p}`} onClick={() => select(selected === i ? -1 : i)}>
                          <StickerPicture sticker={s} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {sticker && (
                  <div className="paint-one">
                    {sticker.a === "text" && (
                      <>
                        <label className="field">
                          Text
                          <input className="in" value={sticker.t} maxLength={TEXT_MAX} onChange={(e) => stickerText(e.target.value).trim() && stick(selected, { t: stickerText(e.target.value) })} />
                        </label>
                        <Choice label="Letters" all={[0, 1, 2, 3]} value={sticker.f ?? 0} name={(v) => FONTS[v]} onChange={(v) => stick(selected, { f: v })} />
                      </>
                    )}
                    <Slider label="Size" min={0.08} max={3} step={0.01} value={sticker.s} unit={percent} onChange={(s) => stick(selected, { s })} />
                    <Slider label="Turn" min={-180} max={180} step={1} value={sticker.r} unit={(v) => `${Math.round(v)}°`} onChange={(r) => stick(selected, { r })} />
                    <div className="field">
                      {sticker.c.length > 1 ? (
                        <div className="paint-parts" role="group" aria-label="Which colour">
                          {sticker.c.map((c, i) => (
                            <button key={i} type="button" aria-pressed={ink === i} onClick={() => setInk(i)}>
                              <i style={{ background: c }} />
                              Colour {i + 1}
                            </button>
                          ))}
                        </div>
                      ) : (
                        "Colour"
                      )}
                      <Colour label="Sticker colour" value={sticker.c[ink] ?? sticker.c[0]} onChange={(c) => stick(selected, { c: sticker.c.map((o, i) => (i === (sticker.c[ink] ? ink : 0) ? c : o)) })} />
                    </div>
                    <Choice label="Edge" all={[0, 1, 2] as const} value={sticker.e} name={(v) => ["None", "White", "Dark"][v]} onChange={(e) => stick(selected, { e })} />
                    <Choice label="Place" all={["body", "tail", "wings"] as const} value={sticker.p} onChange={(p) => stick(selected, { p, x: 0.46, y: 0.5 })} />
                    <Choice label="Side" all={["both", "left", "right"] as const} value={sticker.m} onChange={(m) => stick(selected, { m })} />
                    <div className="paint-chips">
                      {art && (
                        <>
                          <button type="button" aria-pressed={swap} onClick={() => setSwap(!swap)}>
                            Other picture
                          </button>
                          <button type="button" aria-pressed={!!sticker.fl} onClick={() => stick(selected, { fl: !sticker.fl })}>
                            Mirror
                          </button>
                        </>
                      )}
                      <button type="button" disabled={selected === own.stickers.length - 1} onClick={() => order(1)}>
                        Forward
                      </button>
                      <button type="button" disabled={selected === 0} onClick={() => order(-1)}>
                        Backward
                      </button>
                      <button type="button" disabled={own.stickers.length >= MAX_STICKERS} onClick={() => go({ airline: null, own: { ...own, stickers: [...own.stickers, { ...sticker, x: Math.min(0.95, sticker.x + 0.08) }] }, selected: own.stickers.length }, "")}>
                        Copy
                      </button>
                      <button type="button" onClick={() => go({ airline: null, own: { ...own, stickers: own.stickers.filter((_, i) => i !== selected) }, selected: -1 }, "")}>
                        Remove
                      </button>
                    </div>
                  </div>
                )}
                {own.stickers.length >= MAX_STICKERS && !swap ? (
                  <p className="lbl">Your plane is full. Remove a sticker to add another one.</p>
                ) : (
                  <>
                    {!swap && <Choice label="Add a new sticker on the" all={["body", "tail", "wings"] as const} value={where} onChange={setWhere} />}
                    {swap && <p className="lbl">Choose the picture that takes its place.</p>}
                    {!swap && (
                      <form
                        className="paint-text"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!words.trim()) return;
                          add("text", stickerText(words).trim());
                          setWords("");
                        }}
                      >
                        <input className="in" aria-label="Your own text" placeholder="Your own text or number" value={words} maxLength={TEXT_MAX} onChange={(e) => setWords(stickerText(e.target.value))} />
                        <button className="btn ghost sm" disabled={!words.trim()}>
                          Add text
                        </button>
                      </form>
                    )}
                    {GROUPS.map(([g, name]) => (
                      <div key={g} className="field" role="group" aria-label={name}>
                        {name}
                        <div className="paint-logos">
                          {STICKERS.filter((s) => s.group === g).map((s) => (
                            <button key={s.id} type="button" aria-label={s.name} title={s.name} onClick={() => add(s.id)}>
                              <StickerPicture sticker={{ a: s.id, c: s.colors, e: 0 }} />
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
            {tab === "Name" && (
              <>
                <label className="field">
                  Airline name
                  <span className="hint">Up to {NAME_MAX} letters. Its first two are on the gate sign.</span>
                  <input className="in" value={own.name} maxLength={NAME_MAX} placeholder="e.g. Island Air" onChange={(e) => edit({ name: planeName(e.target.value) }, "name")} style={{ maxWidth: 260 }} />
                </label>
                <label className="paint-check">
                  <input type="checkbox" checked={!!own.title} onChange={(e) => edit({ title: e.target.checked ? { c: "#1d1d1b", f: 0 } : null }, "")} />
                  Write it on the body
                </label>
                {own.title && (
                  <>
                    <Choice label="Letters" all={[0, 1, 2, 3]} value={own.title.f} name={(v) => FONTS[v]} onChange={(v) => edit({ title: { ...own.title!, f: v } }, "title f")} />
                    <div className="field">
                      Colour of the name
                      <Colour label="Name colour" value={own.title.c} onChange={(c) => edit({ title: { ...own.title!, c } }, "title c")} />
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <div className="row wrap paint-foot">
        {leaving ? (
          <>
            <b>Leave without painting? Your changes are lost.</b>
            <span className="grow" />
            <button type="button" className="btn ghost" onClick={onClose}>
              Leave
            </button>
            <button type="button" className="btn" onClick={() => setLeaving(false)}>
              Keep painting
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn" disabled={busy || nameless} onClick={() => save(airline ? { airline } : { ...own, name: own.name.trim() })}>
              Paint my plane
            </button>
            {nameless && (
              <span className="lbl">
                Give your airline a name first, in the tab Name.
              </span>
            )}
            <span className="grow" />
            {paint && (
              <button type="button" className="btn ghost" disabled={busy} onClick={() => save(null)}>
                Back to random
              </button>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
