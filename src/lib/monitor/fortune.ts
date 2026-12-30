// เซียมซีปีใหม่ (owner, 28 Dec 2026): dates and the slips. Client-safe: the bot, the TV ticker
// and the picture script all use it. Every slip is a good one and about the work, never about
// a person; no lucky numbers. Opens 29 Dec (or the last working day, if earlier), last day 8 Jan.
// Icon, title and number are drawn on public/fortune-v2/<no>.jpg: after a change to those run
// scripts/fortune-cards.ts, and give the folder a new name if the old pictures were already sent.
// The predictions (fortune-texts.ts) and tips (telegram/fortune-tips.ts) change each time a person
// asks again, so they are only ever in the message, never in the picture.

import { FORTUNE_TEXTS } from "./fortune-texts";
import { lastWorkday } from "./wish-wall";

/** text and tip are what the person gets the first time. */
export type FortuneSlip = { no: number; icon: string; title: string; text: string; tip: string };
export type FortuneSeason = { be: number; from: string; to: string; firstDayBack: string };

const SLIPS: Array<Omit<FortuneSlip, "no" | "text">> = [
  { icon: "📸", title: "ดวงแสงสวย", tip: "ยิ้มให้ตัวเองในกระจกสักครั้งก่อนออกงาน" },
  { icon: "🎤", title: "ดวงไมค์ไม่หอน", tip: "จิบน้ำบ่อย ๆ เสียงดี ใจก็ดี" },
  { icon: "🔋", title: "ดวงแบตเต็ม", tip: "ชาร์จกล้องแล้ว อย่าลืมนอนชาร์จตัวเองด้วย" },
  { icon: "📰", title: "ดวงข่าวลื่น", tip: "มองต้นไม้สัก 1 นาที แล้วค่อยอ่านทวน" },
  { icon: "🌤️", title: "ดวงฟ้าเปิด", tip: "พกร่มไว้สักคัน ฟ้าเห็นแล้วจะเกรงใจ" },
  { icon: "📁", title: "ดวงไฟล์ไม่หาย", tip: "ตั้งชื่อไฟล์ดี ๆ เป็นของขวัญให้ตัวเองในวันหน้า" },
  { icon: "🍜", title: "ดวงของอร่อย", tip: "มื้อนี้ค่อย ๆ เคี้ยว ไม่ต้องรีบ" },
  { icon: "🚗", title: "ดวงที่จอดรถ", tip: "เปิดเพลงโปรดฟังระหว่างทาง" },
  { icon: "❤️", title: "ดวงหัวใจรัว ๆ", tip: "ส่งคำชมให้เพื่อนวันละคำ" },
  { icon: "🎨", title: "ดวงสีสวย", tip: "ใส่เสื้อสีที่ชอบมาทำงานสักวัน" },
  { icon: "📡", title: "ดวงเน็ตแรง", tip: "วางมือถือสัก 10 นาที ให้ตาได้พักบ้าง" },
  { icon: "🤝", title: "ดวงเพื่อนดี", tip: "ชวนเพื่อนข้างโต๊ะไปเดินเล่นหลังมื้อเที่ยง" },
  { icon: "☕", title: "ดวงแก้วโปรด", tip: "จิบช้า ๆ สักแก้ว งานรอได้ 5 นาที" },
  { icon: "🌇", title: "ดวงถึงบ้านก่อนมืด", tip: "แวะมองฟ้าตอนเย็นสักครู่ก่อนกลับ" },
  { icon: "💡", title: "ดวงแคปชันปัง", tip: "จดไอเดียที่ชอบมาตอนอาบน้ำไว้ด้วย" },
  { icon: "👏", title: "ดวงเสียงปรบมือ", tip: "หายใจลึก ๆ 3 ครั้งก่อนเริ่มเรื่องใหม่" },
  { icon: "🚦", title: "ดวงไฟเขียว", tip: "คาดเข็มขัดทุกครั้ง ง่วงเมื่อไรก็แวะพัก" },
  { icon: "🌟", title: "ดวงช็อตเด็ด", tip: "ถ่ายรูปสวย ๆ ของตัวเองเก็บไว้บ้าง" },
  { icon: "😴", title: "ดวงหลับสบาย", tip: "คืนนี้วางมือถือให้ไกลหมอนอีกนิด" },
  { icon: "😄", title: "ดวงเสียงหัวเราะ", tip: "เล่ามุกให้เพื่อนฟังสักมุก แป้กก็นับ" },
  { icon: "🎈", title: "ดวงจังหวะดี", tip: "ลุกมายืดเส้นสักนิด หลังจะขอบคุณ" },
  { icon: "🎬", title: "ดวงตัดต่อลื่น", tip: "กดบันทึกงาน แล้วลุกไปเดินเล่นสักรอบ" },
  { icon: "🌷", title: "ดวงคำขอบคุณ", tip: "ขอบคุณตัวเองเป็นคนแรกเลย" },
  { icon: "🧩", title: "ดวงครบทีม", tip: "ถ่ายรูปรวมทีมไว้สักรูปตอนต้นปี" },
];

export const FORTUNES: FortuneSlip[] = SLIPS.map((s, i) => ({ no: i + 1, ...s, text: FORTUNE_TEXTS[i + 1][0] }));

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** The first Monday–Friday from 2 Jan on. */
function firstWorkday(year: number): string {
  const d = new Date(`${year}-01-02T00:00:00Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return iso(d);
}

/** The season this date is in, or null for the rest of the year. */
export function fortuneSeason(day: string): FortuneSeason | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const year = Number(day.slice(0, 4)) - (day.slice(5) <= "01-08" ? 1 : 0); // the December it starts in
  const last = lastWorkday(year);
  const from = last < `${year}-12-29` ? last : `${year}-12-29`;
  const to = `${year + 1}-01-08`;
  return day >= from && day <= to ? { be: year + 544, from, to, firstDayBack: firstWorkday(year + 1) } : null;
}

/** A slip on the TV: only of someone who pressed the button for it (owner, 29 Dec 2026). */
export type ShownSlip = { personId: string; name: string; no: number };

/** Slips on the TV: up to three at a time, at :05 :20 :35 :50 (clear of the year recap's times), so
 *  people can be told when to look. A round held up by another show may start up to 10 min late. */
export const FORTUNE_EVERY_MIN = 15;
export const FORTUNE_SECONDS = 17;
export const FORTUNE_LATE_MIN = 10;
export const fortuneRound = (nowMs: number): number => Math.floor((nowMs - 5 * 60_000) / (FORTUNE_EVERY_MIN * 60_000));
export const fortuneRoundOpen = (nowMs: number): boolean => (nowMs - 5 * 60_000) % (FORTUNE_EVERY_MIN * 60_000) < FORTUNE_LATE_MIN * 60_000;
export const fortunePageAt = (round: number, pages: number): number => (pages > 0 ? round % pages : 0);

/** The prediction a slip shows on the TV: another one each time its page comes round. */
export const fortuneTvText = (no: number, round: number, pages: number): string => {
  const list = FORTUNE_TEXTS[no];
  return list[(Math.floor(round / Math.max(1, pages)) + no) % list.length];
};

/** 07:00–19:00; on the last working day only until 16:00, so the way to the 16:30 countdown is clear. */
export const fortuneAirs = (day: string, minutes: number): boolean =>
  fortuneSeason(day) !== null && minutes >= 7 * 60 && minutes < (day === lastWorkday(day.slice(0, 4)) ? 16 : 19) * 60;

/** Ticker line on the TV; null outside the season. */
export const fortuneTicker = (day: string): string | null =>
  fortuneSeason(day) ? '🥢 เซียมซีปีใหม่ · พิมพ์ "เซียมซี" ในแชทบอท ได้คนละใบ แล้วกดปุ่มให้ใบของคุณขึ้นจอนี้ได้ ถึง 8 ม.ค.' : null;
