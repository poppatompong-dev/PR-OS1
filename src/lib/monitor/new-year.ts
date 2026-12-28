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
