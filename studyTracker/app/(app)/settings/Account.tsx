"use client";
import { useEffect, useState } from "react";
import { BASE_PATH } from "@/config/base-path";
import type { Settings } from "@/lib/data";
import { api } from "@/lib/client";
import { MIN_PASSWORD } from "@/config/accounts";
import { fmtAgo, fmtDate } from "@/lib/time";
import { desktopState, useSocial } from "@/components/SocialProvider";
import { useSave } from "./SettingsView";

export type AccountInfo = { username: string; admin: boolean; since: string; logins: { device: string; created_at: number; used_at: number; current: boolean }[] };

export default function Account({ account, settings }: { account: AccountInfo; settings: Settings }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [studying, setStudying] = useState(settings.shareStudying);
  const [course, setCourse] = useState(settings.shareCourse);
  const [notify, setNotify] = useState(settings.notifyFriends);
  const [desktop, setDesktop] = useState<NotificationPermission | "none">("none");
  useEffect(() => setDesktop(desktopState()), []);
  const { reload } = useSocial();
  const news = useSave();
  const [gone, setGone] = useState<string | null>(null);
  const pass = useSave();
  const share = useSave();
  const devices = useSave();
  const del = useSave();
  const put = (patch: Partial<Settings>) => share.run(() => api("/api/settings", "PUT", patch));

  return (
    <div className="col" style={{ maxWidth: 640 }}>
      <section className="card col" style={{ gap: 14 }}>
        <div>
          <h2 style={{ marginBottom: 6 }}>@{account.username}</h2>
          <div className="lbl">
            {account.admin ? "Admin" : "Member"} since {fmtDate(new Date(account.since))}. Friends add you with this username.
          </div>
        </div>
        <button className="btn ghost" type="button" style={{ alignSelf: "flex-start" }} onClick={async () => { await api("/api/auth/logout", "POST", {}).catch(() => {}); window.location.assign(`${BASE_PATH}/login`); }}>
          Log out
        </button>
        <span className="lbl">A running session goes on while you are logged out.</span>
      </section>

      <section className="card col" style={{ gap: 12 }}>
        <h2 style={{ margin: 0 }}>What friends see</h2>
        <p className="lbl" style={{ margin: 0 }}>
          Friends always see your airport, your planes and your hours. They never see your notes.
        </p>
        <label className="check">
          <input type="checkbox" checked={studying} onChange={(e) => { setStudying(e.target.checked); put({ shareStudying: e.target.checked }); }} />
          Show the follow-me car with my timer next to my plane while I study
        </label>
        <label className="check">
          <input type="checkbox" checked={course} disabled={!studying} onChange={(e) => { setCourse(e.target.checked); put({ shareCourse: e.target.checked }); }} />
          Show which course and activity I am studying
        </label>
        {share.status}
      </section>

      <section className="card col" style={{ gap: 12 }}>
        <h2 style={{ margin: 0 }}>Notifications</h2>
        <label className="check">
          <input type="checkbox" checked={notify} onChange={(e) => { const on = e.target.checked; setNotify(on); news.run(async () => { await api("/api/settings", "PUT", { notifyFriends: on }); await reload(); }); }} />
          Tell me when a friend starts studying
        </label>
        {notify && desktop === "default" && (
          <button className="btn ghost" type="button" style={{ alignSelf: "flex-start" }} onClick={async () => setDesktop(await Notification.requestPermission())}>
            Also show them on this computer
          </button>
        )}
        {notify && (desktop === "granted" || desktop === "denied") && (
          <span className="lbl">{desktop === "granted" ? "This browser also shows them outside the page, while the app is open in a tab." : "This browser blocks notifications outside the page. You can allow them in its site settings."}</span>
        )}
        {news.status}
      </section>

      <form
        className="card col"
        style={{ gap: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          pass.run(async () => {
            await api("/api/auth/password", "POST", { current, password: next });
            setCurrent("");
            setNext("");
          }, "Password changed. Your other devices are logged out.");
        }}
      >
        <h2 style={{ margin: 0 }}>Change password</h2>
        <input type="hidden" autoComplete="username" value={account.username} readOnly />
        <label className="field">
          Current password
          <input className="in" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label className="field">
          New password
          <input className="in" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
        <div className="row wrap">
          <button className="btn" disabled={pass.busy}>
            Change password
          </button>
          {pass.status}
        </div>
      </form>

      <section className="card">
        <h2>Your devices</h2>
        <table className="t">
          <tbody>
            {account.logins.map((l, i) => (
              <tr key={i}>
                <td>{l.device}</td>
                <td className="lbl" style={{ textAlign: "right" }}>
                  {l.current ? "This device" : `Used ${fmtAgo(new Date(l.used_at))}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {account.logins.length > 1 && (
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button className="btn ghost" type="button" disabled={devices.busy} onClick={() => devices.run(() => api("/api/auth/logins", "DELETE", {}), "Other devices are logged out")}>
              Log out the other devices
            </button>
            {devices.status}
          </div>
        )}
      </section>

      <section className="card col" style={{ gap: 12 }}>
        <h2 style={{ margin: 0 }}>Delete account</h2>
        <p style={{ margin: 0, lineHeight: 1.5 }}>This deletes your sessions, courses, friends and messages for good. Export a backup first in the Data tab.</p>
        {gone === null ? (
          <button className="btn danger-soft" type="button" style={{ alignSelf: "flex-start" }} onClick={() => setGone("")}>
            Delete my account
          </button>
        ) : (
          <form
            className="row wrap"
            onSubmit={(e) => {
              e.preventDefault();
              del.run(async () => {
                await api("/api/account", "DELETE", { password: gone });
                window.location.assign(`${BASE_PATH}/login`);
              }, "Deleted");
            }}
          >
            <input className="in" style={{ maxWidth: 240 }} type="password" autoComplete="current-password" autoFocus required placeholder="Your password" aria-label="Your password" value={gone} onChange={(e) => setGone(e.target.value)} />
            <button className="btn danger" disabled={del.busy}>
              Delete for good
            </button>
            <button className="btn ghost" type="button" onClick={() => setGone(null)}>
              Keep it
            </button>
            {del.status}
          </form>
        )}
      </section>
    </div>
  );
}
