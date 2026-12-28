"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Gate, { type GatePlay } from "@/components/Gate";
import { Compare, Overlay } from "@/components/VersionCompare";
import WeekDeparture, { type Departure } from "@/components/WeekDeparture";
import { PLANE_CLASSES } from "@/config/planes";
import { VERSIONS, mediaOf, type LiveKind, type Version, type VersionFeature } from "@/config/version-gallery";
import { demoDeparture, demoPlay } from "@/lib/recap-demo";

/** Every version with its new features, before and now (see config/version-gallery.ts). */
export default function VersionGallery() {
  const [at, setAt] = useState(VERSIONS[0].version);
  // Open a version from a link such as /admin?tab=Versions&v=3.5.
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("v");
    if (VERSIONS.some((x) => x.version === v)) setAt(v!);
  }, []);
  const v = VERSIONS.find((x) => x.version === at)!;
  return (
    <div className="versions">
      <div className="version-picks" role="group" aria-label="Version">
        {VERSIONS.map((x) => (
          <button key={x.version} type="button" aria-pressed={x.version === at} title={x.title} onClick={() => setAt(x.version)}>
            {x.version}
          </button>
        ))}
      </div>
      <div className="version-head">
        <h2>
          Version {v.version}: {v.title.charAt(0).toLowerCase() + v.title.slice(1)}
        </h2>
        <p className="lbl" style={{ margin: "4px 0 0" }}>
          Recorded in the real versions, with invented data. Click an example to enlarge it.
        </p>
      </div>
      {v.features.map((f) => (
        <Feature key={v.version + f.title} v={v} f={f} />
      ))}
      {v.also && (
        <section className="card">
          <h2>Also in {v.version}</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6 }}>
            {v.also.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Feature({ v, f }: { v: Version; f: VersionFeature }) {
  const [n, setN] = useState(0);
  const ex = f.examples[n];
  const now = mediaOf(v.version, ex.name, "now");
  const before = f.missing ? null : mediaOf(v.version, ex.before ?? ex.name, "before");
  return (
    <section className="card feature">
      <div>
        <h3>{f.title}</h3>
        <p>{f.text}</p>
      </div>
      {f.examples.length > 1 && (
        <div className="pills" role="group" aria-label="Example">
          {f.examples.map((e, i) => (
            <button key={e.name} type="button" className={`pill${i === n ? " on" : ""}`} aria-pressed={i === n} onClick={() => setN(i)}>
              {e.label ?? e.name}
            </button>
          ))}
        </div>
      )}
      <Compare key={ex.name} title={f.title} before={before} now={now} missing={f.missing} from={v.previous} to={v.version}>
        {f.live && <Live kind={f.live} />}
        {f.href && (
          <Link className="btn ghost" href={f.href.to}>
            {f.href.label}
          </Link>
        )}
      </Compare>
    </section>
  );
}

const LIVE: Record<LiveKind, string> = { departure: "Monday departure", arrive: "Arrival at the gate", swap: "A bigger plane is finished" };

/** The same feature, played by the current version with junk data. Nothing is saved. */
function Live({ kind }: { kind: LiveKind }) {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState("airliner");
  const [war, setWar] = useState(false);
  const [week, setWeek] = useState<Departure | null>(null);
  const [play, setPlay] = useState<GatePlay | null>(null);
  const [over, setOver] = useState(false);
  const [caption, setCaption] = useState("");
  const close = useCallback(() => setOpen(false), []);
  const closeWeek = useCallback(() => setWeek(null), []);
  // The smallest plane never takes the place of another one.
  const levels = kind === "swap" ? PLANE_CLASSES.slice(1) : PLANE_CLASSES;
  const start = () => {
    if (kind === "departure") {
      setOpen(false);
      setWeek(demoDeparture(level, war));
      return;
    }
    setCaption("");
    setOver(false);
    setPlay(demoPlay(kind, level, war));
  };
  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => {
          setPlay(null);
          setOpen(true);
        }}
      >
        Try it live
      </button>
      {week && <WeekDeparture departure={week} onClose={closeWeek} />}
      {open && (
        <Overlay label={LIVE[kind]} className={play ? "live-dialog" : "small"} onClose={close}>
          {play && (
            <div className="gate-hero">
              {!over && caption && (
                <div className="gate-caption" role="status">
                  {caption}
                </div>
              )}
              <Gate scene={play.to} play={over ? null : play} onPlayed={() => setOver(true)} onCaption={setCaption} animate alt={`Example: ${LIVE[kind]}`} />
            </div>
          )}
          <label className="field">
            Plane
            <select className="in" value={level} onChange={(e) => setLevel(e.target.value)}>
              {levels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={war} onChange={(e) => setWar(e.target.checked)} />
            Blocus week
          </label>
          <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={start}>
            {play ? "Play again" : "Play"}
          </button>
          <p className="lbl" style={{ margin: 0 }}>
            Junk data, new each time. Nothing is saved.
          </p>
        </Overlay>
      )}
    </>
  );
}
