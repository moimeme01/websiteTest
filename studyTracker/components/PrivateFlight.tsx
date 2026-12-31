"use client";
import { useEffect, useState } from "react";
import Dialog from "./Dialog";
import { api } from "@/lib/client";
import type { Invitable } from "@/lib/zone-invites";

/** One plane per gate, mine included (MAX_GATES in lib/friends-zone.ts). */
const SEATS = 12;
const STATE = { studying: "Studying", break: "On a break", online: "Online", away: "Away" };
const first = (name: string) => name.split(" ")[0];

/** The boarding pass of a private flight: give a seat to each friend who may come. */
export default function PrivateFlight({ onFly, onBack, onClose }: { onFly: (guests: string[], name: string | null) => void; onBack: () => void; onClose: () => void }) {
  const [list, setList] = useState<Invitable[] | null>(null);
  const [guests, setGuests] = useState<Invitable[]>([]);
  /** It stays, under this name. */
  const [stays, setStays] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ friends: Invitable[] }>("/api/zone?friends=all").then((r) => setList([...r.friends].sort((a, b) => Number(a.demo) - Number(b.demo))), (e: Error) => setError(e.message));
  }, []);
  const has = (f: Invitable) => guests.some((g) => g.username === f.username);
  const turn = (f: Invitable) => setGuests((g) => (has(f) ? g.filter((x) => x.username !== f.username) : g.length < SEATS - 1 ? [...g, f] : g));
  return (
    <Dialog label="Private flight" className="private-flight" onClose={onClose}>
      <div className="pass-head">
        <span>PRIVATE FLIGHT</span>
        <button type="button" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="flight-body">
        <div className="flight-list">
          <span className="pass-lbl" id="flight-who">
            Who comes with you?
          </span>
          {list?.length === 0 && <p className="lbl">Add a friend first, on the Friends page.</p>}
          <ul aria-labelledby="flight-who">
            {list?.map((f) => (
              <li key={f.username}>
                <button type="button" role="checkbox" aria-checked={has(f)} disabled={!has(f) && guests.length >= SEATS - 1} onClick={() => turn(f)}>
                  <span className="tick" aria-hidden="true">
                    {has(f) && "✓"}
                  </span>
                  <span>
                    <b>{f.name}</b>
                    <span className="lbl">{f.demo ? `Example friend · ${STATE[f.status.kind]}` : STATE[f.status.kind]}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="flight-stub">
          <span className="pass-lbl">Seats</span>
          <div className="seats">
            {Array.from({ length: SEATS }, (_, i) => {
              if (!i)
                return (
                  <span key="me" className="seat on">
                    You
                  </span>
                );
              const g = guests[i - 1];
              return g ? (
                <button key={g.username} type="button" className="seat on" onClick={() => turn(g)} title={`${g.name}: click to free this seat`} aria-label={`Free the seat of ${g.name}`}>
                  {first(g.name).slice(0, 5)}
                </button>
              ) : (
                <span key={i} className="seat" />
              );
            })}
          </div>
          <button type="button" className="flight-stay" role="checkbox" aria-checked={stays} onClick={() => setStays(!stays)}>
            <span className="tick" aria-hidden="true">
              {stays && "✓"}
            </span>
            <span>
              <b>Keep this island</b>
              It stays when everybody has left.
            </span>
          </button>
          {stays && <input className="in" autoFocus value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Name of the island" aria-label="Name of the island" />}
          <p className="lbl">{stays ? "You invite a friend once. After that they fly there when they like. The island has its own logbook." : "They get the invitation when you take off. Only they see the island."}</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn ghost" onClick={onBack}>
              Back
            </button>
            <button type="button" className="btn go" disabled={stays ? !name.trim() : !guests.length} onClick={() => onFly(guests.map((g) => g.username), stays ? name.trim() : null)}>
              Take off
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
