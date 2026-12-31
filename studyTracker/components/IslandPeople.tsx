"use client";
import { useEffect, useState } from "react";
import Dialog from "./Dialog";
import Padlock from "./Padlock";
import { api } from "@/lib/client";
import type { IslandInfo } from "@/lib/private-islands";
import type { Invitable } from "@/lib/zone-invites";

/** Who may come to a private island that stays. Its owner invites and removes people, gives it another name, or deletes it. The others can leave it. */
export default function IslandPeople({ id, onChange, onGone, onClose }: { id: number; /** The name or the people changed. */ onChange?: () => void; /** I left it, or deleted it. */ onGone: () => void; onClose: () => void }) {
  const [info, setInfo] = useState<IslandInfo | null>(null);
  const [friends, setFriends] = useState<Invitable[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Clicked once: a second click does it. */
  const [sure, setSure] = useState("");
  useEffect(() => {
    api<IslandInfo>(`/api/island?id=${id}`).then((i) => (setInfo(i), setName(i.name)), (e: Error) => setError(e.message));
    api<{ friends: Invitable[] }>("/api/zone?friends=all").then((r) => setFriends(r.friends), () => {});
  }, [id]);
  const send = async (body: object) => {
    setBusy(true);
    setError("");
    setSure("");
    try {
      const i = await api<IslandInfo>("/api/island", "POST", { id, ...body });
      setBusy(false);
      if ("leave" in body || "delete" in body) return onGone();
      setInfo(i);
      setName(i.name);
      onChange?.();
    } catch (e) {
      setBusy(false);
      setError((e as Error).message);
    }
  };
  const others = friends.filter((f) => !info?.people.some((p) => p.username === f.username));
  const full = !!info && info.people.length >= info.max;
  const twice = (key: string, text: string, body: object) => (
    <button type="button" className="btn ghost sm" disabled={busy} style={sure === key ? { color: "var(--danger)" } : undefined} onClick={() => (sure === key ? send(body) : setSure(key))}>
      {sure === key ? "Click again" : text}
    </button>
  );
  return (
    <Dialog label="People of this island" className="island-people" onClose={onClose}>
      <div className="between">
        <h2>
          <Padlock />
          {info?.name ?? "Private island"}
        </h2>
        <button type="button" className="x" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      {info?.mine && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            send({ name });
          }}
        >
          <input className="in" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} aria-label="Name of the island" />
          <button className="btn" disabled={busy || !name.trim() || name.trim() === info.name}>
            Rename
          </button>
        </form>
      )}
      {info && (
        <>
          <span className="pass-lbl">
            People · {info.people.length} of {info.max}
          </span>
          <ul>
            {info.people.map((p) => (
              <li key={p.username}>
                <span>
                  <b>{p.me ? "You" : p.name}</b>
                  <span className="lbl">{p.owner ? "Owner" : p.been ? "Comes when they like" : p.demo ? "Example friend" : "Invited, not been here yet"}</span>
                </span>
                {info.mine && !p.owner && twice(p.username, "Remove", { remove: p.username })}
              </li>
            ))}
          </ul>
        </>
      )}
      {info?.mine && others.length > 0 && (
        <>
          <span className="pass-lbl">Invite a friend</span>
          <ul>
            {others.map((f) => (
              <li key={f.username}>
                <span>
                  <b>{f.name}</b>
                  {f.demo && <span className="lbl">Example friend</span>}
                </span>
                <button type="button" className="btn sm" disabled={busy || full} onClick={() => send({ invite: f.username })} aria-label={`Invite ${f.name}`}>
                  Invite
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {info && (
        <div className="between island-end">
          <span className="lbl">{info.mine ? "You invite a friend once. After that they fly here when they like." : "Only the owner invites people."}</span>
          {info.mine ? twice("delete", "Delete island", { delete: true }) : twice("leave", "Leave this island", { leave: true })}
        </div>
      )}
      {sure === "delete" && <p className="error">The island and its logbook are erased for everybody.</p>}
    </Dialog>
  );
}
