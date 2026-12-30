/**
 * The sound of the radio (in the browser). A recording becomes a voice on an old
 * radio with the browser's own audio tools: nothing is sent anywhere, and no
 * speech service is used. The result is a small WAV file that every browser plays.
 */
import { VOICE_RATE } from "@/config/voice";

const WORK_RATE = 24_000;

function noise(ctx: BaseAudioContext, sec: number) {
  const buf = ctx.createBuffer(1, Math.ceil(sec * ctx.sampleRate), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  return src;
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.707, gain = 0) {
  const n = ctx.createBiquadFilter();
  n.type = type;
  n.frequency.value = freq;
  n.Q.value = q;
  n.gain.value = gain;
  return n;
}

const chain = (...nodes: AudioNode[]) => nodes.reduce((a, b) => a.connect(b));

/** The recording as it comes out of a small speaker: narrow, pressed together, a little overdriven, with some hiss. */
async function throughTheRadio(voice: AudioBuffer): Promise<Float32Array> {
  const sec = voice.duration + 0.12;
  const ctx = new OfflineAudioContext(1, Math.ceil(sec * WORK_RATE), WORK_RATE);
  const src = ctx.createBufferSource();
  src.buffer = voice;
  const press = ctx.createDynamicsCompressor();
  press.threshold.value = -32;
  press.ratio.value = 9;
  press.attack.value = 0.003;
  press.release.value = 0.12;
  const drive = ctx.createGain();
  drive.gain.value = 3.2;
  const bend = ctx.createWaveShaper();
  bend.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh(2.6 * ((i / 1023) * 2 - 1) + 0.18) - Math.tanh(0.18));
  bend.oversample = "4x";
  const level = ctx.createGain();
  level.gain.value = 0.55;
  chain(src, filter(ctx, "highpass", 350), filter(ctx, "highpass", 350), filter(ctx, "peaking", 1700, 1.1, 7), press, drive, bend, filter(ctx, "highpass", 380), filter(ctx, "lowpass", 2900), filter(ctx, "lowpass", 2900), filter(ctx, "lowpass", 3300), level, ctx.destination);
  const hiss = noise(ctx, sec);
  const quiet = ctx.createGain();
  quiet.gain.value = 0.022;
  chain(hiss, filter(ctx, "bandpass", 1900, 0.6), quiet, ctx.destination);
  hiss.start();
  src.start(0.05);
  return (await ctx.startRendering()).getChannelData(0);
}

/** From WORK_RATE to VOICE_RATE (three samples become one), as loud as it may be. */
function shrink(d: Float32Array) {
  const step = WORK_RATE / VOICE_RATE;
  const out = new Float32Array(Math.floor(d.length / step));
  let top = 1e-4;
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let j = 0; j < step; j++) s += d[i * step + j];
    out[i] = s / step;
    top = Math.max(top, Math.abs(out[i]));
  }
  // A silent recording stays silent: the hiss must not become loud.
  const gain = Math.min(6, 0.8 / top);
  return out.map((v) => v * gain);
}

function toWav(d: Float32Array): Blob {
  const v = new DataView(new ArrayBuffer(44 + d.length * 2));
  const word = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  v.setUint32(4, 36 + d.length * 2, true);
  word(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, VOICE_RATE, true);
  v.setUint32(28, VOICE_RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  word(36, "data");
  v.setUint32(40, d.length * 2, true);
  d.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return new Blob([v.buffer as ArrayBuffer], { type: "audio/wav" });
}

/** What the microphone recorded, as the file that is sent. */
export async function radioFile(recording: Blob, maxSec: number): Promise<Blob> {
  const raw = await new OfflineAudioContext(1, 1, WORK_RATE).decodeAudioData(await recording.arrayBuffer());
  // One channel, and never longer than allowed.
  const n = Math.max(1, Math.min(raw.length, Math.floor(maxSec * raw.sampleRate)));
  const mono = new AudioBuffer({ numberOfChannels: 1, length: n, sampleRate: raw.sampleRate });
  const d = mono.getChannelData(0);
  for (let c = 0; c < raw.numberOfChannels; c++) raw.getChannelData(c).subarray(0, n).forEach((x, i) => (d[i] += x / raw.numberOfChannels));
  return toWav(shrink(await throughTheRadio(mono)));
}

/** The end of a message: two tones and the click of the button. Returns its length in seconds. */
export function playEnd(ctx: AudioContext, out: AudioNode, t0 = ctx.currentTime) {
  const beep = (at: number, freq: number, len: number) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "square";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0 + at);
    g.gain.linearRampToValueAtTime(0.16, t0 + at + 0.006);
    g.gain.setValueAtTime(0.16, t0 + at + len - 0.012);
    g.gain.linearRampToValueAtTime(0, t0 + at + len);
    chain(o, filter(ctx, "lowpass", 2600), g, out);
    o.start(t0 + at);
    o.stop(t0 + at + len);
  };
  beep(0, 1319, 0.07);
  beep(0.09, 880, 0.09);
  const click = noise(ctx, 0.15);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.38, t0 + 0.18);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.33);
  chain(click, filter(ctx, "bandpass", 2000, 0.7), g, out);
  click.start(t0 + 0.18);
  return 0.34;
}
