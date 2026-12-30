/**
 * The planes of the friends' zone, seen from the zone: who stands where, who is
 * rolling, and who waits. Like at a small real airport, only one plane moves
 * at a time: the next one lands or is pushed back when the way is free again.
 * So two planes can never meet on the ring or the runway. Pure code, no drawing.
 */
import { getModel } from "./iso";
import { planZoneMove, type Flight, type FlightPose } from "./flight";
import type { ZoneMember } from "./friends-zone";
import type { ZoneGuest } from "./zone";
import { zonePlan, type ZonePlan } from "./zone";
import { guestOf, zoneEnd, zoneStart } from "./zone-scene";

/** Seconds for the crew to come to the plane or to leave it, and for the walk to the fire. */
export const SERVE_S = 3.6;
/** Not drawn for this long (a hidden page): show how it is now, without playing everything again. */
const STALE_S = 10;

type Person = Pick<ZoneMember, "username" | "me" | "gate" | "arrived" | "plane">;
type Stand = { p: Person; gate: number; phase: "wait" | "in" | "parked" | "undock" | "out"; /** When this phase began. */ at: number };
export type Mover = { p: Person; flight: Flight; t: number; pose: FlightPose };

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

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
        } else if (s.phase === "wait") s.gate = p.gate;
        else this.ask(p.username);
        continue;
      }
      const there = p.me || (first && p.arrived);
      this.stands.set(p.username, { p, gate: p.gate, phase: there ? "parked" : "wait", at: p.me && landing ? now : now - 60 });
      if (!there) this.queue.push(p.username);
    }
    const names = new Set(members.map((p) => p.username));
    for (const [name, s] of [...this.stands])
      if (!names.has(name)) {
        if (s.phase === "wait") {
          this.stands.delete(name);
          this.queue = this.queue.filter((q) => q !== name);
        } else this.ask(name);
      }
  }

  /** Wait for the way out. Departures go before arrivals, which may need the gate. */
  private ask(name: string) {
    const s = this.stands.get(name)!;
    if (this.queue.includes(name) || s.phase === "undock" || s.phase === "out") return;
    const i = this.queue.findIndex((q) => this.stands.get(q)?.phase === "wait");
    this.queue.splice(i < 0 ? this.queue.length : i, 0, name);
  }

  /** Bring everything to this moment. */
  tick(now: number): { guests: ZoneGuest[]; mover: Mover | null } {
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
        this.stands.set(who, { p, gate: p.gate, phase: "wait", at: now });
        this.queue.push(who);
      }
    }
    const busy = this.flight || [...this.stands.values()].some((s) => s.phase === "undock");
    if (!busy) {
      // The airport only grows or shrinks while nobody moves.
      const need = Math.max(this.gates, ...[...this.stands.values()].map((s) => s.gate + 1));
      if (need !== this.plan.gates) this.plan = zonePlan(need);
      const name = this.queue.shift();
      const s = name ? this.stands.get(name) : undefined;
      if (s?.phase === "wait") {
        // Somebody still stands there: after them.
        if ([...this.stands.values()].some((o) => o !== s && o.gate === s.gate && o.phase !== "wait")) this.queue.push(name!);
        else {
          Object.assign(s, { phase: "in", at: now });
          this.flight = { who: name!, at: now, flight: planZoneMove({ arrive: zoneEnd(this.plan, s.gate, getModel(s.p.plane.model, 1).length) }) };
        }
      } else if (s) Object.assign(s, { phase: "undock", at: Math.max(now - 0.001, s.at + SERVE_S) });
    }
    for (const [who, s] of this.stands)
      if (s.phase === "undock" && now - s.at >= SERVE_S) {
        Object.assign(s, { phase: "out", at: now });
        this.flight = { who, at: now, flight: planZoneMove({ leave: zoneStart(this.plan, s.gate, getModel(s.p.plane.model, 1).length) }) };
      }
    const guests = [...this.stands.values()]
      .filter((s) => s.phase !== "wait")
      .map((s) => {
        const e = (now - s.at) / SERVE_S;
        const rolls = s.phase === "in" || s.phase === "out";
        const on = rolls ? 0 : s.phase === "undock" ? 1 - ease(e) : ease(e);
        return guestOf(s.p, s.gate, on, !rolls, rolls ? 0 : Math.max(0, Math.min(1, s.phase === "undock" ? 1 - e : e)));
      });
    const f = this.flight;
    const t = f ? now - f.at : 0;
    return { guests, mover: f ? { p: this.stands.get(f.who)!.p, flight: f.flight, t, pose: f.flight.at(t) } : null };
  }

  /** The gate somebody stands at, or null while they roll or wait. */
  gateOf(name: string) {
    const s = this.stands.get(name);
    return s && (s.phase === "parked" || s.phase === "undock") ? s.gate : null;
  }
  /** Something moves, or a crew is at work: draw smoothly. */
  lively(now: number) {
    return !!this.flight || this.queue.length > 0 || [...this.stands.values()].some((s) => s.phase === "undock" || now - s.at < SERVE_S + 0.2);
  }
}
