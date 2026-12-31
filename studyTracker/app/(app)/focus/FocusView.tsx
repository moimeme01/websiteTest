"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import HangarCanvas from "@/components/HangarCanvas";
import { useTimer } from "@/components/TimerProvider";
import { useLiveBuild } from "@/components/useLiveBuild";
import { useSocial } from "@/components/SocialProvider";
import { StartButton } from "@/components/SessionControls";
import BoardingPass from "@/components/BoardingPass";
import { PANEL_BOX } from "@/lib/hangar";
import { roofPanel } from "@/lib/roof-panel";
import { liveryFor } from "@/config/airlines";
import type { BuildClass } from "@/lib/build";
import type { WarTag } from "@/lib/war";
import { getModel, PART_NAMES } from "@/lib/iso";
import { Pieces } from "@/components/Motion";
import { AirportSign, useArrival } from "@/components/StatusTag";
import { useJourney } from "@/components/JourneyProvider";
import { ShowWidget } from "@/components/TimerWidget";
import { fmtClock, fmtDuration } from "@/lib/time";

type Props = {
  baseMs: number;
  classes: BuildClass[];
  weekKey: string;
  /** The week with the paint of my plane. */
  seed: string;
  weekStartIso: string;
  status: "building" | "parked" | "closed";
  gate: string;
  war?: WarTag | null;
};

/** Sky colour for the hour: dawn, day, dusk or night. */
function skyFor(h: number) {
  if (h < 6 || h >= 21) return "night";
  if (h < 9) return "dawn";
  if (h < 18) return "day";
  return "dusk";
}

export default function FocusView({ baseMs, classes, weekKey, seed, weekStartIso, status, gate, war = null }: Props) {
  const { timer, elapsed, busy, act, fly } = useTimer();
  const { friends, inZone } = useSocial();
  const router = useRouter();
  const { totalMs, progress: p } = useLiveBuild(baseMs, classes, weekKey, weekStartIso, !!war);
  const active = timer.state === "running" || timer.state === "paused";
  const paused = timer.state === "paused";
  const { reached } = useJourney();
  const arrival = useArrival(reached, active);
  const [sky, setSky] = useState("day");
  const [pass, setPass] = useState(false);
  const job = active ? (timer.job ?? null) : null;
  const panel = roofPanel(job && { course: job.course?.name ?? null, color: job.course?.color ?? null, activity: job.activity?.name ?? null });
  // The session was already running when the page opened: its sign is up from the start.
  const firstJob = useRef<string | null>(null);
  if (active && firstJob.current === null) firstJob.current = elapsed > 15_000 ? JSON.stringify(job) : "";
  const what = [job?.course?.name, job?.activity?.name].filter(Boolean).join(", ");

  useEffect(() => {
    const upd = () => setSky(skyFor(new Date().getHours()));
    upd();
    const id = setInterval(upd, 60_000);
    return () => clearInterval(id);
  }, []);

  // Esc goes back to the dashboard (the session keeps running).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") fly("out", "/");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fly]);

  const target = p.targetModel ? getModel(p.targetModel, p.targetSize) : null;
  const ready = p.readyModel ? getModel(p.readyModel, 1) : null;
  const lvT = target ? liveryFor(seed, target, war) : null;
  const lvR = ready ? liveryFor(seed, ready, war) : null;
  const partsDone = p.parts;

  return (
    <div className={`focus sky-${sky}`}>
      <div className="focus-sky" aria-hidden="true">
        <span className="cloud c1" />
        <span className="cloud c2" />
        <span className="cloud c3" />
        {sky === "night" && <span className="stars" />}
      </div>

      <header className="focus-top">
        <div className="focus-where">
          <span className="lbl">{gate}</span>
          <b>{p.next ? `Hangar 1 · building a ${p.next.name}` : "Hangar 1 · biggest plane finished"}</b>
        </div>
        <div className={`focus-clock${active && !paused ? " ticking" : ""}`} role="timer" aria-label={paused ? "Session paused" : "Session time"}>
          {fmtClock(active ? elapsed : 0)}
          <AirportSign reached={reached} />
        </div>
        <div className="row wrap focus-actions">
          {active ? (
            <>
              <button type="button" className="btn ghost" onClick={() => act(paused ? "resume" : "pause")} disabled={busy}>
                {paused ? "Resume" : "Pause"}
              </button>
              {!!friends && (
                <button type="button" className="btn ghost" title="Your plane flies to the friends' zone. The timer keeps running." onClick={() => router.push(inZone ? "/zone" : "/world?zone=fly")} disabled={busy}>
                  Fly to friends
                </button>
              )}
              <button type="button" className="btn go" onClick={() => act("stop")} disabled={busy}>
                Stop &amp; save
              </button>
            </>
          ) : (
            <StartButton here />
          )}
          <ShowWidget />
          <button type="button" className="btn ghost sm" onClick={() => fly("out", "/")}>
            Dashboard <span className="lbl">Esc</span>
          </button>
        </div>
      </header>

      {arrival && (
        <p className="airport-news" role="status">
          <AirportSign reached={arrival} />
          You&apos;ve just reached {arrival.city}
        </p>
      )}

      <main className="focus-stage">
        <div className="focus-scene">
          <div className="hangar-frame">
            <HangarCanvas
              scene={{ status, model: p.targetModel, size: p.targetSize, parts: p.parts, pieceFrac: p.pieceFrac, ready: p.readyModel, seed, war, panel }}
              animate={active && !paused}
              settled={!!job && JSON.stringify(job) === firstJob.current}
              alt={p.next ? `Hangar: a ${p.next.name} on the assembly stand, ${p.piecesDone} of ${p.pieces} pieces done. The crane lowers the next piece as you study.` : "Hangar with the finished plane"}
            />
            {active && (
              <div className="panel-spot" style={{ left: `${PANEL_BOX.left * 100}%`, top: `${PANEL_BOX.top * 100}%`, width: `${PANEL_BOX.width * 100}%`, height: `${PANEL_BOX.height * 100}%` }}>
                <button type="button" className={panel ? "" : "none"} data-pass-toggle aria-expanded={pass} aria-haspopup="dialog" aria-label={what ? `Studying ${what}. Change` : "Choose a course and an activity"} title={what ? "Change the course or activity" : "Choose a course and an activity"} onClick={() => setPass(!pass)}>
                  {!panel && <span>+ Course</span>}
                </button>
                {pass && (
                  <BoardingPass
                    className="over"
                    start={job}
                    submit={job ? "Change" : "Show"}
                    onClose={() => setPass(false)}
                    onSubmit={(j) => {
                      setPass(false);
                      act("job", 0, j);
                    }}
                  />
                )}
              </div>
            )}
          </div>
          {paused && <div className="focus-paused">Paused · the crew is on a coffee break</div>}
        </div>

        <aside className="build-sheet" aria-label="Build sheet">
          <div className="lbl">Build sheet</div>
          <h2>{target ? target.name : "No plane yet"}</h2>
          {lvT && (
            <div className="lbl">
              {lvT.airline.name} · <span className="num">{lvT.registration}</span>
            </div>
          )}
          <Pieces key={p.next?.id} total={p.pieces} done={p.piecesDone + p.pieceFrac} className="dark" />
          <div className="between" style={{ fontSize: 13 }}>
            <span>
              Piece {Math.min(p.pieces, p.piecesDone + (p.next ? 1 : 0))} of {p.pieces}
            </span>
            <span className="num">{fmtDuration(totalMs, { zero: "0h" })} this week</span>
          </div>
          <ol className="parts">
            {PART_NAMES.map((n, i) => (
              <li key={n} className={i < partsDone ? "done" : i === partsDone && p.next ? "now" : ""}>
                <span className="tick" aria-hidden="true">{i < partsDone ? "■" : i === partsDone && p.next ? "▶" : "□"}</span>
                {n}
              </li>
            ))}
          </ol>
          {p.next ? (
            <p className="lbl" style={{ margin: 0 }}>
              Next piece in <b>{fmtDuration(p.msToNextPiece)}</b>. {fmtDuration(p.msToNextClass)} more to finish the {p.next.name}.
            </p>
          ) : (
            <p className="lbl" style={{ margin: 0 }}>Every piece is on. Your plane is ready for Sunday&apos;s take-off.</p>
          )}
          {ready && lvR && (
            <div className="ready-card">
              <div className="lbl">Ready on the stand outside</div>
              <b>{p.current?.name}</b>
              <span className="lbl">
                {ready.name} · {lvR.airline.name} · <span className="num">{lvR.registration}</span>
              </span>
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}
