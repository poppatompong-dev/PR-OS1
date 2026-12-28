"use client";

// Festival decorations behind the TV board (see lib/monitor/festivals.ts).
// A few soft pieces at the edges, depth by size/blur/speed, nothing over the
// text. Still TVs (?still=1) and reduced-motion get the same pieces, frozen.

import type { CSSProperties, ReactNode } from "react";
import { useEffect, useState } from "react";
import type { FestivalKey } from "@/lib/monitor/festivals";
import "./monitor-festival.css";

/** Deterministic "random" so the server and the TV draw the same scene. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return (lo: number, hi: number) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return lo + r * (hi - lo);
  };
}

type V = CSSProperties & Record<`--${string}`, string | number>;
const u = (n: number) => `calc(${n} * var(--u))`;

function Krathong() {
  return (
    <svg viewBox="0 0 120 96" aria-hidden="true">
      <defs>
        <radialGradient id="fx-candle" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ffe9a8" stopOpacity=".9" />
          <stop offset="1" stopColor="#ffb347" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="fx-petal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe0ee" />
          <stop offset="1" stopColor="#ff8fbf" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="24" r="22" fill="url(#fx-candle)" className="fx-halo" />
      <ellipse cx="60" cy="82" rx="52" ry="9" fill="#2b6e47" />
      <path d="M12 78 Q28 44 42 74 Q50 34 60 70 Q70 34 78 74 Q92 44 108 78Z" fill="url(#fx-petal)" />
      <path d="M26 78 Q40 56 50 76 Q60 50 70 76 Q80 56 94 78Z" fill="#fff4f9" opacity=".9" />
      <rect x="57.5" y="36" width="5" height="26" rx="2" fill="#fff8de" />
      <path className="fx-flame" d="M60 17 Q67 28 60 37 Q53 28 60 17Z" fill="#ffcc4d" />
    </svg>
  );
}

function SkyLantern() {
  return (
    <svg viewBox="0 0 60 78" aria-hidden="true">
      <defs>
        <linearGradient id="fx-lan" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffcf7a" />
          <stop offset="1" stopColor="#ff8a3d" />
        </linearGradient>
      </defs>
      <path d="M12 6 H48 L55 58 Q30 72 5 58Z" fill="url(#fx-lan)" />
      <ellipse cx="30" cy="57" rx="13" ry="5" fill="#fff3c4" />
    </svg>
  );
}

function RedLantern() {
  return (
    <svg viewBox="0 0 60 120" aria-hidden="true">
      <defs>
        <radialGradient id="fx-red" cx="40%" cy="40%" r="70%">
          <stop offset="0" stopColor="#ff5a4f" />
          <stop offset="1" stopColor="#b3151d" />
        </radialGradient>
      </defs>
      <line x1="30" y1="0" x2="30" y2="24" stroke="#d4a017" strokeWidth="2" />
      <rect x="18" y="22" width="24" height="6" rx="2" fill="#e0b13a" />
      <ellipse cx="30" cy="57" rx="28" ry="31" fill="url(#fx-red)" />
      <path d="M30 26 V88 M16 30 Q8 57 16 84 M44 30 Q52 57 44 84" stroke="#e0b13a" strokeWidth="1.2" fill="none" opacity=".6" />
      <text x="30" y="66" textAnchor="middle" fontSize="24" fontWeight="700" fill="#ffd36b">福</text>
      <rect x="18" y="86" width="24" height="6" rx="2" fill="#e0b13a" />
      <path className="fx-tassel" d="M30 92 V116" stroke="#e0b13a" strokeWidth="3" />
    </svg>
  );
}

function Petal({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <g fill={color}>
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cx="20" cy="9" rx="6" ry="10" transform={`rotate(${a} 20 20)`} />
        ))}
      </g>
      <circle cx="20" cy="20" r="4.5" fill="#ffd36b" />
    </svg>
  );
}

function Balloon({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 40 72" aria-hidden="true">
      <ellipse cx="20" cy="20" rx="16" ry="19" fill={color} />
      <ellipse cx="13" cy="12" rx="4" ry="6" fill="#fff" opacity=".45" />
      <path d="M20 39 Q15 52 22 70" stroke="#fff" strokeWidth="1" fill="none" opacity=".5" />
    </svg>
  );
}

function Drop() {
  return (
    <svg viewBox="0 0 30 40" aria-hidden="true">
      <path d="M15 2 Q28 22 15 38 Q2 22 15 2Z" fill="rgba(140,210,255,.7)" />
      <ellipse cx="11" cy="23" rx="3" ry="5" fill="#fff" opacity=".55" />
    </svg>
  );
}

function XmasTree() {
  const lights: [number, number, string][] = [[50, 34, "#ffd36b"], [38, 52, "#ff5d6c"], [60, 56, "#7fd3ff"], [31, 74, "#ffd36b"], [50, 76, "#ff5d6c"], [69, 78, "#ffd36b"], [24, 97, "#7fd3ff"], [43, 99, "#ffd36b"], [61, 98, "#ff8ad8"], [78, 98, "#ff5d6c"]];
  return (
    <svg viewBox="0 0 100 124" aria-hidden="true">
      <defs>
        <linearGradient id="fx-pine" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3fb873" />
          <stop offset="1" stopColor="#12613a" />
        </linearGradient>
      </defs>
      <rect x="44" y="104" width="12" height="17" rx="2" fill="#7a4a2a" />
      <path d="M50 58 L88 104 Q50 114 12 104Z" fill="url(#fx-pine)" />
      <path d="M50 38 L79 81 Q50 90 21 81Z" fill="url(#fx-pine)" />
      <path d="M50 16 L70 58 Q50 66 30 58Z" fill="url(#fx-pine)" />
      <path d="M50 16 L57 31 Q50 36 43 31Z M21 81 Q50 90 79 81 L74 74 Q50 83 26 74Z M12 104 Q50 114 88 104 L82 97 Q50 106 18 97Z" fill="#fff" opacity=".8" />
      {lights.map(([x, y, c], i) => (
        <circle key={i} className="fx-bulb" cx={x} cy={y} r="3.4" fill={c} style={{ animationDelay: `${-(i % 4) * 0.6}s` }} />
      ))}
      <path className="fx-star" d="M50 2 L53.6 11 L63 11.6 L55.8 17.6 L58.2 27 L50 21.8 L41.8 27 L44.2 17.6 L37 11.6 L46.4 11Z" fill="#ffd84d" />
    </svg>
  );
}

/** The other ornaments that take turns with the tree in the header (owner, 22 Dec 2026: more, none alike). */
const XMAS_ORNAMENTS: ReactNode[] = [
  <svg key="snowman" viewBox="0 0 100 124" aria-hidden="true">
    <circle cx="50" cy="90" r="30" fill="#f4f9ff" /><circle cx="50" cy="48" r="21" fill="#fff" />
    <path d="M22 84 L6 66 M78 84 L94 68" stroke="#8a5a34" strokeWidth="4" strokeLinecap="round" />
    <rect x="35" y="8" width="30" height="22" rx="2" fill="#2d3046" /><rect x="35" y="22" width="30" height="7" fill="#d62839" /><rect x="26" y="28" width="48" height="6" rx="3" fill="#2d3046" />
    <circle cx="42" cy="45" r="2.8" fill="#2d3046" /><circle cx="58" cy="45" r="2.8" fill="#2d3046" /><path d="M50 50 L66 54 L50 56Z" fill="#ff9a3d" />
    <path d="M33 64 Q50 74 67 64 L68 71 Q50 81 32 71Z M58 72 L66 94 L57 96 L52 74Z" fill="#1f9e8f" />
    <circle cx="50" cy="88" r="3" fill="#2d3046" /><circle cx="50" cy="101" r="3" fill="#2d3046" />
  </svg>,
  <svg key="house" viewBox="0 0 100 124" aria-hidden="true">
    <rect x="20" y="62" width="60" height="54" rx="4" fill="#c67a3c" /><path d="M50 20 L94 68 H6Z" fill="#a85f2b" />
    <path d="M50 20 L94 68 L88 74 Q82 64 76 74 Q70 64 64 74 Q57 64 50 74 Q43 64 36 74 Q30 64 24 74 Q18 64 12 74 L6 68Z" fill="#fff" />
    <rect x="68" y="24" width="10" height="22" fill="#a85f2b" /><path d="M65 26 Q73 18 81 26Z" fill="#fff" />
    <path d="M41 116 V96 Q50 84 59 96 V116Z" fill="#d62839" /><circle cx="55" cy="105" r="1.8" fill="#ffd84d" />
    <rect x="25" y="82" width="12" height="12" rx="2" fill="#ffe9a8" className="fx-bulb" /><rect x="63" y="82" width="12" height="12" rx="2" fill="#ffe9a8" className="fx-bulb" />
    <circle cx="50" cy="48" r="5" fill="#3fb873" /><circle cx="36" cy="57" r="3.4" fill="#ff8ad8" /><circle cx="64" cy="57" r="3.4" fill="#ffd36b" />
  </svg>,
  <svg key="gifts" viewBox="0 0 100 124" aria-hidden="true">
    <rect x="6" y="74" width="48" height="42" rx="3" fill="#d62839" /><rect x="26" y="74" width="8" height="42" fill="#ffd84d" />
    <rect x="52" y="84" width="42" height="32" rx="3" fill="#2f7fd6" /><path d="M52 96 H94 V103 H52Z" fill="#fff" />
    <rect x="26" y="40" width="46" height="35" rx="3" fill="#1f9e63" /><rect x="45" y="40" width="8" height="35" fill="#ff8ad8" />
    <path d="M49 40 Q30 14 26 30 Q25 40 49 40 Q68 14 72 30 Q73 40 49 40Z" fill="#ff8ad8" /><circle cx="49" cy="39" r="4" fill="#d6549f" />
  </svg>,
  <svg key="bells" viewBox="0 0 100 124" aria-hidden="true">
    <g className="fx-ring"><path d="M36 40 Q14 46 14 86 L8 96 H62 L56 86 Q58 46 36 40Z" fill="#f2c244" transform="rotate(14 36 40)" /><circle cx="22" cy="99" r="6" fill="#b87f1e" /></g>
    <g className="fx-ring"><path d="M64 40 Q42 46 44 86 L38 96 H92 L86 86 Q86 46 64 40Z" fill="#ffd96b" transform="rotate(-14 64 40)" /><circle cx="79" cy="99" r="6" fill="#b87f1e" /></g>
    <path d="M50 34 Q26 10 20 28 Q18 42 50 36 Q74 10 80 28 Q82 42 50 36Z M46 38 L34 60 L44 56 L48 40Z M54 38 L66 60 L56 56 L52 40Z" fill="#d62839" /><circle cx="50" cy="35" r="6" fill="#a3182a" />
  </svg>,
  <svg key="wreath" viewBox="0 0 100 124" aria-hidden="true">
    <circle cx="50" cy="62" r="34" fill="none" stroke="#1c7a48" strokeWidth="19" /><circle cx="50" cy="62" r="34" fill="none" stroke="#3fb873" strokeWidth="13" strokeDasharray="7 5" />
    {[20, 65, 110, 155, 200, 245, 290, 335].map((a, i) => <circle key={a} className="fx-bulb" cx={50 + 34 * Math.cos((a * Math.PI) / 180)} cy={62 + 34 * Math.sin((a * Math.PI) / 180)} r="4" fill={i % 2 ? "#ffd84d" : "#ff5d6c"} style={{ animationDelay: `${-(i % 4) * 0.6}s` }} />)}
    <path d="M50 96 Q26 78 24 96 Q26 112 50 99 Q74 112 76 96 Q74 78 50 96Z M46 100 L38 122 L50 114 L62 122 L54 100Z" fill="#d62839" />
  </svg>,
];

/** A string of small lights along the top edge of the screen. */
function LightString() {
  const c = ["#ff5d6c", "#ffd84d", "#5fe39a", "#6ec6ff", "#ff8ad8"];
  return (
    <svg className="fx-lights" viewBox="0 0 1920 34" preserveAspectRatio="none" aria-hidden="true">
      <path d={`M0 2 ${Array.from({ length: 12 }, (_, i) => `Q${i * 160 + 80} 26 ${(i + 1) * 160} 2`).join(" ")}`} stroke="#2c6b48" strokeWidth="2.5" fill="none" />
      {Array.from({ length: 48 }, (_, i) => {
        const t = ((i % 4) + 0.5) / 4;
        return <ellipse key={i} className="fx-bulb" cx={(Math.floor(i / 4) + t) * 160} cy={2 + 48 * t * (1 - t) + 6} rx="4.5" ry="6.5" fill={c[i % 5]} style={{ animationDelay: `${-(i % 4) * 0.6}s` }} />;
      })}
    </svg>
  );
}

/** New Year ornaments that take turns in the header (28 Dec 2026). `year` is the พ.ศ. being greeted. */
const newYearOrnaments = (year: string): ReactNode[] => [
  <svg key="clock" viewBox="0 0 100 124" aria-hidden="true">
    <path d="M26 24 L14 10 M74 24 L86 10" stroke="#c98a1e" strokeWidth="7" strokeLinecap="round" /><circle cx="22" cy="24" r="12" fill="#ffd36b" /><circle cx="78" cy="24" r="12" fill="#ffd36b" />
    <path d="M28 104 L20 118 M72 104 L80 118" stroke="#c98a1e" strokeWidth="7" strokeLinecap="round" />
    <circle cx="50" cy="66" r="44" fill="#ffd36b" /><circle cx="50" cy="66" r="36" fill="#fffdf2" />
    {Array.from({ length: 12 }, (_, i) => <circle key={i} cx={50 + 30 * Math.sin((i * Math.PI) / 6)} cy={66 - 30 * Math.cos((i * Math.PI) / 6)} r={i % 3 ? 1.8 : 3.2} fill="#24305e" />)}
    <path d="M50 66 V46" stroke="#24305e" strokeWidth="5" strokeLinecap="round" /><path className="fx-hand" d="M50 66 V40" stroke="#ff5d6c" strokeWidth="3.4" strokeLinecap="round" /><circle cx="50" cy="66" r="4" fill="#24305e" />
  </svg>,
  <svg key="balloons" viewBox="0 0 100 124" aria-hidden="true">
    {[...year].map((c, i) => (
      <g key={i} className="fx-bulge" style={{ animationDelay: `${-i * 0.7}s` }}>
        <path d={`M${15 + i * 23} ${i % 2 ? 52 : 66} Q${28 + i * 14} 92 50 120`} stroke="#dfe6ff" strokeWidth="1.4" fill="none" />
        <text x={15 + i * 23} y={i % 2 ? 50 : 64} textAnchor="middle" fontSize="40" fontWeight="800" fill={["#ff7aa8", "#ffd36b", "#7ad7ff", "#8ee6a4"][i % 4]} stroke="#fff" strokeWidth="1.5">{c}</text>
      </g>
    ))}
  </svg>,
  <svg key="goat" viewBox="0 0 100 124" aria-hidden="true">
    <path d="M36 34 Q26 4 8 14 Q0 26 12 34 M64 34 Q74 4 92 14 Q100 26 88 34" stroke="#c39a5e" strokeWidth="8" fill="none" strokeLinecap="round" />
    <path d="M26 50 Q4 44 4 58 Q14 68 30 60Z M74 50 Q96 44 96 58 Q86 68 70 60Z" fill="#f6e6cc" />
    <path d="M27 48 Q27 30 50 30 Q73 30 73 48 L67 88 Q62 104 50 104 Q38 104 33 88Z" fill="#fff8ea" /><ellipse cx="50" cy="88" rx="15" ry="12" fill="#ffdccb" />
    {[[34, 34, 9], [44, 27, 10], [56, 27, 10], [66, 34, 9], [50, 36, 9]].map(([x, y, q]) => <circle key={x} cx={x} cy={y} r={q} fill="#fff" />)}
    <circle cx="39" cy="60" r="4" fill="#24305e" /><circle cx="61" cy="60" r="4" fill="#24305e" /><path d="M44 84 L50 89 L56 84 M43 95 Q50 100 57 95" stroke="#a8604e" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    <path d="M44 103 Q50 124 56 103Z" fill="#fff8ea" />
  </svg>,
  <svg key="calendar" viewBox="0 0 100 124" aria-hidden="true">
    <rect x="8" y="22" width="84" height="94" rx="9" fill="#fff" /><path d="M8 48 V31 Q8 22 17 22 H83 Q92 22 92 31 V48Z" fill="#e5394f" />
    <path d="M28 12 V32 M72 12 V32" stroke="#dfe6ff" strokeWidth="7" strokeLinecap="round" />
    <text x="50" y="42" textAnchor="middle" fontSize="18" fontWeight="700" fill="#fff">ม.ค.</text><text x="50" y="104" textAnchor="middle" fontSize="60" fontWeight="800" fill="#24305e">1</text>
    <path d="M92 92 L68 116 H83 Q92 116 92 107Z" fill="#ffd36b" />
  </svg>,
  <svg key="rocket" viewBox="0 0 100 124" aria-hidden="true">
    <g transform="rotate(14 50 62)">
      <path d="M50 4 Q72 24 70 78 H30 Q28 24 50 4Z" fill="#f4f7ff" /><path d="M50 4 Q61 14 66 32 H34 Q39 14 50 4Z" fill="#ff5d6c" /><circle cx="50" cy="50" r="10" fill="#ffd36b" /><circle cx="50" cy="50" r="6.5" fill="#3f8fdc" />
      <path d="M30 60 L14 86 L31 82Z M70 60 L86 86 L69 82Z" fill="#ff5d6c" /><rect x="35" y="78" width="30" height="7" fill="#7d87a8" />
      <path className="fx-flame" d="M37 85 Q34 104 50 122 Q66 104 63 85Z" fill="#ff9a3d" /><path className="fx-flame" d="M43 85 Q42 98 50 109 Q58 98 57 85Z" fill="#ffe680" />
    </g>
  </svg>,
  <svg key="popper" viewBox="0 0 100 124" aria-hidden="true">
    <path d="M10 118 L34 58 L66 88Z" fill="#ffd36b" /><path d="M16 103 L40 63 L47 70 L22 109Z M27 111 L55 78 L62 84 L38 107Z" fill="#ff5d8a" /><ellipse cx="50" cy="73" rx="22" ry="9" transform="rotate(43 50 73)" fill="#c98a1e" />
    <path d="M50 66 Q40 46 52 30 Q60 18 50 6 M58 70 Q74 62 70 42 Q68 28 82 20 M64 78 Q80 82 82 68 Q86 56 97 60" stroke="#7ad7ff" strokeWidth="4.5" fill="none" strokeLinecap="round" />
    {[[32, 34, "#ff8ad8"], [66, 12, "#ffd36b"], [88, 40, "#8ee6a4"], [36, 14, "#8ee6a4"], [60, 46, "#ff5d6c"], [92, 84, "#ff8ad8"], [76, 100, "#ffd36b"]].map(([x, y, c], i) => <circle key={i} className="fx-bulb" cx={x} cy={y} r="4.4" fill={String(c)} style={{ animationDelay: `${-(i % 4) * 0.6}s` }} />)}
  </svg>,
];

/** A still night sky of fireworks, for behind the board and the full-screen cards. */
export function Fireworks({ className }: { className: string }) {
  // Kept to the sides: the middle is where the big words stand.
  const bursts: [number, number, number, string][] = [[150, 240, 140, "#ffd36b"], [1775, 225, 140, "#ff8fb0"], [345, 570, 105, "#8fd6ff"], [1580, 565, 115, "#8ee6a4"], [85, 590, 95, "#ff8fb0"], [1840, 620, 105, "#ffd36b"], [960, 610, 95, "#b79bff"]];
  return (
    <svg className={className} viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {bursts.map(([x, y, q, c], i) => (
        <g key={i} stroke={c} fill={c} strokeWidth={5} strokeLinecap="round">
          {Array.from({ length: 18 }, (_, k) => {
            const a = (k / 18) * Math.PI * 2;
            const out = q * (k % 2 ? 0.74 : 1);
            const at = (d: number) => [(x + Math.cos(a) * d).toFixed(1), (y + Math.sin(a) * d).toFixed(1)];
            const [x1, y1] = at(out * 0.4), [x2, y2] = at(out * 0.86), [x3, y3] = at(out);
            return <g key={k}><line x1={x1} y1={y1} x2={x2} y2={y2} opacity=".7" /><circle cx={x3} cy={y3} r="5" stroke="none" /></g>;
          })}
        </g>
      ))}
    </svg>
  );
}

/** Paper flags along the top edge of the screen. */
function Bunting() {
  const c = ["#ffd36b", "#ff7aa8", "#7ad7ff", "#8ee6a4", "#b79bff"];
  return (
    <svg className="fx-lights" viewBox="0 0 1920 34" preserveAspectRatio="none" aria-hidden="true">
      <path d={`M0 1 ${Array.from({ length: 12 }, (_, i) => `Q${i * 160 + 80} 17 ${(i + 1) * 160} 1`).join(" ")}`} stroke="#dfe6ff" strokeWidth="2" fill="none" opacity=".7" />
      {Array.from({ length: 48 }, (_, i) => {
        const t = ((i % 4) + 0.5) / 4;
        const x = (Math.floor(i / 4) + t) * 160;
        const y = 1 + 32 * t * (1 - t);
        return <path key={i} d={`M${x - 13} ${y} H${x + 13} L${x} ${y + 21}Z`} fill={c[i % 5]} />;
      })}
    </svg>
  );
}

function Snowflake() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <g stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none">
        {[0, 60, 120, 180, 240, 300].map((a) => (
          <path key={a} d="M20 20 V4 M20 10 L15 5 M20 10 L25 5" transform={`rotate(${a} 20 20)`} />
        ))}
      </g>
    </svg>
  );
}

/** Depth: far pieces are small, blurred, slow; near ones larger and sharper. */
function depth(r: (a: number, b: number) => number) {
  const z = r(0, 1);
  return { scale: 0.6 + z * 0.5, blur: (1 - z) * 1.6, speed: 1.4 - z * 0.5, opacity: 0.5 + z * 0.4 };
}

/**
 * Everything happens in the header's empty space (between the title and the
 * stats), so the board itself stays clean — คุณกุ๊ก does not like clutter.
 */
/** The moon on day `left` before ลอยกระทง: a thin crescent that fills to full. */
function GrowingMoon({ left }: { left: number }) {
  const frac = Math.min(1, Math.max(0.08, 1 - left / 14));
  const r = 46;
  const c = 50;
  const k = 1 - 2 * frac;
  const dx = Math.abs(k) * r;
  const sweep = k > 0 ? 0 : 1;
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="fx-moon-g" cx="40%" cy="38%">
          <stop offset="0" stopColor="#fffdf5" />
          <stop offset=".6" stopColor="#ffeec2" />
          <stop offset="1" stopColor="#f5cf7f" />
        </radialGradient>
      </defs>
      <circle cx={c} cy={c} r={r} fill="rgba(255,255,255,.07)" />
      <path d={`M${c} ${c - r} A${r} ${r} 0 0 1 ${c} ${c + r} A${dx} ${r} 0 0 ${sweep} ${c} ${c - r}Z`} fill="url(#fx-moon-g)" />
    </svg>
  );
}

function scene(key: FestivalKey, daysLeft = 14, year = "", turn = 0): ReactNode[] {
  const from = <T,>(list: T[]) => list.map((_, i) => list[(i + turn) % list.length]);
  const r = seeded(key.length * 7919 + key.charCodeAt(0));
  const out: ReactNode[] = [];
  const piece = (i: number, cls: string, style: V, child: ReactNode) =>
    out.push(
      <div key={`${cls}-${i}`} className={`fx ${cls}`} style={style}>
        {child}
      </div>,
    );

  if (key === "loycd") {
    piece(0, "fx-cdmoon", {}, <GrowingMoon left={daysLeft} />);
    for (let i = 0; i < 6; i++)
      piece(i, "fx-firefly", { left: `${r(6, 70)}%`, top: `${r(20, 80)}%`, "--d": `${r(5, 9)}s`, "--delay": `${-r(0, 9)}s`, "--x": u(r(-30, 30)), "--y": u(r(-20, 20)) }, null);
  }
  if (key === "loy") {
    out.push(<div key="moon" className="fx fx-moon" />);
    piece(0, "fx-krathong", {}, <Krathong />);
    piece(1, "fx-krathong fx-reflect", {}, <Krathong />);
    out.push(<div key="water" className="fx fx-water" />);
    for (let i = 0; i < 4; i++) {
      const d = depth(r);
      piece(i, "fx-up fx-sky", { left: `${r(10, 70)}%`, "--d": `${r(16, 24) * d.speed}s`, "--delay": `${-r(0, 24)}s`, "--sway": u(r(-40, 40)), "--s": d.scale, "--o": d.opacity, filter: `blur(${d.blur}px)` }, <SkyLantern />);
    }
  }
  if (key === "cny") {
    piece(0, "fx-hang", { left: "4%", "--delay": "0s" }, <RedLantern />);
    piece(1, "fx-hang", { right: "4%", "--delay": "-1.3s" }, <RedLantern />);
    for (let i = 0; i < 6; i++) piece(i, "fx-twinkle", { left: `${r(10, 90)}%`, top: `${r(10, 80)}%`, "--delay": `${-r(0, 4)}s`, "--d": `${r(2.5, 4.5)}s` }, null);
  }
  if (key === "father" || key === "mother") {
    const colors = key === "father" ? ["#ffd23f", "#ffc300", "#ffe680"] : ["#ffffff", "#eef3ff"];
    for (let i = 0; i < 7; i++) {
      const d = depth(r);
      piece(i, "fx-down", { left: `${r(4, 92)}%`, "--d": `${r(9, 14) * d.speed}s`, "--delay": `${-r(0, 14)}s`, "--sway": u(r(-50, 50)), "--s": d.scale, "--o": d.opacity, filter: `blur(${d.blur * 0.6}px)` }, <Petal color={colors[i % colors.length]} />);
    }
  }
  if (key === "child") {
    const colors = ["#ff6b6b", "#ffd23f", "#4dd6ff", "#9b6bff", "#5ee08a"];
    for (let i = 0; i < 5; i++) {
      const d = depth(r);
      piece(i, "fx-up fx-balloon", { left: `${r(6, 86)}%`, "--d": `${r(12, 18) * d.speed}s`, "--delay": `${-r(0, 18)}s`, "--sway": u(r(-30, 30)), "--s": d.scale, "--o": d.opacity, filter: `blur(${d.blur * 0.5}px)` }, <Balloon color={colors[i % colors.length]} />);
    }
  }
  if (key === "songkran") {
    for (let i = 0; i < 8; i++) {
      const d = depth(r);
      piece(i, "fx-up fx-drop", { left: `${r(4, 92)}%`, "--d": `${r(7, 11) * d.speed}s`, "--delay": `${-r(0, 11)}s`, "--sway": u(r(-25, 25)), "--s": d.scale, "--o": d.opacity, filter: `blur(${d.blur * 0.5}px)` }, <Drop />);
    }
  }
  if (key === "xmas") {
    from([<XmasTree key="tree" />, ...XMAS_ORNAMENTS]).forEach((o, i, all) => piece(i, "fx-tree", { "--delay": `${(i - all.length) * 12}s` }, o));
    for (let i = 0; i < 11; i++) {
      const d = depth(r);
      piece(i, "fx-down fx-snow", { left: `${r(4, 94)}%`, "--d": `${r(9, 14) * d.speed}s`, "--delay": `${-r(0, 14)}s`, "--sway": u(r(-40, 40)), "--s": d.scale, "--o": d.opacity, filter: `blur(${d.blur * 0.5}px)` }, <Snowflake />);
    }
  }
  if (key === "newyear") {
    from(newYearOrnaments(year)).forEach((o, i, all) => piece(i, "fx-tree", { "--delay": `${(i - all.length) * 12}s` }, o));
    for (let i = 0; i < 9; i++) {
      const d = depth(r);
      const c = ["#ffd36b", "#ff7aa8", "#7ad7ff", "#8ee6a4", "#b79bff"][i % 5];
      const paper = <svg viewBox="0 0 40 40" aria-hidden="true">{i % 3 ? <rect x="13" y="6" width="14" height="28" rx="3" fill={c} /> : <path d="M8 6 Q30 10 16 20 Q4 30 30 35" stroke={c} strokeWidth="6" fill="none" strokeLinecap="round" />}</svg>;
      piece(i, "fx-down fx-snow fx-paper", { left: `${r(20, 94)}%`, "--y": `${r(4, 80)}%`, "--r": `${r(0, 360)}deg`, "--d": `${r(9, 14) * d.speed}s`, "--delay": `${-r(0, 14)}s`, "--sway": u(r(-40, 40)), "--s": d.scale, "--o": d.opacity }, paper);
    }
    [
      [30, 36, "#ffd36b", 0],
      [72, 30, "#ff8ad8", 2.2],
      [50, 64, "#7ad7ff", 4.4],
    ].forEach(([x, y, c, delay], i) => {
      const sparks = Array.from({ length: 16 }, (_, k) => {
        const a = (k / 16) * Math.PI * 2;
        const dist = 26 + (k % 2) * 10;
        return <i key={k} style={{ "--dx": u(Math.cos(a) * dist), "--dy": u(Math.sin(a) * dist) } as V} />;
      });
      piece(i, "fx-burst", { left: `${x}%`, top: `${y}%`, "--c": String(c), "--delay": `${delay}s` }, sparks);
    });
  }
  return out;
}

/** The decorations, in the header's empty space. */
export function FestivalStage({ festival, still, swap = false, daysLeft, year }: { festival: FestivalKey | null; still: boolean; swap?: boolean; daysLeft?: number; year?: string }) {
  const [calm, setCalm] = useState(still);
  useEffect(() => {
    if (still || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setCalm(true);
  }, [still]);
  // The office TV box runs without looping animations (?lite=1): there the header ornament is
  // simply swapped now and then, so the day does not pass with only the first one.
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!swap) return;
    const t = window.setInterval(() => setTurn((n) => n + 1), 20_000);
    return () => window.clearInterval(t);
  }, [swap]);
  if (!festival) return <div className="bm-fest-stage" />;
  return (
    <div className={`bm-fest-stage fest--${festival}${calm ? " fest--still" : ""}`} aria-hidden="true">
      {scene(festival, daysLeft, year, turn)}
    </div>
  );
}

/** A soft colour wash over the whole screen (behind everything). */
export function FestivalLayer({ festival }: { festival: FestivalKey | null }) {
  if (!festival) return null;
  return <div className={`fest fx-tint--${festival}`} aria-hidden="true">{festival === "xmas" ? <LightString /> : festival === "newyear" ? <><Fireworks className="fx-sky-ny" /><Bunting /></> : null}</div>;
}
