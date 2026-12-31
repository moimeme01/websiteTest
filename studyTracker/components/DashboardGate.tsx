"use client";
import { useCallback, useEffect, useState } from "react";
import Gate, { type GatePlay } from "./Gate";
import type { GateScene } from "@/lib/gate";
import type { WarTag } from "@/lib/war";
import type { HolidayTag } from "@/lib/holiday";
import GateDuo, { bubblesOf } from "./GateDuo";
import WeekDeparture from "./WeekDeparture";
import { api } from "@/lib/client";
import type { WeekRecap } from "@/lib/recap";
import ChatBox from "./ChatBox";
import PaintShop from "./PaintShop";
import type { Paint } from "@/lib/paint";
import { useGateChat } from "./useGateChat";
import { useSocial } from "./SocialProvider";
import { useTimer } from "./TimerProvider";
import type { GatePlane } from "@/lib/social";
import { useLiveBuild } from "./useLiveBuild";
import type { BuildClass } from "@/lib/build";
import { PARKED, GATE_KIT, HOLIDAY_KIT, WAR_KIT, gateTier } from "@/lib/gate";
import { getModel } from "@/lib/iso";
import { HOLIDAY_MODELS, HOLIDAY_PLANE, modelFor } from "@/config/plane-models";
import { fmtDuration } from "@/lib/time";
import { Count, Pieces } from "./Motion";

type Props = {
  /** Whose gate: this browser may be shared by several accounts. */
  user: string;
  baseMs: number;
  classes: BuildClass[];
  weekKey: string;
  /** The week with the paint of my plane, and that paint (lib/paint.ts). */
  seed: string;
  paint: Paint | null;
  weekStartIso: string;
  status: "building" | "parked" | "closed";
  daysLeft: number;
  gateCode: string | null;
  war?: WarTag | null;
  /** Holidays, and no study yet this week: the holiday plane stands here. */
  holiday?: HolidayTag | null;
  /** Gate next to mine, where friends park. */
  nextCode: string | null;
  /** Last week's gate and its numbers, for the departure that opens a new week. */
  prev?: { key: string; seed: string; code: string; modelId: string | null; tier: number; war: WarTag | null; className: string; modelName: string; registration: string; recap: WeekRecap | null } | null;
  /** That departure was already played (on any device). */
  departed?: boolean;
};

/** Week whose departure was closed since the page was loaded: `departed` may still be the old value. */
let closedNow = "";

/**
 * Dashboard close-up of this week's gate. It shows what you have achieved:
 * the plane of the class you reached, at a gate equipped for it. The next
 * plane is assembled in the hangar (focus mode); its progress is the bar below.
 */
export default function DashboardGate({ user, baseMs, classes, weekKey, seed, paint, weekStartIso, status, daysLeft, gateCode, nextCode, war = null, holiday = null, prev = null, departed = false }: Props) {
  const K_EMPTY = `airport.gate.empty.${user}`;
  const K_ARRIVED = `airport.gate.arrived.${user}`;
  const K_PLANE = `airport.gate.plane.${user}`;
  // The gate shows the saved hours: a plane finished during a session stays in the
  // hangar until the session is saved. The bar below the scene shows live progress.
  const { totalMs, progress: p, saved: g, live } = useLiveBuild(baseMs, classes, weekKey, weekStartIso, !!war);
  const sorted = [...classes].sort((a, b) => a.minHours - b.minHours);
  // The plane is placed at the gate when the first session of the week is saved.
  const placed = baseMs > 0 || status !== "building";
  const tier = g.current && placed ? sorted.findIndex((c) => c.id === g.current!.id) : -1;
  const earned = g.current && placed ? (g.next ? g.readyModel : g.targetModel) : null;
  /** The holiday plane waits here until the first session of the week is saved. */
  const party = !earned && holiday ? HOLIDAY_MODELS[holiday.season] : null;
  const model = earned ?? party?.id ?? null;
  const gm = model ? getModel(model, 1) : null;
  const kit = tier >= 0 && earned && gm ? (war ? WAR_KIT[gm.fighter ? 2 : Math.min(tier, 5)] : GATE_KIT[gateTier(gm, tier)]) : null;
  const modelName = model ? getModel(model, g.current?.size ?? 1).name : null;
  const pct = p.next ? Math.min(100, ((p.piecesDone + p.pieceFrac) / p.pieces) * 100) : 100;

  const base: GateScene = { status, model, tier, seed, code: gateCode, war };
  // No plane yet: last week's ground services wait in the waiting area.
  const fleet = !model && prev?.modelId && gateCode && status === "building";
  const scene: GateScene = fleet ? { ...base, model: prev!.modelId, tier: prev!.tier, anim: PARKED } : base;
  const [play, setPlay] = useState<GatePlay | null>(null);
  const [painting, setPainting] = useState(false);
  const [caption, setCaption] = useState("");
  /** The running session finished a bigger plane. */
  const finished = live && !!p.current && !!g.current && placed && p.current.id !== g.current.id;

  useEffect(() => {
    if (!gateCode) return;
    try {
      if (!earned) localStorage.setItem(K_EMPTY, weekKey);
      // The first plane of the week has just been placed: it taxis in.
      if (earned && localStorage.getItem(K_EMPTY) === weekKey && localStorage.getItem(K_ARRIVED) !== weekKey) setPlay({ kind: "arrive", to: base });
    } catch {
      /* private mode: no animations */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekKey, earned, gateCode]);

  // A session was saved and it finished a bigger plane: the old one leaves, the new
  // one lands. Wait until the timer dialog and the zoom are gone.
  const { timer, flying, myStatus } = useTimer();
  const idle = timer.state === "idle" && !flying;
  const swapTo = (from: { model: string; tier: number }) => setPlay({ kind: "swap", from: { ...base, model: from.model, tier: from.tier }, to: base, name: g.current?.name ?? "plane" });
  useEffect(() => {
    if (!gateCode || !earned || play || !idle) return;
    try {
      const was = JSON.parse(localStorage.getItem(K_PLANE) ?? "null") as { week: string; model: string; tier: number } | null;
      localStorage.setItem(K_PLANE, JSON.stringify({ week: weekKey, model, tier }));
      if (status === "building" && was && was.week === weekKey && was.tier < tier && was.model !== model) swapTo(was);
    } catch {
      /* private mode: no animations */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekKey, model, tier, gateCode, idle, play]);

  // A new week: last week's plane departs, with the recap of its hours. It waits until
  // no session runs and every dialog is closed ("What's new", saving a session, …).
  const [leaving, setLeaving] = useState<"no" | "due" | "open">("no");
  const due = !!gateCode && !!prev?.modelId && !!prev.recap && !departed;
  useEffect(() => {
    setLeaving((l) => (l === "open" ? l : due && closedNow !== user + weekKey ? "due" : "no"));
  }, [due, user, weekKey]);
  useEffect(() => {
    if (leaving !== "due" || !idle || play) return;
    const id = setInterval(() => !document.querySelector(".overlay, .tour") && setLeaving("open"), 500);
    return () => clearInterval(id);
  }, [leaving, idle, play]);
  const closeDeparture = useCallback(() => {
    closedNow = user + weekKey;
    setLeaving("no");
    api("/api/settings", "PUT", { recapWeek: weekKey }).catch(() => {});
  }, [user, weekKey]);

  // Replays asked from the "What's new" tour and the button below the gate.
  useEffect(() => {
    const t = () => prev?.recap && setLeaving("open");
    const a = () => model && setPlay({ kind: "arrive", to: base });
    // The class before this one (or, with the smallest plane, the same one again).
    const c = () => {
      if (!earned) return;
      const before = sorted[Math.max(0, tier - 1)];
      const old = modelFor(before.id, weekKey, !!war)?.id;
      if (old) swapTo({ model: old, tier: Math.max(0, tier - 1) });
    };
    window.addEventListener("airport:replay-swap", c);
    window.addEventListener("airport:replay-transition", t);
    window.addEventListener("airport:replay-arrival", a);
    return () => {
      window.removeEventListener("airport:replay-swap", c);
      window.removeEventListener("airport:replay-transition", t);
      window.removeEventListener("airport:replay-arrival", a);
    };
  });

  // Friends parked at my gate: their plane stands next to mine, with the chat.
  const { visitors, incoming, reload: lookOut } = useSocial();
  const [guest, setGuest] = useState<string | null>(null);
  const [away, setAway] = useState(false);
  /** I wanted to visit this friend, but they took off to me first (?meet=username). */
  const [meet, setMeet] = useState<string | null>(null);
  useEffect(() => {
    /** From the boarding pass of a visit (?guest=username, or an event when the dashboard is already open). */
    const show = (who: string) => {
      setGuest(who);
      setAway(false);
      document.getElementById("gate-hero")?.scrollIntoView({ block: "center", behavior: "smooth" });
      lookOut();
    };
    const onGuest = (e: Event) => show((e as CustomEvent<string>).detail);
    window.addEventListener("airport:guest", onGuest);
    const q = new URLSearchParams(window.location.search);
    const who = q.get("meet") ?? q.get("guest");
    if (who) {
      if (q.has("meet")) setMeet(who);
      show(who);
      window.history.replaceState(null, "", window.location.pathname);
    }
    return () => window.removeEventListener("airport:guest", onGuest);
  }, [lookOut]);
  const visitor = visitors.find((v) => v.username === guest) ?? visitors[0] ?? null;
  const duo = !!visitor && !play && !away && !!gateCode;
  const chat = useGateChat(duo ? visitor.username : null, false);
  const mine: GatePlane = { model, tier, seed, war, paint: war, className: party ? HOLIDAY_PLANE : g.current?.name ?? null, modelName, code: gateCode, nextCode, hoursMs: baseMs };
  useEffect(() => {
    if (!visitors.length) setAway(false);
  }, [visitors.length]);

  const onPlayed = () => {
    if (play?.kind === "arrive") localStorage.setItem(K_ARRIVED, weekKey);
    setPlay(null);
  };

  return (
    <>
      {leaving === "open" && prev?.recap && (
        <WeekDeparture
          departure={{
            recap: prev.recap,
            plane: prev,
            from: { status: "parked", model: prev.modelId, tier: prev.tier, seed: prev.seed, code: prev.code, war: prev.war },
            to: { ...base, status: "building", model: prev.modelId, tier: prev.tier },
          }}
          onClose={closeDeparture}
        />
      )}
      {war && (
        <div className="war-banner" role="note">
          <span aria-hidden="true">★</span> {war.period}: the airport is at war. This week flies for the {war.country} {war.branch}.
        </div>
      )}
      {party && (
        <div className={`holiday-note ${holiday!.season}`} role="note">
          <b>{holiday!.period}</b> Enjoy the break. The {party.name.toLowerCase()} is at your gate, and it only comes for the holidays.
        </div>
      )}
      {painting && (
        <PaintShop
          paint={paint}
          model={model && !war && !party ? model : null}
          note={war ? "Your airport is at war: this week's plane keeps its army paint. Your colours come back after it." : party ? "The holiday plane keeps its own paint. Your colours are on your next plane." : null}
          onClose={() => setPainting(false)}
        />
      )}
      <div
        id="gate-hero"
        className="gate-hero"
        onClick={(e) => {
          // A click on the plane, in the middle of the picture. The button does the same for the keyboard.
          if (!(e.target instanceof HTMLCanvasElement) || !model || play || duo) return;
          const r = e.target.getBoundingClientRect();
          const [x, y] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
          if (Math.hypot((x - 0.58) / 0.2, (y - 0.55) / 0.2) < 1) setPainting(true);
        }}
      >
        {play && (
          <button type="button" className="btn ghost gate-skip" onClick={() => { if (play.kind === "arrive" || model) localStorage.setItem(K_ARRIVED, weekKey); setPlay(null); }}>
            Skip
          </button>
        )}
        {play && <div className="gate-caption" role="status">{play.kind === "swap" ? caption : "Your plane is taxiing to the gate"}</div>}
        {!play && gateCode && (
          <button type="button" className={`btn ghost sm gate-paint${duo ? " up" : ""}`} onClick={() => setPainting(true)}>
            Paint your plane
          </button>
        )}
        {duo ? (
          <GateDuo
            key={visitor.username}
            arrive
            host={{ name: "You", plane: mine, status: myStatus, bubbles: bubblesOf(chat.messages, true), mine: true }}
            visitor={{ name: visitor.name, plane: visitor.plane, status: chat.status ?? visitor.status, bubbles: bubblesOf(chat.messages, false), typing: chat.typing }}
          />
        ) : (
        <Gate
          scene={scene}
          play={play}
          onPlayed={onPlayed}
          onCaption={setCaption}
          animate
          alt={
            !gateCode
              ? "Closed gate"
              : model && g.current
                ? `Gate ${gateCode}: your ${g.current.name} (${modelName}) at the gate, ${kit?.line ?? ""}`
                : party ? `Gate ${gateCode}: the ${party.name}, a plane for the holidays` : `Gate ${gateCode}: empty stand, waiting for your first hour of study`
          }
        />
        )}
      </div>
      {incoming.length > 0 && gateCode && (
        <div className="gate-ready" role="status">
          {incoming.some((v) => v.username === meet)
            ? `${incoming.find((v) => v.username === meet)!.name} took off to you first, so your plane stays home. You meet here in a moment.`
            : `${incoming.map((v) => v.name).join(" and ")} ${incoming.length === 1 ? "is" : "are"} on the way to your gate.`}
        </div>
      )}
      {visitors.length > 0 && !play && gateCode && (
        <div className="guests">
          <div className="row wrap" style={{ gap: 8 }}>
            <b>{visitors.length === 1 ? `${visitors[0].name} is parked next to you` : `${visitors.length} friends are at your gate`}</b>
            {visitors.length > 1 &&
              visitors.map((v) => (
                <button key={v.username} type="button" className={`pill${v === visitor ? " on" : ""}`} onClick={() => setGuest(v.username)}>
                  {v.name}
                </button>
              ))}
            <span className="grow" />
            <button type="button" className="btn ghost sm" onClick={() => setAway(!away)}>
              {away ? "Show the visit" : "Hide"}
            </button>
          </div>
          {duo && <ChatBox name={visitor.name} host messages={chat.messages} typing={chat.typing} studying={(chat.status ?? visitor.status).kind === "studying"} error={chat.error} send={chat.send} />}
        </div>
      )}
      <div className="build-meter">
        <div className="between" style={{ fontSize: 13 }}>
          <span>
            {g.current && kit ? (
              <>
                At the gate: <b>{g.current.name}</b>
                {modelName ? ` · ${modelName}` : ""} · {war ? `${kit.seats} crew` : `${kit.seats} seats`}
              </>
            ) : party ? (
              <>
                At the gate: <b>{HOLIDAY_PLANE}</b> · {party.name}
              </>
            ) : (
              <>Empty stand: one hour of study brings the first plane</>
            )}
          </span>
          <span className="num">
            <Count value={totalMs} delay={600} ms={2200} />
          </span>
        </div>
        {finished && <div className="gate-ready" role="status">Your {p.current!.name} is finished. It flies in when you save this session.</div>}
        {kit && <div className="lbl gate-kit">{kit.line}</div>}
        {party && <div className="lbl gate-kit">{HOLIDAY_KIT[holiday!.season]}. If you study this week, your own plane comes instead.</div>}
        <Pieces key={p.next?.id} total={p.pieces} done={p.piecesDone + p.pieceFrac} delay={600} />
        <div className="between lbl">
          <span>{p.next ? `In the hangar: ${p.next.name}, piece ${Math.min(p.pieces, p.piecesDone + 1)}/${p.pieces} · ${fmtDuration(p.msToNextClass)} to go` : "Biggest plane reached: the gate is complete"}</span>
          <span>{daysLeft <= 1 ? "Take-off tonight 23:59" : `Take-off in ${daysLeft} days`}{p.next ? ` · ${Math.round(pct)}%` : ""}</span>
        </div>
      </div>
      {prev?.recap && (
        <button type="button" className="link" style={{ fontSize: 13 }} onClick={() => setLeaving("open")}>
          Replay last week&apos;s departure
        </button>
      )}
    </>
  );
}
