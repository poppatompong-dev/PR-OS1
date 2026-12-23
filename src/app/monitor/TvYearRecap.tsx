"use client";

// ย้อนดูปีนี้ของทีม (owner, 23 Dec 2026): five full-screen scenes, ~50 s, six times on the
// last working day of the year (lib/monitor/year-recap.ts has the day, slots and words).
//   1 เปิดเรื่อง · 2 ตัวเลขรวม · 3 รายเดือน + ประเภทงาน · 4 เรื่องที่น่าจำ · 5 คำขอบคุณ + ทั้งทีม
// Waits for any other show (html[data-tv-show]) and for a job starting within 30 min;
// never on the still screen or with reduced motion. Transitions only, no looping
// animation, so the 1 GB TV box runs it too.
// /tv?recap=1 previews it on repeat at any date and hour; ?recap=1&scene=3 holds a scene.

import { useEffect, useRef, useState } from "react";
import type { MonitorEvent } from "@/lib/monitor/types";
import { CAST_IDS, castUrl, type CastPose } from "@/lib/monitor/cast";
import { bangkokNow } from "@/lib/monitor/thai-time";
import { HEAD_THANKS, TEAM_THANKS, isRecapDay, recapMoments, recapSlot, recapSpan, type YearRecap } from "@/lib/monitor/year-recap";
import { jobSoon } from "./TvJokeAd";
import "./monitor-recap.css";

const SCENE_SEC = [7, 10, 12, 10, 13];
const FADE_MS = 800;
const PLAYED = "pr-os-tv-recap";
const POSES: CastPose[] = ["wave", "up", "stand"];

function Num({ n, run }: { n: number; run: boolean }) {
  const [v, setV] = useState(run ? 0 : n);
  useEffect(() => {
    if (!run) return;
    const t0 = performance.now();
    const id = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / 1600);
      setV(Math.round(n * (1 - (1 - k) ** 3)));
      if (k === 1) clearInterval(id);
    }, 60);
    return () => clearInterval(id);
  }, [n, run]);
  return <b>{v.toLocaleString("en-US")}</b>;
}

function Crew({ ids, pose }: { ids: string[]; pose: (k: number) => CastPose }) {
  return (
    <div className="tv-rc-crew">
      {ids.map((id, k) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={id} src={castUrl(id, pose(k))} alt="" style={{ transitionDelay: `${0.25 + k * 0.12}s` }} />
      ))}
    </div>
  );
}

export function TvYearRecap({ events, still, team, off }: { events: MonitorEvent[]; still: boolean; team: string[]; off: Set<string> }) {
  const [data, setData] = useState<YearRecap | null>(null);
  const [scene, setScene] = useState(-1);
  const [preview, setPreview] = useState(false);
  const jobs = useRef(events);
  jobs.current = events;

  useEffect(() => {
    if (still) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const q = new URLSearchParams(window.location.search);
    const pv = q.has("recap");
    const hold = pv ? Number(q.get("scene")) : 0;
    setPreview(pv);
    const html = document.documentElement;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let mine = false;
    let dead = false;
    const later = (ms: number, f: () => void) => {
      const t = setTimeout(() => { timers.delete(t); f(); }, ms);
      timers.add(t);
    };
    const release = () => {
      if (mine) delete html.dataset.tvShow;
      mine = false;
    };
    const play = (k: number) => {
      if (k >= SCENE_SEC.length) {
        setScene(-1);
        later(FADE_MS, () => { release(); setData(null); });
        later(pv ? 5000 : 60_000, check);
        return;
      }
      setScene(k);
      if (!hold) later(SCENE_SEC[k] * 1000, () => play(k + 1));
    };
    async function check() {
      const now = bangkokNow();
      const slot = isRecapDay(now.iso) ? recapSlot(now.minutes) : null;
      const key = `${now.iso}:${slot}`;
      let played: string | null = null;
      try { played = localStorage.getItem(PLAYED); } catch { /* storage blocked */ }
      if (!pv && (slot === null || played === key || document.hidden)) return later(60_000, check);
      if (html.dataset.tvShow || (!pv && jobSoon(jobs.current, Date.now()))) return later(15_000, check);
      html.dataset.tvShow = "1"; // before the fetch, so no other show starts meanwhile
      mine = true;
      const r: YearRecap | null = await fetch("/api/monitor/recap").then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (dead) return;
      if (!r || !r.jobs) { release(); return later(120_000, check); }
      try { if (!pv) localStorage.setItem(PLAYED, key); } catch { /* storage blocked */ }
      setData(r);
      later(80, () => play(hold >= 1 && hold <= SCENE_SEC.length ? hold - 1 : 0));
    }
    later(pv ? 1500 : 30_000, check);
    return () => {
      dead = true;
      timers.forEach(clearTimeout);
      release();
      setData(null);
      setScene(-1);
    };
  }, [still]);

  if (!data) return null;
  const known = team.filter((id) => CAST_IDS.includes(id));
  const crew = (known.length ? CAST_IDS.filter((id) => known.includes(id)) : preview ? CAST_IDS : []).filter((id) => !off.has(id));
  const cls = (k: number) => `tv-rc-sc tv-rc-sc--${k + 1}${scene === k ? " is-cur" : ""}`;
  const top = Math.max(1, ...data.months.map((m) => m.jobs));
  const moments = recapMoments(data);
  const headSpeaks = HEAD_THANKS.confirmed || preview;
  const thanks = headSpeaks ? HEAD_THANKS : TEAM_THANKS;
  const since = data.partial ? "ตั้งแต่เริ่มใช้ PR-OS" : "ตลอดทั้งปี";

  return (
    <div className={`tv-rc${scene >= 0 ? " is-on" : ""}`} aria-hidden="true">
      <section className={cls(0)}>
        <p className="tv-rc-kick">ทีมประชาสัมพันธ์ · เทศบาลนครนครสวรรค์</p>
        <h2>ย้อนดูปีนี้ของทีม</h2>
        <p className="tv-rc-span">{since} · {recapSpan(data)}</p>
        <Crew ids={crew} pose={() => "wave"} />
      </section>

      <section className={cls(1)}>
        <h3>{data.partial ? "ที่ผ่านมา" : "ปีนี้"} เราออกงานด้วยกัน</h3>
        <div className="tv-rc-hero"><Num key={`j${scene === 1}`} n={data.jobs} run={scene === 1} /><span>งาน</span></div>
        <div className="tv-rc-trio">
          <div><Num key={`d${scene === 1}`} n={data.days} run={scene === 1} /><span>วันที่มีงาน</span></div>
          {data.places ? <div><Num key={`p${scene === 1}`} n={data.places} run={scene === 1} /><span>สถานที่</span></div> : null}
          {data.slots ? <div><Num key={`s${scene === 1}`} n={data.slots} run={scene === 1} /><span>คน-ครั้งที่ออกงาน</span></div> : null}
        </div>
      </section>

      <section className={cls(2)}>
        <div className="tv-rc-col">
          <h3>งานแต่ละเดือน</h3>
          <div className={`tv-rc-bars${data.months.length > 6 ? " is-year" : ""}`}>
            {data.months.map((m, k) => (
              <div key={m.label}>
                <b>{m.jobs}</b>
                <i style={{ ["--h" as string]: m.jobs / top, transitionDelay: `${0.3 + k * 0.15}s` }} />
                <span>{m.label}</span>
              </div>
            ))}
          </div>
          {data.partial ? <p className="tv-rc-note">เดือนแรกเริ่มนับวันที่ {recapSpan(data).split(" –")[0]}</p> : null}
        </div>
        {data.kinds.length ? (
          <div className="tv-rc-col">
            <h3>งานที่เจอบ่อย</h3>
            <ul>
              {data.kinds.map((x, k) => (
                <li key={x.label} style={{ transitionDelay: `${0.5 + k * 0.18}s` }}><em>{x.emoji}</em><span>{x.label}</span><b>{x.jobs}</b></li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className={cls(3)}>
        <h3>{moments.length ? "เบื้องหลังที่คนอื่นอาจไม่เห็น" : "ขอบคุณที่อยู่ด้วยกันทุกงาน"}</h3>
        <div className={`tv-rc-moments is-${moments.length}`}>
          {moments.map((m, k) => (
            <div key={m.text} style={{ transitionDelay: `${0.3 + k * 0.25}s` }}><em>{m.icon}</em><b>{m.n}</b><span>{m.text}</span></div>
          ))}
        </div>
      </section>

      <section className={cls(4)}>
        <h2>ขอบคุณทุกคน</h2>
        <blockquote>
          {thanks.lines.map((l) => <p key={l}>{l}</p>)}
          {thanks.from ? <footer>{thanks.from}</footer> : null}
        </blockquote>
        <Crew ids={crew} pose={(k) => POSES[k % POSES.length]} />
      </section>

      <div className="tv-rc-dots">{SCENE_SEC.map((_, k) => <i key={k} className={k === scene ? "is-on" : ""} />)}</div>
      {preview ? <span className="tv-rc-tag">ตัวอย่าง{data.sample ? " · ตัวเลขสมมติ" : ""}{scene === 4 && !HEAD_THANKS.confirmed ? " · ร่างคำขอบคุณ รอยืนยัน" : ""}</span> : null}
    </div>
  );
}
