// จอ Happy New Year เต็มรูปแบบ (owner, 28 Dec 2026): words and turns for the 26 Dec – 3 Jan
// board. Client-safe and by date only, so it comes back by itself every year.

import { lastWorkday } from "./wish-wall";

/** The พ.ศ. being greeted: late December already greets the coming year. */
export const greetYear = (iso: string): number => Number(iso.slice(0, 4)) + (iso.slice(5, 7) === "12" ? 544 : 543);

/** Whole days until 1 Jan; 0 once the new year is here. */
export function daysToNewYear(iso: string): number {
  if (iso.slice(5, 7) !== "12") return 0;
  return Math.round((Date.parse(`${Number(iso.slice(0, 4)) + 1}-01-01T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / 86_400_000);
}

/** "อีก 4 วัน" · "พรุ่งนี้" · "" from 1 Jan on. */
export function countdownText(iso: string): string {
  const n = daysToNewYear(iso);
  return n > 1 ? `อีก ${n} วัน` : n === 1 ? "พรุ่งนี้" : "";
}

export type NyCard = { kick: string; big: string; sub: string };

/** The New Year cards, in turn: full screen and in the "วันนี้" box on a day without jobs. */
export function nyCards(iso: string): NyCard[] {
  const be = greetYear(iso);
  const left = countdownText(iso);
  return [
    left
      ? { kick: "นับถอยหลังสู่ปีใหม่", big: left, sub: `แล้วพบกันในปี ${be}` }
      : { kick: "เริ่มต้นปีใหม่ไปด้วยกัน", big: `ปี ${be}`, sub: "ขอให้เป็นปีที่ดีของทุกคน" },
    { kick: "ทีมประชาสัมพันธ์ เทศบาลนครนครสวรรค์", big: "Happy New Year", sub: `สวัสดีปีใหม่ ${be}` },
    { kick: "ส่งความสุขปีใหม่", big: "สุขกาย สบายใจ", sub: "ขอให้งานราบรื่นตลอดปี" },
    { kick: "หยุดยาวนี้", big: "เดินทางปลอดภัย", sub: "พักผ่อนให้เต็มที่ แล้วกลับมาเจอกัน" },
  ];
}

export const nyTicker = (iso: string): string[] => {
  const left = countdownText(iso);
  return [
    `🎉 Happy New Year ${greetYear(iso)}${left ? ` · ${left}ถึงปีใหม่` : ""}`,
    "🚗 เดินทางช่วงปีใหม่ ขับขี่ปลอดภัย ง่วงไม่ขับ ดื่มไม่ขับ",
    "✨ ทีมประชาสัมพันธ์ขอให้ทุกท่านมีความสุขตลอดปีใหม่",
  ];
};

export const NY_SECONDS = 15;
/** The full-screen card comes half as often once the wish wall is up (it has the screen every 6 min). */
export const nyEveryMin = (iso: string): number => (iso.slice(5, 7) !== "12" || iso >= lastWorkday(iso.slice(0, 4)) ? 20 : 10);
/** By the clock, so a reload of the TV carries on through the cards. */
export const nyIndex = (nowMs: number, everyMin: number, len: number): number => Math.floor(nowMs / (everyMin * 60_000)) % len;

/** n people starting at a place that moves on each time, so everyone gets the same turns. */
export function nyCrew(ids: string[], turn: number, n: number): string[] {
  if (ids.length <= n) return ids;
  return Array.from({ length: n }, (_, k) => ids[(turn * n + k) % ids.length]);
}

// นับถอยหลังสู่วันหยุด (28 Dec 2026): on the last working day the header counts down to 16:30;
// the last minute fills the screen and ends in fireworks with the whole team.
const OFF_FROM = 8 * 60;
const OFF_AT = 16 * 60 + 30;
export const OFF_COUNT_SEC = 60;
export const OFF_PARTY_SEC = 45;

export const isOffDay = (iso: string): boolean => iso === lastWorkday(iso.slice(0, 4));

/** Header pill on the last working day: "เลิกงานใน 3 ชม. 12 นาที", then a goodbye; null at any other time. */
export function offText(iso: string, minutes: number): string | null {
  if (!isOffDay(iso) || minutes < OFF_FROM) return null;
  const left = OFF_AT - minutes;
  if (left <= 0) return "หยุดปีใหม่แล้ว!";
  const h = Math.floor(left / 60);
  const m = left % 60;
  return `เลิกงานใน ${[h ? `${h} ชม.` : "", m ? `${m} นาที` : ""].filter(Boolean).join(" ")}`;
}

/** When work ends on this day, in ms. */
export const offEndMs = (iso: string): number => Date.parse(`${iso}T16:30:00+07:00`);

export type OffStage = "idle" | "hold" | "count" | "party" | "over";
/** By the clock, so a TV that reloads joins in where the others are. "hold": keep other shows from starting. */
export function offStage(leftMs: number, countSec = OFF_COUNT_SEC): OffStage {
  const s = leftMs / 1000;
  if (s > countSec + 60) return "idle";
  if (s > countSec) return "hold";
  if (s > 0) return "count";
  return s > -OFF_PARTY_SEC ? "party" : "over";
}

/** How many of n people have joined in by now; everyone is there for the last ten seconds. */
export function offJoined(leftSec: number, n: number, countSec = OFF_COUNT_SEC): number {
  const span = Math.max(1, countSec - Math.min(10, countSec / 4));
  return Math.max(0, Math.min(n, Math.floor(((countSec - leftSec) / span) * n) + 1));
}
