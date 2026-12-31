"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import BoardingPass, { TicketIcon } from "./BoardingPass";
import { useTimer } from "./TimerProvider";
import StartChoice, { keepGuests, keepZoneJob } from "./StartChoice";
import { useSocial } from "./SocialProvider";
import { api } from "@/lib/client";
import { fmtClock } from "@/lib/time";
import { AirportSign } from "./StatusTag";
import { useJourney } from "./JourneyProvider";
import { ShowWidget } from "./TimerWidget";
import type { Job } from "@/lib/job";

export function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M3 1.5v11l9.5-5.5z" fill="currentColor" />
    </svg>
  );
}

/**
 * Start session. Its torn end, the ticket, opens the boarding pass to choose a
 * course and an activity first. That is optional. Then, if you have friends, you
 * choose where to study: the hangar, the friends' zone or a private island. `here`: no question,
 * the session starts on this page.
 */
export function StartButton({ here = false }: { here?: boolean }) {
  const { timer, busy, act } = useTimer();
  const { friends, inZone, island, reload } = useSocial();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** Asking where to study, with this course and activity. */
  const [where, setWhere] = useState<{ job: Job | null } | null>(null);
  const begin = (job: Job | null) => (here || friends === 0 ? act("start", 0, job) : setWhere({ job }));
  const off = busy || timer.state === "stopped";
  return (
    <div className="start">
      <button type="button" className="btn go" onClick={() => begin(null)} disabled={off}>
        <PlayIcon /> Start session
      </button>
      <button type="button" className="start-ticket" data-pass-toggle aria-expanded={open} aria-haspopup="dialog" aria-label="Choose a course and an activity" title="Choose a course and an activity" onClick={() => setOpen(!open)} disabled={off}>
        <TicketIcon />
      </button>
      {open && !off && (
        <BoardingPass
          start={null}
          submit="Board"
          onClose={() => setOpen(false)}
          onSubmit={(job) => {
            setOpen(false);
            begin(job);
          }}
        />
      )}
      {where && (
        <StartChoice
          onClose={() => setWhere(null)}
          onAlone={async () => {
            setWhere(null);
            // A plane is only in one place: it leaves the friends' zone for the hangar.
            if (inZone) await api("/api/zone", "POST", { leave: true }).then(reload, () => {});
            act("start", 0, where.job);
          }}
          onFriends={() => {
            setWhere(null);
            keepZoneJob(where.job);
            router.push(inZone && !island ? "/zone?start=1" : "/world?zone=start");
          }}
          onIsland={(id) => {
            setWhere(null);
            keepZoneJob(where.job);
            router.push(inZone && island === id ? "/zone?start=1" : `/world?zone=start&island=${id}`);
          }}
          onPrivate={(guests, name = null) => {
            setWhere(null);
            keepZoneJob(where.job);
            // Without guests: back to the private island where my plane is.
            if (!guests) return router.push("/zone?start=1");
            keepGuests(guests, name);
            router.push("/world?zone=start&island=new");
          }}
        />
      )}
    </div>
  );
}

/**
 * Hides the panels and goes to my plane: at the friends' zone, or in the hangar
 * during a session. It is only shown while my plane is at one of the two.
 */
function FullViewButton() {
  const { fly } = useTimer();
  const { inZone, island, rest, reload } = useSocial();
  const go = async () => {
    if (!inZone) return fly("in", "/focus");
    // My plane can have flown home since the last check, for example after this page slept: then this button goes away.
    const there = await api<{ joined: boolean }>("/api/zone").then((z) => z.joined, () => true);
    if (there) fly("in", "/zone");
    else reload();
  };
  return (
    <button type="button" className="icon-btn" onClick={go} aria-label={rest ? "Back to the lounge" : island ? "Back to the private island" : inZone ? "Back to the friends' zone" : "Open the construction site (focus mode)"} title={rest ? "Lounge" : island ? "Private island" : inZone ? "Friends' zone" : "Focus mode"}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="#1d1d1b" strokeWidth="2">
        <path d="M1 6V1h5M12 1h5v5M17 12v5h-5M6 17H1v-5" />
      </svg>
    </button>
  );
}

export default function SessionControls({ showFocus = true }: { showFocus?: boolean }) {
  const { timer, elapsed, busy, act } = useTimer();
  const { inZone, reload } = useSocial();
  const { reached } = useJourney();
  if (timer.state === "idle" || timer.state === "stopped") {
    // My plane can be at the friends' zone without a session: the way back stays.
    if (!inZone || !showFocus) return <StartButton />;
    return (
      <div className="row">
        <StartButton />
        <FullViewButton />
      </div>
    );
  }
  const paused = timer.state === "paused";
  return (
    <div className="row wrap">
      <span className={`timer${paused ? " paused" : ""}`} role="timer" aria-label={paused ? "Session paused" : "Session running"}>
        <span className="live" />
        {fmtClock(elapsed)}
        <AirportSign reached={reached} />
      </span>
      <ShowWidget />
      <button type="button" className="btn ghost" onClick={() => act(paused ? "resume" : "pause")} disabled={busy}>
        {paused ? "Resume" : "Pause"}
      </button>
      <button type="button" className="btn" onClick={() => act("stop").then(reload)} disabled={busy}>
        Stop &amp; save
      </button>
      {showFocus && <FullViewButton />}
    </div>
  );
}
