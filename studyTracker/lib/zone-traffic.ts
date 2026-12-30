/**
 * The planes of the friends' zone, seen from the zone: who stands where, who is
 * rolling, and who waits. Like at a small real airport, only one plane moves
 * at a time: the next one lands or is pushed back when the way is free again.
 * Planes that come at the same moment circle over the zone, one above the
 * other, and land in the order in which they asked (see askToLand in
 * lib/friends-zone.ts). So two planes can never meet on the ring or the runway.
 * Pure code, no drawing.
 */
import { getModel } from "./iso";
import { HOLD_LIFT, HOLD_STEP, HOLD_V, holdPose, planFromHold, planToHold, planZoneMove, type Flight, type FlightPose } from "./flight";
import type { ZoneMember } from "./friends-zone";
import type { ZoneGuest } from "./zone";
import { ZONE_HOLD, zonePlan, type ZonePlan } from "./zone";
import { guestOf, zoneEnd, zoneStart } from "./zone-scene";

/** Seconds for the crew to come to the plane or to leave it, and for the walk to the fire. */
export const SERVE_S = 3.6;
/** Not drawn for this long (a hidden page): show how it is now, without playing everything again. */
const STALE_S = 10;

type Person = Pick<ZoneMember, "username" | "me" | "gate" | "arrived" | "air" | "line" | "plane">;
/** In the sky: on the way to the circle (`entry`), then on it. */
type Sky = { entry: Flight | null; at: number; /** On the circle: the angle at second `at`. */ angle: number; /** Added to the height of the entry, and the height on the circle. */ lift: number };
/** `wait` without `sky`: still far away, or about to come straight in. */
type Stand = { p: Person; gate: number; phase: "wait" | "in" | "parked" | "undock" | "out"; /** When this phase began. */ at: number; sky?: Sky; /** Rolling in: it has touched the runway. */ touched?: boolean };
/** A plane that moves. `left`: seconds until it stops (long, while it waits in the sky). `rolls`: on its way to a gate or from it. */
export type Mover = { p: Person; pose: FlightPose; left: number; rolls: boolean };

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** Planes come from here. */
const FAR: FlightPose = { x: 190, y: -150, lift: 0, heading: Math.PI, phase: "air" };

export class ZoneTraffic {
  plan: ZonePlan;
  private stands = new Map<string, Stand>();
  private queue: string[] = [];
  private latest: Person[] = [];
  private gates: number;
  private flight: { who: string; flight: Flight; at: number } | null = null;
  private seen = -1e9;

  constructor(gates: number) {
    this.gates = gates;
    this.plan = zonePlan(gates);
  }

  /** The newest list of the server. `landing`: my own plane comes to its gate just now, so the crew still has to come. */
  sync(members: Person[], gates: number, now: number, landing = false) {
    const first = now - this.seen > STALE_S;
    this.latest = members;
    this.gates = gates;
    if (first) {
      this.stands.clear();
      this.queue = [];
      this.flight = null;
      this.plan = zonePlan(gates);
      this.seen = now;
    }
    for (const p of members) {
      const s = this.stands.get(p.username);
      if (s) {
        // Another gate: leave this one first, then come back to the new one.
        if (s.gate === p.gate) {
          // A new plane is only taken over at the gate.
          if (s.phase === "parked" || s.phase === "wait") s.p = p;
          if (s.phase === "parked") this.queue = this.queue.filter((q) => q !== p.username);
        } else if (s.phase === "wait") Object.assign(s, { gate: p.gate, p });
        else this.ask(p.username);
        if (s.phase === "wait") this.near(s, now, false);
        continue;
      }
      const there = p.me || (first && p.arrived);
      const fresh: Stand = { p, gate: p.gate, phase: there ? "parked" : "wait", at: p.me && landing ? now : now - 60 };
      this.stands.set(p.username, fresh);
      if (!there) this.near(fresh, now, first);
    }
    const names = new Set(members.map((p) => p.username));
    for (const [name, s] of [...this.stands])
      if (!names.has(name)) {
        if (s.phase === "wait") {
          this.stands.delete(name);
          this.queue = this.queue.filter((q) => q !== name);
        } else this.ask(name);
      }
    // Those in the sky in the order of the server (a plane that has arrived there already comes first).
    const wait = this.queue.filter((q) => this.stands.get(q)?.phase === "wait");
    const order = (q: string) => this.stands.get(q)!.p.line;
    wait.sort((a, b) => order(a) - order(b));
    this.queue = [...this.queue.filter((q) => this.stands.get(q)?.phase !== "wait"), ...wait];
  }

  /** Close to the zone: from now on this plane is in the queue. */
  private near(s: Stand, now: number, already: boolean) {
    const { username, air } = s.p;
    if (air === "far" || this.queue.includes(username)) return;
    this.queue.push(username);
    // It was circling before I looked.
    if (already && air === "waiting") s.sky = { entry: null, at: now, angle: this.queue.length * 2.4, lift: this.height(this.queue.length - 1) };
  }
  private height = (place: number) => HOLD_LIFT + Math.max(0, place) * HOLD_STEP;

  /** Wait for the way out. Departures go before arrivals, which may need the gate. */
  private ask(name: string) {
    const s = this.stands.get(name)!;
    if (this.queue.includes(name) || s.phase === "undock" || s.phase === "out") return;
    const i = this.queue.findIndex((q) => this.stands.get(q)?.phase === "wait");
    this.queue.splice(i < 0 ? this.queue.length : i, 0, name);
  }

  /** Where a plane in the sky is. */
  private skyPose(k: Sky, now: number): FlightPose {
    const e = now - k.at;
    if (k.entry && e < k.entry.duration) return { ...k.entry.at(e), lift: k.lift };
    return holdPose(ZONE_HOLD, k.angle + (Math.max(0, e - (k.entry?.duration ?? 0)) * HOLD_V) / ZONE_HOLD.r, k.lift);
  }

  /** Is a plane on the runway or the ring? */
  get busy() {
    return !!this.flight;
  }

  /** Bring everything to this moment. `closed`: my own plane lands now (on the friends map), so nobody else starts to move. */
  tick(now: number, closed = false): { guests: ZoneGuest[]; movers: Mover[] } {
    const dt = Math.min(0.2, Math.max(0, now - this.seen));
    this.seen = now;
    if (this.flight && now - this.flight.at >= this.flight.flight.duration) {
      const { who } = this.flight;
      const s = this.stands.get(who)!;
      this.flight = null;
      if (s.phase === "in") Object.assign(s, { phase: "parked", at: now });
      else this.stands.delete(who);
      // It left while it was still rolling in, or only changed gates.
      const p = this.latest.find((q) => q.username === who);
      if (s.phase === "parked" && p?.gate !== s.gate) this.ask(who);
      if (s.phase === "out" && p) {
        const back: Stand = { p, gate: p.gate, phase: "wait", at: now };
        this.stands.set(who, back);
        this.near(back, now, false);
      }
    }
    const undocks = [...this.stands.values()].some((s) => s.phase === "undock");
    if (!this.flight && !undocks && !closed) {
      // The airport only grows or shrinks while nobody moves.
      const need = Math.max(this.gates, ...[...this.stands.values()].map((s) => s.gate + 1));
      if (need !== this.plan.gates) this.plan = zonePlan(need);
      const free = (s: Stand) => ![...this.stands.values()].some((o) => o !== s && o.gate === s.gate && o.phase !== "wait");
      // The first who may go: somebody who leaves, or the next one cleared to land at a free gate.
      const i = this.queue.findIndex((q) => {
        const s = this.stands.get(q)!;
        return s.phase !== "wait" || (s.p.air !== "waiting" && free(s));
      });
      if (i >= 0) {
        const [name] = this.queue.splice(i, 1);
        const s = this.stands.get(name)!;
        if (s.phase === "wait") {
          const end = zoneEnd(this.plan, s.gate, getModel(s.p.plane.model, 1).length);
          this.flight = { who: name, at: now, flight: s.sky ? planFromHold(this.skyPose(s.sky, now), end, ZONE_HOLD.r) : planZoneMove({ arrive: end }) };
          Object.assign(s, { phase: "in", at: now, sky: undefined, touched: false });
        } else Object.assign(s, { phase: "undock", at: Math.max(now - 0.001, s.at + SERVE_S) });
      }
    }
    for (const [who, s] of this.stands)
      if (s.phase === "undock" && now - s.at >= SERVE_S) {
        Object.assign(s, { phase: "out", at: now });
        this.flight = { who, at: now, flight: planZoneMove({ leave: zoneStart(this.plan, s.gate, getModel(s.p.plane.model, 1).length) }) };
      }

    /* The queue in the sky: everybody goes one step down when the first one lands. */
    const movers: Mover[] = [];
    let ahead: number | null = null;
    this.queue
      .filter((q) => this.stands.get(q)!.phase === "wait")
      .forEach((q, place, all) => {
        const s = this.stands.get(q)!;
        if (!s.sky) {
          const lift = this.height(place);
          const { flight, angle } = planToHold({ ...FAR, x: FAR.x + place * 80, lift }, ZONE_HOLD, lift);
          s.sky = { entry: flight, at: now, angle, lift };
        }
        s.sky.lift += (this.height(place) - s.sky.lift) * (1 - Math.exp(-dt * 0.9));
        const pose = this.skyPose(s.sky, now);
        // Spread around the circle: a little faster or slower until the distance to the one ahead is right.
        const on = Math.atan2(pose.y - ZONE_HOLD.y, pose.x - ZONE_HOLD.x);
        if (ahead !== null && (!s.sky.entry || now - s.sky.at > s.sky.entry.duration)) {
          const off = ahead - (Math.PI * 2) / Math.max(3, all.length) - on;
          s.sky.angle += Math.max(-0.4 * dt, Math.min(0.4 * dt, Math.atan2(Math.sin(off), Math.cos(off))));
        }
        ahead = on;
        movers.push({ p: s.p, pose, left: 99, rolls: false });
      });
    const f = this.flight;
    if (f) movers.push({ p: this.stands.get(f.who)!.p, pose: f.flight.at(now - f.at), left: f.flight.duration - (now - f.at), rolls: true });

    const guests = [...this.stands.values()]
      .filter((s) => s.phase !== "wait")
      .map((s) => {
        const e = (now - s.at) / SERVE_S;
        const rolls = s.phase === "in" || s.phase === "out";
        const on = rolls ? 0 : s.phase === "undock" ? 1 - ease(e) : ease(e);
        const low = !rolls || movers[movers.length - 1].pose.lift < 0.05;
        if (s.phase === "in" && low) s.touched = true;
        return guestOf(s.p, s.gate, on, !rolls, rolls ? 0 : Math.max(0, Math.min(1, s.phase === "undock" ? 1 - e : e)), s.phase === "in" ? !!s.touched : low);
      });
    return { guests, movers };
  }

  /** The gate somebody stands at, or null while they roll or wait. */
  gateOf(name: string) {
    const s = this.stands.get(name);
    return s && (s.phase === "parked" || s.phase === "undock") ? s.gate : null;
  }
  /** Planes in the queue in the sky. */
  get inSky() {
    return this.queue.filter((q) => this.stands.get(q)?.phase === "wait").length;
  }
  /** Something moves, or a crew is at work: draw smoothly. */
  lively(now: number) {
    return !!this.flight || this.queue.length > 0 || [...this.stands.values()].some((s) => s.phase === "undock" || now - s.at < SERVE_S + 0.2);
  }
}
