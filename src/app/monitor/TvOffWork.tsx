"use client";

// นับถอยหลังสู่วันหยุด (28 Dec 2026): the last working day of the year, 16:29–16:31. A full-screen
// minute with the team joining one by one, then fireworks when work ends. It keeps the screen from
// 16:28 so that no other show is in the way, and stays away when a job starts within 30 min.
// Transitions only, no looping animation, so the TV box runs it in โหมดเบา too.
// /tv?off=1 previews it on repeat with a 15 s count.

import { useEffect, useRef, useState } from "react";
import { CAST_IDS, castUrl } from "@/lib/monitor/cast";
import { OFF_COUNT_SEC, OFF_PARTY_SEC, greetYear, isOffDay, offEndMs, offJoined, offStage } from "@/lib/monitor/new-year";
import { bangkokNow } from "@/lib/monitor/thai-time";
import type { MonitorEvent } from "@/lib/monitor/types";
import { jobSoon } from "./TvJokeAd";
import "./monitor-newyear.css";

/** left %, top %, size, colour; two thirds are lit at a time. Beside and below the words, never behind them. */
const BURSTS: [number, number, number, string][] = [
  [5, 17, 270, "#ffd36b"], [95, 16, 270, "#ff8fb0"], [50, 55, 250, "#8fd6ff"],
  [21, 53, 300, "#b79bff"], [79, 53, 310, "#8ee6a4"], [6, 47, 280, "#ff8fb0"],
  [94, 49, 290, "#ffd36b"], [35, 57, 230, "#8ee6a4"], [65, 57, 230, "#ffb36b"],
];
const RAYS = Array.from({ length: 20 }, (_, k) => (k / 20) * Math.PI * 2);

function Burst({ at: [x, y, size, colour], lit }: { at: (typeof BURSTS)[number]; lit: boolean }) {
  return (
    <svg className={`tv-off-burst${lit ? " is-lit" : ""}`} viewBox="-100 -100 200 200" stroke={colour} fill={colour} strokeWidth="3.4" strokeLinecap="round" style={{ left: `${x}%`, top: `${y}%`, width: `calc(${size} * var(--u))` }}>
      {RAYS.map((a, k) => {
        const r = k % 2 ? 70 : 94;
        const p = (d: number) => ({ x: +(Math.cos(a) * d).toFixed(1), y: +(Math.sin(a) * d).toFixed(1) });
        const from = p(r * 0.36), to = p(r * 0.84), dot = p(r);
        return <g key={k}><line x1={from.x} y1={from.y} x2={to.x} y2={to.y} /><circle cx={dot.x} cy={dot.y} r="4" stroke="none" /></g>;
      })}
    </svg>
  );
}

export function TvOffWork({ still, events, team, off }: { still: boolean; events: MonitorEvent[]; team: string[]; off: Set<string> }) {
  const [view, setView] = useState<{ left: number; count: number; year: number } | null>(null);
  const ref = useRef({ events });
  ref.current.events = events;

  useEffect(() => {
    if (still) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const preview = new URLSearchParams(window.location.search).get("off") === "1";
    const count = preview ? 15 : OFF_COUNT_SEC;
    const html = document.documentElement;
    let timer: ReturnType<typeof setTimeout>;
    let end = preview ? Date.now() + (count + 3) * 1000 : 0;
    const release = () => {
      if (html.dataset.tvShow === "off") delete html.dataset.tvShow;
    };
    function tick() {
      const now = Date.now();
      const { iso } = bangkokNow();
      if (!preview) {
        if (!isOffDay(iso)) return void (timer = setTimeout(tick, 300_000));
        end = offEndMs(iso);
      }
      const stage = offStage(end - now, count);
      const mine = html.dataset.tvShow === "off";
      if (stage === "idle" || stage === "over" || (!preview && !mine && jobSoon(ref.current.events, now))) {
        release();
        setView(null);
        if (preview) end = now + (count + 3) * 1000;
        return void (timer = setTimeout(tick, preview ? 1000 : 20_000));
      }
      if (!html.dataset.tvShow) html.dataset.tvShow = "off";
      const showing = html.dataset.tvShow === "off" && stage !== "hold";
      setView(showing ? { left: Math.ceil((end - now) / 1000), count, year: greetYear(iso) } : null);
      // Next look just after the second turns, so the number and the clock keep step.
      timer = setTimeout(tick, (((end - now) % 1000) + 1000) % 1000 + 20);
    }
    tick();
    return () => {
      clearTimeout(timer);
      release();
      setView(null);
    };
  }, [still]);

  if (!view) return null;
  const crew = CAST_IDS.filter((id) => team.includes(id) && !off.has(id));
  const party = view.left <= 0;
  const beat = Math.floor(-view.left / 2); // 2 s a beat
  const joined = party ? crew.length : offJoined(view.left, crew.length, view.count);
  const greet = -view.left >= OFF_PARTY_SEC / 2;
  return (
    <div className={`tv-off${party ? " is-party" : ""}`} aria-hidden="true">
      <div className="tv-off-glow" />
      {BURSTS.map((b, k) => <Burst key={k} at={b} lit={party && (beat + k) % 3 !== 2} />)}
      <div className="tv-off-text">
        {party ? (
          <>
            <p>{greet ? "ทีมประชาสัมพันธ์ เทศบาลนครนครสวรรค์" : "ขอบคุณที่เหนื่อยด้วยกันมาทั้งปี"}</p>
            <h2>{greet ? "Happy New Year" : "เลิกงานแล้ว!"}</h2>
            <h3>{greet ? `สวัสดีปีใหม่ ${view.year}` : "เดินทางปลอดภัย แล้วพบกันปีหน้า"}</h3>
          </>
        ) : (
          <>
            <p>อีกนิดเดียวจะได้หยุดปีใหม่แล้ว</p>
            <strong className={view.left <= 10 ? "is-last" : ""}>{view.left}</strong>
          </>
        )}
      </div>
      <div className="tv-ny-crew is-all">
        {crew.map((id, k) => (
          <span key={id} className={k < joined ? "is-in" : ""}>
            {/* Both poses stay in the page, so a change of pose never waits for a download. */}
            {(["wave", "up"] as const).map((pose) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={pose} src={castUrl(id, pose)} alt="" className={(pose === "up") === (party && (beat + k) % 2 === 0) ? "" : "is-away"} />
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}
