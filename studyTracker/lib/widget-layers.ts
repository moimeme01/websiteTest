/**
 * The timer widget in its small window (computers). Each part is a layer drawn
 * once: the land, the runways, the plane, the clouds. The browser moves them by
 * itself with animations of `transform`, at the speed of the screen, even when
 * the page of the app is busy or behind another tab. The code only wakes up once
 * a second, for the clock.
 *
 * All the animations read the same clock, the timer in milliseconds. In the air
 * everything moves at SPEED. During the first RUN_S seconds the plane speeds up:
 * the whole ground is then ahead by 1.6 × (5 − t)² points, which is `run` below.
 */
import { CLOCK_H, CLOCK_W, CLOUDS_W, CLOUD_SPEED, GRASS, INK, LAND_W, RUN_S, SPEED, X, clockText, drawClock, drawClouds, drawLand, drawPlane, drawRunway, drawSign, runways, type WidgetScene } from "./runway-widget";

export type Layers = { /** The timer started, stopped or was corrected. */ sync: () => void; stop: () => void };

const CSS = `html,body{margin:0;height:100%;overflow:hidden;background:#0f1116}
#stage{position:absolute;left:0;right:0;overflow:hidden;background:#5cb2c4;contain:strict}
#stage *{position:absolute;left:0;top:0}#stage canvas{display:block;pointer-events:none}
button{padding:0;border:0;background:none;cursor:pointer}#stage button{left:auto}button svg{display:block;width:100%;height:100%}
button:focus-visible{outline:2px solid #1d1d1b;outline-offset:2px}`;
const HIDE = '<svg viewBox="0 0 24 23" style="position:static"><rect x="1" y="1" width="22" height="21" rx="4" fill="#fff" stroke="#1d1d1b" stroke-width="1.8"/><path d="M6 13h12v2H6z" fill="#1d1d1b"/></svg>';
/** Points around the middle of the plane. */
const P = 24;
/** The runways this many seconds away are made ready. */
const SOON_S = 30;

/** `W` × `H`: the size of the picture, in points. It grows with the window. */
export function openLayers(win: Window, W: number, H: number, scene: () => WidgetScene): Layers {
  const doc = win.document;
  doc.title = "Study timer";
  doc.documentElement.lang = "en";
  const style = doc.createElement("style");
  style.textContent = CSS;
  const stage = doc.createElement("div");
  stage.id = "stage";
  doc.head.append(style);
  doc.body.append(stage);
  const still = win.matchMedia("(prefers-reduced-motion: reduce)");

  let k = 1; // pixels of the window per point
  let dpr = 1;
  let [w, h] = [W, H]; // the picture, in points
  let moves: Animation[] = [];
  let ground = doc.createElement("div");
  let clock: HTMLCanvasElement;
  let sign: HTMLCanvasElement;
  let shown = "";
  let signed: string | null = null;
  let tick = 0;
  let size = 0;
  const strips = new Map<string, { el: HTMLElement; move: Animation }>();

  /** Drawn on a canvas of the app's page, because only that page has the letters of the clock. */
  const paint = (el: HTMLCanvasElement, pw: number, ph: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const paper = document.createElement("canvas");
    paper.width = Math.ceil(pw * k * dpr);
    paper.height = Math.ceil(ph * k * dpr);
    const g = paper.getContext("2d")!;
    g.scale(k * dpr, k * dpr);
    draw(g);
    el.width = paper.width;
    el.height = paper.height;
    el.style.width = `${paper.width / dpr}px`;
    el.style.height = `${paper.height / dpr}px`;
    el.getContext("2d")!.drawImage(paper, 0, 0);
    return el;
  };
  const sheet = (pw: number, ph: number, draw: (g: CanvasRenderingContext2D) => void) => paint(doc.createElement("canvas"), pw, ph, draw);
  const animate = (el: Element, frames: Keyframe[], o: KeyframeAnimationOptions) => {
    const a = el.animate(frames, { fill: "both", ...o });
    a.pause();
    return a;
  };
  const shift = (x: number, y = 0) => `translate3d(${x * k}px,${y * k}px,0)`;

  /** A strip that comes back after `wide` points. */
  const loop = (wide: number, speed: number, first: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const el = doc.createElement("div");
    const one = sheet(wide, h, draw);
    el.append(one);
    // Enough of them to fill the window all the time.
    for (let x = wide; x < w + wide; x += wide) {
      const more = doc.createElement("canvas");
      more.width = one.width;
      more.height = one.height;
      more.style.cssText = `width:${one.style.width};height:${one.style.height};left:${x * k}px`;
      more.getContext("2d")!.drawImage(one, 0, 0);
      el.append(more);
    }
    const duration = (wide / speed) * 1000;
    // `first`: how far it is when the timer starts.
    moves.push(animate(el, [{ transform: shift(0) }, { transform: shift(-wide) }], { duration, iterations: Infinity, iterationStart: (((first / wide) % 1) + 1) % 1 }));
    return el;
  };
  const plane = (scale: number, color: string) => sheet(2 * P, 2 * P, (g) => drawPlane(g, P, P, scale, color));

  const build = () => {
    dpr = win.devicePixelRatio || 1;
    const [vw, vh] = [win.innerWidth || W, win.innerHeight || H];
    size = vw * 1e5 + vh + dpr / 100;
    k = Math.min(vh / H, vw / W);
    w = vw / k;
    // In a tall window, the picture stays in the middle.
    h = Math.max(H, Math.min(99, vh / k));
    stage.style.height = `${h * k}px`;
    stage.style.top = `${Math.max(0, (vh - h * k) / 2)}px`;
    for (const a of moves) a.cancel();
    for (const s of strips.values()) s.move.cancel();
    moves = [];
    strips.clear();
    stage.replaceChildren();

    ground = doc.createElement("div");
    ground.append(loop(LAND_W, SPEED, (-SPEED * RUN_S) / 2, (g) => drawLand(g, h)));
    const ahead = (SPEED * RUN_S) / 2;
    const run = animate(ground, [{ transform: shift(-ahead) }, { transform: shift(0) }], { duration: RUN_S * 1000, easing: "cubic-bezier(.3333,.6667,.6667,1)" });
    // The take-off, a little before the end of the runway.
    const up = { delay: 9000, duration: 5000, easing: "cubic-bezier(.3333,0,.6667,1)" };
    const y = h - 15;
    const shadow = plane(1.9, "rgb(20,25,35)");
    const at = (el: HTMLElement, dy = 0) => Object.assign(el.style, { left: `${(X - P) * k}px`, top: `${(y - P + dy) * k}px` });
    at(shadow, 1);
    // Drawn at its largest, so that it stays sharp.
    const body = sheet(2 * P, 2 * P, (g) => {
      drawPlane(g, P, P, 2.15, INK);
      drawPlane(g, P, P, 1.87, "#fff");
    });
    at(body);
    const clouds = loop(CLOUDS_W, SPEED * CLOUD_SPEED, ((-SPEED * RUN_S) / 2) * CLOUD_SPEED, (g) => drawClouds(g, h));
    moves.push(
      run,
      animate(shadow, [{ transform: shift(0), opacity: 0.38 }, { transform: shift(5, 7), opacity: 0.26 }], up),
      animate(body, [{ transform: "scale(.884)" }, { transform: "scale(1)" }], up),
      animate(clouds, [{ opacity: 0 }, { opacity: 1 }], { delay: 11000, duration: 600 }),
    );
    clock = doc.createElement("canvas");
    clock.setAttribute("role", "img");
    clock.setAttribute("aria-label", "Study timer");
    Object.assign(clock.style, { left: `${5 * k}px`, top: `${4 * k}px` });
    sign = doc.createElement("canvas");
    Object.assign(sign.style, { left: `${162 * k}px`, top: `${7 * k}px` });
    shown = "";
    signed = null;
    const hide = doc.createElement("button");
    hide.type = "button";
    hide.title = "Hide the timer";
    hide.setAttribute("aria-label", "Hide the timer");
    hide.innerHTML = HIDE;
    Object.assign(hide.style, { width: `${24 * k}px`, height: `${23 * k}px`, right: `${8 * k}px`, top: `${6 * k}px` });
    hide.onclick = () => win.close();
    stage.append(ground, shadow, clouds, body, clock, sign, hide);
    sync();
  };

  /** The runways that come soon, and the letters of the last airport. */
  const strip = (now: WidgetScene) => {
    const { list, last } = runways(now);
    const keep = new Set<string>();
    for (const r of list) {
      const wide = r.len + 2 * GRASS;
      // It crosses the window from x0 to x1, during `duration`.
      const [x0, x1] = [w + 1, -wide - 1];
      const delay = ((r.at - r.len / 2 - GRASS - x0) / SPEED + RUN_S / 2) * 1000;
      const duration = ((x0 - x1) / SPEED) * 1000;
      if (now.sec * 1000 > delay + duration || now.sec * 1000 < delay - SOON_S * 1000) continue;
      const key = `${r.at} ${r.code}`;
      keep.add(key);
      if (strips.has(key)) continue;
      const el = sheet(wide, h, (g) => drawRunway(g, r.len, r.code, h));
      const move = animate(el, [{ transform: shift(x0) }, { transform: shift(x1) }], { delay, duration });
      ground.append(el);
      strips.set(key, { el, move });
      follow([move], now);
    }
    for (const [key, s] of strips)
      if (!keep.has(key)) {
        s.move.cancel();
        s.el.remove();
        strips.delete(key);
      }
    const code = last?.code ?? now.from;
    if (code !== signed) {
      signed = code;
      sign.hidden = !code || w <= 236;
      if (code) paint(sign, 44, 21, (g) => drawSign(g, code, 0, 0));
    }
  };

  /** Puts the animations at the time of the timer. A few hundredths of a second are left alone: nobody sees them, but a jump shows. */
  const follow = (list: Animation[], now: WidgetScene) => {
    const stop = now.paused || still.matches;
    const t = (still.matches ? Math.floor(now.sec) : now.sec) * 1000;
    for (const a of list) {
      const end = Number(a.effect!.getComputedTiming().endTime);
      if (t >= end) {
        // Over, such as the take-off. play() would start it again.
        a.pause();
        a.currentTime = end;
        continue;
      }
      if (stop || a.playState !== "running" || Math.abs(Number(a.currentTime) - t) > 80) a.currentTime = t;
      if (stop) a.pause();
      else if (a.playState !== "running") a.play();
    }
  };

  const face = (now: WidgetScene) => {
    const text = clockText(now.sec);
    const key = `${text} ${now.paused}`;
    if (key === shown) return;
    shown = key;
    paint(clock, CLOCK_W, CLOCK_H, (g) => drawClock(g, text, 0, 0, 1, now.paused));
  };

  function sync() {
    win.clearTimeout(tick);
    if (win.closed) return;
    const now = scene();
    face(now);
    strip(now);
    follow([...moves, ...[...strips.values()].map((s) => s.move)], now);
    // Just after the next second. The timers of this window are not slowed down, those of the page behind are.
    if (!now.paused) tick = win.setTimeout(sync, 1000 - ((now.sec * 1000) % 1000) + 4);
  }

  let wait = 0;
  const resize = () => {
    win.clearTimeout(wait);
    wait = win.setTimeout(() => {
      if (size !== (win.innerWidth || W) * 1e5 + (win.innerHeight || H) + (win.devicePixelRatio || 1) / 100) build();
    }, 60);
  };
  win.addEventListener("resize", resize);
  build();
  return {
    sync,
    stop: () => {
      win.clearTimeout(tick);
      win.clearTimeout(wait);
      for (const a of moves) a.cancel();
    },
  };
}
