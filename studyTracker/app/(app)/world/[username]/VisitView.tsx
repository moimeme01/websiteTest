"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ChatBox from "@/components/ChatBox";
import GateDuo, { bubblesOf } from "@/components/GateDuo";
import Island from "@/components/Island";
import StatusTag from "@/components/StatusTag";
import WorldMap from "@/components/WorldMap";
import { useGateChat } from "@/components/useGateChat";
import { useTimer } from "@/components/TimerProvider";
import type { WorldAirport } from "@/lib/social";
import { fmtDuration } from "@/lib/time";

export default function VisitView({ me, friend, landed }: { me: WorldAirport; friend: WorldAirport; landed: boolean }) {
  const router = useRouter();
  const [home, setHome] = useState(false);
  const { myStatus } = useTimer();
  const chat = useGateChat(home ? null : friend.username, true, friend.status, () => router.replace(`/?meet=${encodeURIComponent(friend.username)}`));
  const status = chat.status ?? friend.status;
  const first = friend.name.split(" ")[0];
  const p = friend.plane;

  // A reload should not land again.
  useEffect(() => {
    if (landed) window.history.replaceState(null, "", window.location.pathname);
  }, [landed]);

  if (home)
    return (
      <div className="world-wrap">
        <WorldMap airports={[me, friend]} plane={me.plane} flight={{ from: friend.username, to: me.username }} onArrived={() => router.push("/world")} />
      </div>
    );

  return (
    <>
      <div className="row wrap visit-head">
        <StatusTag status={status} />
        {friend.demo && <span className="chip">Example friend</span>}
        {p.war && (
          <span className="chip war">
            {p.war.period} · {p.war.branch}
          </span>
        )}
        <span className="grow" />
        <button type="button" className="btn ghost sm" onClick={() => router.push("/world")}>
          World map
        </button>
        <button type="button" className="btn sm" onClick={() => setHome(true)}>
          Fly home
        </button>
      </div>

      <div className="split visit">
        <div className="wide col">
          <GateDuo
            arrive={landed}
            host={{ name: friend.name, plane: p, status, bubbles: bubblesOf(chat.messages, false), typing: chat.typing }}
            visitor={{ name: me.name, plane: me.plane, status: myStatus, bubbles: bubblesOf(chat.messages, true), mine: true }}
          />
        </div>
        <aside className="side col">
          <ChatBox name={friend.name} host={false} messages={chat.messages} typing={chat.typing} studying={status.kind === "studying"} error={chat.error} send={chat.send} />
          <section className="card">
            <h2>{first}&apos;s week</h2>
            <div className="grid2">
              <div>
                <div className="lbl">This week</div>
                <div className="big">{fmtDuration(p.hoursMs, { zero: "0h" })}</div>
              </div>
              <div>
                <div className="lbl">This year</div>
                <div className="big">{fmtDuration(Math.round(friend.totalMs / 3_600_000) * 3_600_000, { zero: "0h" })}</div>
              </div>
            </div>
            <p style={{ margin: "12px 0 0", lineHeight: 1.5 }}>
              {p.className ? (
                <>
                  At gate {p.code}: <b>{p.className}</b>, {p.modelName}.
                </>
              ) : (
                <>Gate {p.code ?? ""} is still empty this week.</>
              )}{" "}
              {friend.weeks} week{friend.weeks === 1 ? "" : "s"} of airport so far.
            </p>
          </section>
        </aside>
      </div>

      <section className="card">
        <h2>The whole airport</h2>
        <Island model={friend.model} labels="terminals" alt={`${friend.name}'s airport`} />
      </section>
    </>
  );
}
