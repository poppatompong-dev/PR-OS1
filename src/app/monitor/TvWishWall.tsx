"use client";

// กำแพงคำอวยพรปีใหม่บนจอทีวี (owner, 23 Dec 2026): each wish on a card above the cartoon of
// the person who sent it, up to three at a time, full screen for 16 s every 6 minutes, from the
// last working day of the year to 8 Jan. The pages take turns by the clock.
// Same manners as the joke ads: 07:00–19:00, waits while another show has the screen, never
// within 30 min of a job. Runs in โหมดเบา too (opacity/transform only, no particles).
// /tv?wish=demo previews it with sample wishes on any day.

import { useEffect, useRef, useState } from "react";
import { avatarUrl, hasAvatar } from "@/lib/avatars";
import { CAST_IDS, castUrl } from "@/lib/monitor/cast";
import type { ShownSlip } from "@/lib/monitor/fortune";
import { bangkokNow } from "@/lib/monitor/thai-time";
import type { MonitorEvent } from "@/lib/monitor/types";
import { WISH_EVERY_MIN, WISH_SECONDS, wallOpen, wishPageAt, wishPages, wishSeason, type Wish } from "@/lib/monitor/wish-wall";
import { ThaiText } from "./ThaiText";
import { jobSoon } from "./TvJokeAd";
import "./monitor-wish.css";

const DEMO_TEXTS = [
  "ขอให้ปีใหม่นี้งานราบรื่น สุขภาพแข็งแรงกันทุกคนนะคะ",
  "ขอให้ฝนไม่ตกวันออกงาน แบตกล้องเต็มตลอดปี 📷",
  "ขอบคุณที่ช่วยกันมาทั้งปี ปีหน้าลุยด้วยกันอีกนะ",
  "สุขสันต์ปีใหม่ ขอให้เดินทางปลอดภัย กลับมาพร้อมพลังเต็มร้อย",
  "ขอให้ทุกคนยิ้มได้ทุกวัน แม้วันที่งานเข้าพร้อมกันสามงาน 😆",
  "ขอให้มีความสุข เฮง ๆ รวย ๆ ตลอดปีครับ",
  "สวัสดีปีใหม่ ขอให้ได้พักเยอะ ๆ และกินของอร่อยทุกวัน",
  "ขอให้ข่าวทุกชิ้นผ่านตั้งแต่รอบแรก แล้วได้กลับบ้านตรงเวลากันทั้งทีมตลอดปีใหม่นี้เลยนะครับ",
  "ขอให้ทุกความตั้งใจสำเร็จครับ",
];
const demoName = (k: number) => `คนที่ ${k + 1}`;
const isDemo = () => new URLSearchParams(window.location.search).get("wish") === "demo";

/** Wishes so far, and the เซียมซี slips people chose to show. Asks the server only in season, every 10 min before the wall opens and every 5 after. */
export function useWishes(today: string): { count: number; wishes: Wish[]; slips: ShownSlip[]; be: number } {
  const [data, setData] = useState<{ count: number; wishes: Wish[]; slips: ShownSlip[] }>({ count: 0, wishes: [], slips: [] });
  const [demo, setDemo] = useState(false);
  const season = today ? wishSeason(today) : null;
  const on = !!season;
  const open = !!season && wallOpen(season, today);
  useEffect(() => {
    if (isDemo()) {
      setDemo(true);
      setData({ count: 0, wishes: CAST_IDS.map((personId, k) => ({ personId, name: demoName(k), text: DEMO_TEXTS[k % DEMO_TEXTS.length] })), slips: [] });
      return;
    }
    if (!on) return setData({ count: 0, wishes: [], slips: [] });
    const load = () =>
      fetch("/api/monitor/wishes")
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { count?: number; wishes?: Wish[]; slips?: ShownSlip[] } | null) => j && setData({ count: j.count ?? 0, wishes: Array.isArray(j.wishes) ? j.wishes : [], slips: Array.isArray(j.slips) ? j.slips : [] }))
        .catch(() => undefined);
    load();
    const id = window.setInterval(load, (open ? 5 : 10) * 60_000);
    return () => window.clearInterval(id);
  }, [on, open]);
  const be = season?.be ?? Number(today.slice(0, 4) || 0) + (demo ? 544 : 543);
  return { ...data, be };
}

const sizeOf = (t: string) => (t.length <= 45 ? "is-s" : t.length <= 80 ? "is-m" : "is-l");

function Figure({ w, off, k }: { w: Wish; off: Set<string>; k: number }) {
  if (off.has(w.personId)) return null; // chose "no cartoon": the card and the name are enough
  if (CAST_IDS.includes(w.personId)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="tv-wish-me" src={castUrl(w.personId, k % 2 ? "up" : "wave")} alt="" />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return hasAvatar(w.personId) ? <img className="tv-wish-me is-face" src={avatarUrl(w.personId)} alt="" /> : null;
}

export function TvWishWall({ wishes, still, events, off, be }: { wishes: Wish[]; still: boolean; events: MonitorEvent[]; off: Set<string>; be: number }) {
  const [page, setPage] = useState<Wish[] | null>(null);
  const [on, setOn] = useState(false);
  const ref = useRef({ wishes, events, n: 0 });
  ref.current.wishes = wishes;
  ref.current.events = events;
  const any = wishes.length > 0;

  useEffect(() => {
    if (still || !any) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const demo = isDemo();
    const html = document.documentElement;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, f: () => void) => {
      const t = setTimeout(() => { timers.delete(t); f(); }, ms);
      timers.add(t);
    };
    const next = (sec: number) => later(sec * 1000, run);
    const release = () => {
      if (html.dataset.tvShow === "wish") delete html.dataset.tvShow;
    };
    function run() {
      const r = ref.current;
      if (!demo) {
        const m = bangkokNow().minutes;
        if (document.hidden || m < 7 * 60 || m >= 19 * 60) return next(300);
        if (jobSoon(r.events, Date.now())) return next(120);
      }
      if (html.dataset.tvShow) return next(20); // another show has the screen
      const pages = wishPages(r.wishes);
      if (!pages.length) return next(60);
      html.dataset.tvShow = "wish";
      setPage(pages[demo ? r.n++ % pages.length : wishPageAt(Date.now(), pages.length)]);
      later(80, () => setOn(true));
      later((WISH_SECONDS - 0.8) * 1000, () => setOn(false));
      later(WISH_SECONDS * 1000, () => {
        release();
        setPage(null);
        next(demo ? 4 : WISH_EVERY_MIN * 60 - WISH_SECONDS);
      });
    }
    next(demo ? 2 : 45);
    return () => {
      timers.forEach(clearTimeout);
      release();
      setPage(null);
      setOn(false);
    };
  }, [still, any]);

  if (!page) return null;
  return (
    <div className={`tv-wish${on ? " is-on" : ""}`} aria-hidden="true">
      <svg className="tv-wish-sky" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        {[[170, 96, 78, "#ffd36b"], [1750, 96, 78, "#ff9fb8"], [1500, 70, 48, "#9fd8ff"], [420, 70, 48, "#fff1c4"]].map(([x, y, r, c], i) => (
          <g key={i} className="tv-wish-burst" stroke={String(c)} strokeWidth={5} strokeLinecap="round" style={{ transformOrigin: `${x}px ${y}px`, animationDelay: `${i * 0.35}s` }}>
            {Array.from({ length: 14 }, (_, a) => {
              const t = (a / 14) * Math.PI * 2, out = Number(r) * (a % 2 ? 0.78 : 1);
              const at = (d: number) => [(Number(x) + Math.cos(t) * d).toFixed(1), (Number(y) + Math.sin(t) * d).toFixed(1)];
              const [x1, y1] = at(out * 0.38), [x2, y2] = at(out);
              return <line key={a} x1={x1} y1={y1} x2={x2} y2={y2} />;
            })}
          </g>
        ))}
      </svg>
      <h2>
        กำแพงคำอวยพร <b>{be}</b>
      </h2>
      <div className={`tv-wish-row is-${page.length}`}>
        {page.map((w, k) => (
          <figure key={w.personId} style={{ transitionDelay: `${0.25 + k * 0.35}s` }}>
            <blockquote className={sizeOf(w.text)}>
              <p><ThaiText text={w.text} /></p>
            </blockquote>
            <div className="tv-wish-stand">
              <Figure w={w} off={off} k={k} />
            </div>
            <figcaption>{w.name}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
