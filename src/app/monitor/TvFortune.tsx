"use client";

// ใบเซียมซีบนจอทีวี (owner, 29 Dec 2026): the slips of the people who pressed 📺 in the bot, up to
// three at a time. They come in face down and turn over one by one, each beside its owner's
// cartoon, so the room can guess and tease. The title is theirs; the words under it change each round. 17 s at :05 :20 :35 :50, the pages by the clock;
// someone who just pressed 📺 comes up at once, without waiting for the round (owner, 30 Dec 2026).
// Gives way to everything else: waits half a minute after another show, never within 30 min
// of a job, and stops at 16:00 on the last working day (countdown at 16:29).
// Only opacity and transform move, so it runs in โหมดเบา too.
// /tv?fortune=demo previews it with made-up slips on any day.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { avatarUrl, hasAvatar } from "@/lib/avatars";
import { CAST_IDS, castUrl } from "@/lib/monitor/cast";
import { FORTUNES, FORTUNE_SECONDS, fortuneAirs, fortunePageAt, fortuneRound, fortuneRoundOpen, fortuneTvText, type ShownSlip } from "@/lib/monitor/fortune";
import { bangkokNow } from "@/lib/monitor/thai-time";
import type { MonitorEvent } from "@/lib/monitor/types";
import { wishPages } from "@/lib/monitor/wish-wall";
import { WORK_ONLY_IDS } from "@/lib/notifications/prefs";
import { ThaiText } from "./ThaiText";
import { jobSoon } from "./TvJokeAd";
import "./monitor-fortune.css";

/** Card colour, dark text, bright spot: the first three of the pictures the bot sends. */
const LOOKS = [
  ["#ff6b6b", "#8c1836", "#ffd166"],
  ["#1fb5a8", "#0b4d57", "#ffe08a"],
  ["#ff9f1c", "#833606", "#ffd0d6"],
];
const FIRST_TURN = 1.6;
const TURN_EVERY = 2.2;
const PLAYED = "pr-os-tv-fortune"; // the last round played, so a reload of the page does not repeat it
const played = (): string | null => { try { return localStorage.getItem(PLAYED); } catch { return null; } };
const isDemo = () => new URLSearchParams(window.location.search).get("fortune") === "demo";
const DEMO: ShownSlip[] = CAST_IDS.filter((id) => !WORK_ONLY_IDS.has(id)).map((personId, k) => ({ personId, name: `คนที่ ${k + 1}`, no: ((k * 7 + 1) % FORTUNES.length) + 1 }));

function Figure({ id, open, off }: { id: string; open: boolean; off: Set<string> }) {
  if (off.has(id)) return null; // chose "no cartoon": the slip and the name are enough
  if (CAST_IDS.includes(id)) {
    return (
      <>
        {/* Both poses stay in the page, so the jump never waits for a download. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={open ? "is-away" : ""} src={castUrl(id, "stand")} alt="" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={open ? "" : "is-away"} src={castUrl(id, "up")} alt="" />
      </>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return hasAvatar(id) ? <img className="is-face" src={avatarUrl(id)} alt="" /> : null;
}

function Cup() {
  return (
    <svg viewBox="0 0 220 290" className="tv-ft-cup">
      {[-24, -13, -3, 8, 20].map((a, k) => (
        <g key={a} transform={`rotate(${a} 110 190)`} stroke="#7d1230" strokeWidth="4">
          <rect x="103" y={k === 2 ? 4 : 34} width="15" height="180" rx="7" fill="#f7d9a0" />
          <rect x="103" y={k === 2 ? 4 : 34} width="15" height="30" rx="7" fill={k === 2 ? "#e63950" : "#ffd166"} />
        </g>
      ))}
      <path d="M42 130 H178 L166 276 Q110 294 54 276Z" fill="#e63950" stroke="#7d1230" strokeWidth="6" />
      <path d="M45 160 H175 L173 184 H47Z" fill="#ffd166" />
      <circle cx="110" cy="228" r="24" fill="#ffd166" />
    </svg>
  );
}

export function TvFortune({ slips, still, events, off }: { slips: ShownSlip[]; still: boolean; events: MonitorEvent[]; off: Set<string> }) {
  const [page, setPage] = useState<Array<ShownSlip & { text: string }> | null>(null);
  const [on, setOn] = useState(false);
  const [turned, setTurned] = useState(0);
  const ref = useRef({ slips, events, n: 0, busyAt: 0, last: -1, seen: null as Set<string> | null });
  ref.current.slips = slips;
  ref.current.events = events;
  const any = slips.length > 0;

  useEffect(() => {
    const demo = isDemo();
    if (still || !(any || demo)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const html = document.documentElement;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, f: () => void) => {
      const t = setTimeout(() => { timers.delete(t); f(); }, ms);
      timers.add(t);
    };
    const next = (sec: number) => later(sec * 1000, run);
    const release = () => {
      if (html.dataset.tvShow === "fortune") delete html.dataset.tvShow;
    };
    function run() {
      const r = ref.current;
      if (!demo) {
        const now = bangkokNow();
        if (document.hidden || !fortuneAirs(now.iso, now.minutes) || jobSoon(r.events, Date.now())) return next(20);
      }
      if (html.dataset.tvShow) { // another show has the screen, and the board gets a moment after it
        r.busyAt = Date.now();
        return next(demo ? 5 : 10);
      }
      const round = demo ? r.n++ : fortuneRound(Date.now()); // the demo turns page and words every time
      r.seen ??= new Set(r.slips.map((x) => x.personId));
      const fresh = demo ? [] : r.slips.filter((x) => !r.seen!.has(x.personId)).slice(0, 3);
      if (!demo) {
        const due = fortuneRoundOpen(Date.now()) && r.last !== round && played() !== String(round);
        if ((!due && !fresh.length) || Date.now() - r.busyAt < 30_000) return next(10);
      }
      const pages = fresh.length ? [fresh] : wishPages(demo ? DEMO : r.slips);
      if (!pages.length) return next(20);
      r.last = round;
      fresh.forEach((x) => r.seen!.add(x.personId));
      try { if (!demo) localStorage.setItem(PLAYED, String(round)); } catch { /* storage blocked */ }
      html.dataset.tvShow = "fortune";
      const p = pages[fortunePageAt(round, pages.length)].map((x) => ({ ...x, text: fortuneTvText(x.no, round, pages.length) }));
      setTurned(0);
      setPage(p);
      later(80, () => setOn(true));
      p.forEach((_, k) => later((FIRST_TURN + k * TURN_EVERY) * 1000, () => setTurned(k + 1)));
      later((FORTUNE_SECONDS - 0.8) * 1000, () => setOn(false));
      later(FORTUNE_SECONDS * 1000, () => {
        release();
        setPage(null);
        next(demo ? 3 : 10);
      });
    }
    next(demo ? 2 : 30);
    return () => {
      timers.forEach(clearTimeout);
      release();
      setPage(null);
      setOn(false);
    };
  }, [still, any]);

  if (!page) return null;
  return (
    <div className={`tv-ft${on ? " is-on" : ""}`} aria-hidden="true">
      <svg className="tv-ft-rays" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        {Array.from({ length: 16 }, (_, k) => {
          const at = (deg: number) => `${(960 + 1500 * Math.cos((deg * Math.PI) / 180)).toFixed(0)} ${(560 + 1500 * Math.sin((deg * Math.PI) / 180)).toFixed(0)}`;
          return <path key={k} d={`M960 560 L${at(k * 22.5)} L${at(k * 22.5 + 11.25)}Z`} fill="#b3264a" />;
        })}
      </svg>
      <h2><Cup /> ใครได้ดวงอะไร <Cup /></h2>
      <div className="tv-ft-row">
        {page.map((w, k) => {
          const slip = FORTUNES.find((f) => f.no === w.no);
          if (!slip) return null;
          const [bg, deep, spot] = LOOKS[k % LOOKS.length];
          const open = k < turned;
          return (
            <figure key={w.personId} className={open ? "is-open" : ""} style={{ "--bg": bg, "--deep": deep, "--spot": spot, transitionDelay: `${0.2 + k * 0.2}s` } as CSSProperties}>
              <div className="tv-ft-card">
                <div className="tv-ft-back"><Cup /></div>
                <div className="tv-ft-face">
                  <span>{slip.icon}</span>
                  <h3>{slip.title}</h3>
                  <p><ThaiText text={w.text} /></p>
                </div>
              </div>
              <div className="tv-ft-who">
                <div className="tv-ft-me"><Figure id={w.personId} open={open} off={off} /></div>
                <figcaption>{w.name}</figcaption>
              </div>
            </figure>
          );
        })}
      </div>
    </div>
  );
}
