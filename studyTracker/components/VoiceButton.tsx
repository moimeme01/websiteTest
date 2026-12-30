"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useVoice } from "./VoiceProvider";
import { BASE_PATH } from "@/config/base-path";
import { VOICE_MAX_S } from "@/config/voice";
import { radioFile } from "@/lib/radio-voice";
import type { VoiceMessage } from "@/lib/voice";

/** Shorter than this is a click: then a second click sends. */
const CLICK_MS = 350;
const BARS = 34;

const why = (e: unknown) => {
  const name = (e as Error)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "The browser does not allow the microphone for this site. Allow it next to the address, then try again.";
  if (name === "NotFoundError") return "No microphone was found.";
  if (name === "NotReadableError") return "Another app is using the microphone.";
  return (e as Error)?.message || "The recording did not work.";
};

/**
 * Hold to talk, release to send (or click to start, click to send). Esc throws
 * the recording away. The microphone is only on while the button is red.
 */
export default function VoiceButton({ onError, onTalk }: { onError: (e: string) => void; /** I am recording: the last loudness values, 0–1. Null: not any more. */ onTalk: (levels: number[] | null) => void }) {
  const { hush, take } = useVoice();
  const [phase, setPhase] = useState<"off" | "asking" | "on" | "sending">("off");
  const [ms, setMs] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const job = useRef<{ end: (send: boolean) => void } | null>(null);
  const down = useRef(0);
  const tell = useRef({ onError, onTalk });
  tell.current = { onError, onTalk };

  const begin = useCallback(async () => {
    if (job.current) return;
    tell.current.onError("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
      tell.current.onError("Voice messages need a recent browser and a secure address (https).");
      return;
    }
    let asked: boolean | null = null;
    /** Released before the microphone was ready. */
    job.current = { end: (send) => (asked = send) };
    setPhase("asking");
    hush(true);
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let look = 0;
    const finish = () => {
      clearInterval(look);
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
      job.current = null;
      tell.current.onTalk(null);
      setPhase("off");
      setMs(0);
      setLevels([]);
      hush(false);
    };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      ctx = new AudioContext();
      ctx.resume().catch(() => {});
      await ctx.audioWorklet.addModule(`${BASE_PATH}/voice-recorder.js`);
      if (asked !== null) {
        // The browser was still asking for permission when the button was released.
        if (asked) tell.current.onError("The microphone is ready. Hold the button and talk.");
        return finish();
      }
      // The samples themselves, not a MediaRecorder file: Safari can't always decode its own recordings.
      const parts: Float32Array[] = [];
      const mic = ctx.createMediaStreamSource(stream);
      const tape = new AudioWorkletNode(ctx, "voice-recorder");
      let last = () => {};
      const complete = new Promise<void>((done) => (last = done));
      tape.port.onmessage = (e: MessageEvent<Float32Array | null>) => (e.data ? parts.push(e.data) : last());
      const ear = ctx.createAnalyser();
      ear.fftSize = 1024;
      mic.connect(ear);
      // The tape itself is silent; a browser only runs what leads to the speakers.
      mic.connect(tape).connect(ctx.destination);
      const stopped = new Promise<boolean>((done) => (job.current = { end: done }));
      // The microphone was unplugged: send what there is.
      stream.getAudioTracks()[0].onended = () => job.current?.end(true);
      const buf = new Float32Array(ear.fftSize);
      const t0 = performance.now();
      setPhase("on");
      let bars: number[] = [];
      look = window.setInterval(() => {
        ear.getFloatTimeDomainData(buf);
        const loud = Math.sqrt(buf.reduce((a, x) => a + x * x, 0) / buf.length);
        bars = [...bars, Math.min(1, Math.sqrt(loud) * 1.8)].slice(-BARS);
        setLevels(bars);
        tell.current.onTalk(bars);
        const t = performance.now() - t0;
        setMs(t);
        if (t >= VOICE_MAX_S * 1000) job.current?.end(true);
      }, 90);
      const send = await stopped;
      clearInterval(look);
      tape.port.postMessage("end");
      await Promise.race([complete, new Promise((r) => setTimeout(r, 300))]);
      stream.getTracks().forEach((t) => t.stop());
      tell.current.onTalk(null);
      if (send) {
        setPhase("sending");
        const file = await radioFile(parts, ctx.sampleRate, VOICE_MAX_S);
        const res = await fetch(`${BASE_PATH}/api/zone/voice`, { method: "POST", body: file, headers: { "Content-Type": "audio/wav" }, signal: AbortSignal.timeout(30_000) }).catch(() => {
          throw new Error("No connection: your voice message was not sent.");
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string; voices?: VoiceMessage[] };
        if (!res.ok) throw new Error(data.error || "Your voice message was not sent.");
        if (data.voices) take(data.voices);
      }
    } catch (e) {
      tell.current.onError(why(e));
    }
    finish();
  }, [hush, take]);

  // Leaving the page throws the recording away and frees the microphone.
  useEffect(() => () => job.current?.end(false), []);
  useEffect(() => {
    if (phase !== "on") return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation(); // Esc also leaves the zone
      job.current?.end(false);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [phase]);

  const press = () => {
    if (job.current) {
      down.current = 0;
      job.current.end(true);
    } else {
      down.current = performance.now();
      begin();
    }
  };
  const release = () => {
    if (down.current && performance.now() - down.current > CLICK_MS) job.current?.end(true);
    down.current = 0;
  };
  const on = phase === "on";
  return (
    <div className={`talk ${phase}`}>
      {phase !== "off" && (
        <>
          <span className="talk-time" role="status">
            {on ? `● 0:${String(Math.floor(ms / 1000)).padStart(2, "0")}` : phase === "asking" ? "Microphone…" : "Sending…"}
          </span>
          <span className="wave live" aria-hidden="true">
            {levels.map((l, i) => (
              <i key={i} style={{ height: `${12 + l * 88}%` }} />
            ))}
          </span>
          {on && (
            <button type="button" className="talk-drop" onClick={() => job.current?.end(false)} aria-label="Throw this recording away" title="Throw away (Esc)">
              ✕
            </button>
          )}
        </>
      )}
      <button
        type="button"
        className="mic"
        disabled={phase === "sending"}
        aria-pressed={on}
        aria-label={on ? "Send the voice message" : "Record a voice message"}
        title={on ? "Release, or click, to send" : "Hold to talk"}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          press();
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            press();
          }
        }}
        onKeyUp={(e) => (e.key === " " || e.key === "Enter") && release()}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="7" y="1.5" width="6" height="10" rx="3" fill="currentColor" />
          <path d="M3.5 9.5a6.5 6.5 0 0 0 13 0M10 16v3" />
        </svg>
      </button>
    </div>
  );
}
