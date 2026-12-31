/** The sound of an airport before an announcement: three soft tones. */
let ctx: AudioContext | null = null;

/** A browser only plays sound after a click or a key: call it then. */
export function wakeSound() {
  ctx ??= new AudioContext();
  if (ctx.state !== "running") ctx.resume().catch(() => {});
}

export function playChime() {
  if (!ctx) return;
  const c = ctx;
  c.resume()
    .then(() => {
      const t = c.currentTime + 0.05;
      for (const round of [0, 2.2])
        [659, 523, 784].forEach((freq, i) => {
          const at = t + round + i * 0.42;
          for (const [mul, loud] of [[1, 0.24], [2, 0.05]]) {
            const o = c.createOscillator();
            const g = c.createGain();
            o.frequency.value = freq * mul;
            g.gain.setValueAtTime(0, at);
            g.gain.linearRampToValueAtTime(loud, at + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0008, at + 1.3);
            o.connect(g).connect(c.destination);
            o.start(at);
            o.stop(at + 1.35);
          }
        });
    })
    .catch(() => {});
}
