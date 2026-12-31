"use client";
import { useEffect, useState } from "react";
import type { Settings } from "@/lib/data";
import { api } from "@/lib/client";
import { INTERVALS, airport, stopsOf } from "@/lib/journey";
import { VOICE_MAX_S } from "@/config/voice";
import { widgetKind, type WidgetKind } from "@/components/TimerWidget";
import AirportPicker, { countryName } from "./AirportPicker";
import Alerts from "./Alerts";
import { useSave } from "./SettingsView";

const hm = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`);

/** What you can add to a session: voice messages, the timer widget and the journey. Everything is off at first. */
export default function Session({ settings }: { settings: Settings }) {
  const [send, setSend] = useState(settings.voiceSend);
  const [hear, setHear] = useState(settings.voiceHear);
  const [widget, setWidget] = useState(settings.widget);
  const [journey, setJourney] = useState(settings.journey);
  const [from, setFrom] = useState(settings.departure);
  const [every, setEvery] = useState(settings.milestoneMin);
  const [kind, setKind] = useState<WidgetKind | null>(null);
  useEffect(() => setKind(widgetKind()), []);
  const voice = useSave();
  const wid = useSave();
  const trip = useSave();
  const put = (s: ReturnType<typeof useSave>, patch: Partial<Settings>) => s.run(() => api("/api/settings", "PUT", patch));
  const start = airport(from);
  const first = start ? stopsOf({ from, every }, 7).slice(0, 4) : [];

  return (
    <div className="col" style={{ maxWidth: 860 }}>
      <section className="card col" style={{ gap: 12 }}>
        <h2 style={{ margin: 0 }}>Voice messages at the campfire</h2>
        <p className="lbl" style={{ margin: 0 }}>
          Send a message of up to {VOICE_MAX_S} seconds to everybody at the campfire or the terminal. It sounds like a real radio. It only goes to the server of this site, never to another one, and it is erased after 24 hours.
        </p>
        <label className="check">
          <input type="checkbox" checked={send} onChange={(e) => { setSend(e.target.checked); put(voice, { voiceSend: e.target.checked }); }} />
          I want to send voice messages (adds a microphone button to the Tower radio)
        </label>
        <label className="check">
          <input type="checkbox" checked={hear} onChange={(e) => { setHear(e.target.checked); put(voice, { voiceHear: e.target.checked }); }} />
          Play voice messages when they arrive on a private island or in the lounge
        </label>
        <span className="lbl">When this is off, a silent message asks if you want to accept each one. At the friends&apos; zone they always wait in the radio until you press play.</span>
        {voice.status}
      </section>

      <section className="card col" style={{ gap: 12 }}>
        <h2 style={{ margin: 0 }}>Timer widget</h2>
        <label className="check">
          <input type="checkbox" checked={widget} onChange={(e) => { setWidget(e.target.checked); put(wid, { widget: e.target.checked }); }} />
          Keep my timer in a small window on top of my other apps
        </label>
        <span className="lbl">
          {kind === "window" && "It opens when you start a session. The button with the line hides it, and Show widget, next to the timer, brings it back. Keep this page open."}
          {kind === "video" && "This browser can only do it as a floating video: during a session, press Show widget next to the timer. Swipe it to the edge of the screen to hide it, where your device allows it. Keep this page open."}
          {kind === "safari" && "Apple only allows a floating timer in Safari. So during a session, Show widget opens Safari: tap the button there once, then come back here or open any other app. The timer stays on top while that Safari page is open. This needs iPadOS or iOS 17 or newer."}
          {kind === "none" && "This browser can't show it. On a computer, use Chrome, Edge or Firefox. On an iPhone or iPad, use Safari. On Android, use Chrome."}
        </span>
        {wid.status}
      </section>

      <Alerts />

      <section className="card col" style={{ gap: 14 }}>
        <h2 style={{ margin: 0 }}>Airport journey</h2>
        <label className="check">
          <input type="checkbox" checked={journey} onChange={(e) => { setJourney(e.target.checked); put(trip, { journey: e.target.checked }); }} />
          Fly from a real airport while I study
        </label>
        <span className="lbl">Now and then you reach an airport as far as a real plane could be by then. You see its three letters next to your timer and in the widget, and friends who see your timer see them too.</span>
        {journey && (
          <>
            <div className="field">
              Departure
              <span className="hint">{start ? `${start.code} · ${start.city}, ${countryName(start.country)}` : "Click a country or zoom in, then click an airport."}</span>
              <AirportPicker value={from} onPick={(a) => { setFrom(a.code); put(trip, { departure: a.code }); }} />
            </div>
            <div className="field" role="group" aria-label="A new airport every">
              A new airport every
              <div className="pills">
                {INTERVALS.map((n) => (
                  <button key={n} type="button" className={`pill big-pill${every === n ? " on" : ""}`} aria-pressed={every === n} onClick={() => { setEvery(n); put(trip, { milestoneMin: n }); }}>
                    {n === 60 ? "1 hour" : `${n} min`}
                  </button>
                ))}
              </div>
              <span className="hint">The first one comes after 40 minutes or more, because no real flight is shorter.</span>
            </div>
            {start && (
              <div className="field">
                For example
                <ol className="trip">
                  <li>
                    <abbr className="airport-sign">{start.code}</abbr> Take-off
                  </li>
                  {first.map((s) => (
                    <li key={s.at}>
                      <abbr className="airport-sign">{s.airport.code}</abbr> {hm(s.at)} · {s.airport.city}
                    </li>
                  ))}
                </ol>
                <span className="hint">Each session goes to other places.</span>
              </div>
            )}
          </>
        )}
        {trip.status}
      </section>
    </div>
  );
}
