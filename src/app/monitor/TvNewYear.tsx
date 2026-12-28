"use client";

// การ์ดปีใหม่เต็มจอ (owner, 28 Dec 2026: "ปรับธีมเป็น Happy New Year เต็มรูปแบบ"): fills the place
// of the joke ads. One card for 15 s, every 10 min (20 once the wish wall is up), the team in
// their New Year outfits below it. Same manners as the other shows: 07:00–19:00, waits while
// another one has the screen, never within 30 min of a job. Only opacity and transform move, so
// it runs in โหมดเบา too. /tv?ny=1 previews the cards one after another on any day.

import { useEffect, useRef, useState } from "react";
import { CAST_IDS, castUrl } from "@/lib/monitor/cast";
import { NY_SECONDS, nyCards, nyCrew, nyEveryMin, nyIndex, type NyCard } from "@/lib/monitor/new-year";
import { bangkokNow } from "@/lib/monitor/thai-time";
import type { MonitorEvent } from "@/lib/monitor/types";
import { Fireworks } from "./FestivalLayer";
import { jobSoon } from "./TvJokeAd";
import "./monitor-newyear.css";

export function TvNewYear({ on, still, events, team, off }: { on: boolean; still: boolean; events: MonitorEvent[]; team: string[]; off: Set<string> }) {
  const [show, setShow] = useState<{ card: NyCard; crew: string[]; n: number } | null>(null);
  const [lit, setLit] = useState(false);
  const ref = useRef({ events, crew: [] as string[], n: 0 });
  ref.current.events = events;
  ref.current.crew = CAST_IDS.filter((id) => team.includes(id) && !off.has(id));

  useEffect(() => {
    const preview = new URLSearchParams(window.location.search).get("ny") === "1";
    if (still || !(on || preview)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const html = document.documentElement;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, f: () => void) => {
      const t = setTimeout(() => { timers.delete(t); f(); }, ms);
      timers.add(t);
    };
    const next = (sec: number) => later(sec * 1000, run);
    const release = () => {
      if (html.dataset.tvShow === "ny") delete html.dataset.tvShow;
    };
    function run() {
      const now = bangkokNow();
      const every = nyEveryMin(now.iso);
      if (!preview) {
        if (document.hidden || now.minutes < 7 * 60 || now.minutes >= 19 * 60) return next(300);
        if (jobSoon(ref.current.events, Date.now())) return next(120);
      }
      if (html.dataset.tvShow) return next(25); // another show has the screen
      html.dataset.tvShow = "ny";
      const cards = nyCards(now.iso);
      const turn = preview ? ref.current.n++ : Math.floor(Date.now() / (every * 60_000));
      const n = preview ? turn % cards.length : nyIndex(Date.now(), every, cards.length);
      // The greeting card has everyone; the others four at a time.
      setShow({ card: cards[n], crew: n === 1 ? ref.current.crew : nyCrew(ref.current.crew, turn, 4), n });
      later(120, () => setLit(true));
      later((NY_SECONDS - 0.9) * 1000, () => setLit(false));
      later(NY_SECONDS * 1000, () => {
        release();
        setShow(null);
        next(preview ? 2 : every * 60 - NY_SECONDS);
      });
    }
    next(preview ? 2 : 100);
    return () => {
      timers.forEach(clearTimeout);
      release();
      setShow(null);
      setLit(false);
    };
  }, [still, on]);

  if (!show) return null;
  const { card, crew, n } = show;
  return (
    <div className={`tv-ny tv-ny--${n}${lit ? " is-on" : ""}`} aria-hidden="true">
      <Fireworks className="tv-ny-sky" />
      <div className="tv-ny-text">
        <p>{card.kick}</p>
        <h2 className={card.big.length > 12 ? "is-long" : ""}>{card.big}</h2>
        <h3>{card.sub}</h3>
      </div>
      <div className={`tv-ny-crew${crew.length > 5 ? " is-all" : ""}`}>
        {crew.map((id, k) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={id} src={castUrl(id, k % 2 ? "up" : "wave")} alt="" style={{ transitionDelay: `${0.35 + k * 0.1}s` }} />
        ))}
      </div>
    </div>
  );
}
