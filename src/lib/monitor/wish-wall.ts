// กำแพงคำอวยพรปีใหม่ (owner, 23 Dec 2026): dates, tidy-up and page order. Client-safe:
// the TV and the bot both use it. Every year by itself:
//   20 ธ.ค.               the bot starts taking wishes
//   วันทำการสุดท้าย         the wall opens on the TV (30 Dec, or the Friday before it)
//   8 ม.ค.                last day, so the first week back sees it too

import { TH_MONTH_SHORT, isoParts } from "./thai-time";

export const WISH_MAX = 120;
export const WISH_PER_PAGE = 3;
export const WISH_EVERY_MIN = 6;
export const WISH_SECONDS = 16;

export type Wish = { personId: string; name: string; text: string };
export type WishSeason = { be: number; from: string; wallFrom: string; to: string; remind: string };

function backToWeekday(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** 30 Dec (31 Dec is a holiday), or the Friday before it when that is a weekend. */
export const lastWorkday = (year: string | number): string => backToWeekday(`${year}-12-30`);

/** The season this date is in, or null for the rest of the year. */
export function wishSeason(iso: string): WishSeason | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const md = iso.slice(5);
  if (md > "01-08" && md < "12-20") return null;
  const year = Number(iso.slice(0, 4)) - (md <= "01-08" ? 1 : 0); // the December it starts in
  const wallFrom = lastWorkday(year);
  const before = new Date(Date.parse(`${wallFrom}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return { be: year + 544, from: `${year}-12-20`, wallFrom, to: `${year + 1}-01-08`, remind: backToWeekday(before) };
}

export const wallOpen = (s: WishSeason, iso: string): boolean => iso >= s.wallFrom && iso <= s.to;

export const wishDay = (iso: string): string => {
  const p = isoParts(iso);
  return `${p.d} ${TH_MONTH_SHORT[p.m - 1]}`;
};

export function cleanWish(raw: string): { ok: true; text: string } | { ok: false; error: string } {
  const text = raw.replace(/\s+/g, " ").trim();
  if (text.length < 4) return { ok: false, error: "สั้นไปนิด ลองเขียนเพิ่มอีกหน่อยครับ" };
  if (text.length > WISH_MAX) return { ok: false, error: `ยาวไป (${text.length} ตัว) ขอไม่เกิน ${WISH_MAX} ตัวอักษร จะได้อ่านทันบนจอครับ` };
  if (/https?:\/\/|www\./i.test(text)) return { ok: false, error: "ขอเป็นข้อความล้วน ไม่ใส่ลิงก์นะครับ" };
  return { ok: true, text };
}

/** Pages of up to three, evened out so nobody stands alone when it can be helped (7 → 3+2+2). */
export function wishPages<T>(list: T[], per = WISH_PER_PAGE): T[][] {
  const n = Math.ceil(list.length / per);
  const out: T[][] = [];
  for (let i = 0, at = 0; i < n; i++) {
    const size = Math.ceil((list.length - at) / (n - i));
    out.push(list.slice(at, at + size));
    at += size;
  }
  return out;
}

/** By the clock, not a counter, so a reload of the TV carries on through the pages. */
export const wishPageAt = (nowMs: number, pages: number): number => (pages > 0 ? Math.floor(nowMs / (WISH_EVERY_MIN * 60_000)) % pages : 0);

/** Ticker line that tells the team how to join in. */
export function wishTicker(iso: string, count: number): string | null {
  const s = wishSeason(iso);
  if (!s) return null;
  const sent = count > 0 ? ` · ส่งแล้ว ${count} คน` : "";
  return wallOpen(s, iso)
    ? `🎆 กำแพงคำอวยพรปีใหม่ · พิมพ์ "อวยพร" ในแชทบอท ส่งได้ถึง ${wishDay(s.to)}${sent}`
    : `🎆 ชวนส่งคำอวยพรปีใหม่ถึงทีม · พิมพ์ "อวยพร" ในแชทบอท ขึ้นจอนี้ ${wishDay(s.wallFrom)}${sent}`;
}
