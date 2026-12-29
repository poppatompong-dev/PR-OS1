// เซียมซีปีใหม่ (owner, 28 Dec 2026): dates and the slips. Client-safe: the bot, the TV ticker
// and the picture script all use it. Every slip is a good one and about the work, never about
// a person; no lucky numbers. Opens 29 Dec (or the last working day, if earlier), last day 8 Jan.
// The words are also drawn on public/fortune/<no>.jpg: after a change here run
// scripts/fortune-cards.ts, and give the folder a new name if the old pictures were already sent.

import { lastWorkday } from "./wish-wall";

export type FortuneSlip = { no: number; icon: string; title: string; text: string; tip: string };
export type FortuneSeason = { be: number; from: string; to: string; firstDayBack: string };

const SLIPS: Array<Omit<FortuneSlip, "no">> = [
  { icon: "📸", title: "ดวงแสงสวย", text: "ถ่ายภาพปีนี้แสงเข้าข้าง ทุกคนในภาพลืมตาครบตั้งแต่ช็อตแรก", tip: "ยิ้มให้ตัวเองในกระจกสักครั้งก่อนออกงาน" },
  { icon: "🎤", title: "ดวงไมค์ไม่หอน", text: "เสียงใสทุกงาน ไมค์ดังตั้งแต่ “ฮัลโหล” คำแรก", tip: "จิบน้ำอุ่นบ่อย ๆ เสียงดี ใจก็ดี" },
  { icon: "🔋", title: "ดวงแบตเต็ม", text: "แบตกล้องเต็ม แบตใจก็เต็ม ไม่มีอะไรดับกลางงาน", tip: "ชาร์จกล้องแล้ว อย่าลืมนอนชาร์จตัวเองด้วย" },
  { icon: "📰", title: "ดวงข่าวลื่น", text: "เขียนข่าวรวดเดียวจบ ชื่อกับตำแหน่งถูกครบตั้งแต่ร่างแรก", tip: "มองต้นไม้สัก 1 นาที แล้วค่อยอ่านทวน" },
  { icon: "🌤️", title: "ดวงฟ้าเปิด", text: "งานกลางแจ้งฟ้าใส ฝนใจดีรอให้เก็บของเสร็จก่อน", tip: "พกร่มไว้สักคัน ฟ้าเห็นแล้วจะเกรงใจ" },
  { icon: "📁", title: "ดวงไฟล์ไม่หาย", text: "หาไฟล์เจอตั้งแต่ครั้งแรก ไม่ต้องลุ้นว่าอันไหน “ล่าสุดจริง ๆ”", tip: "ตั้งชื่อไฟล์ดี ๆ เป็นของขวัญให้ตัวเองในวันหน้า" },
  { icon: "🍜", title: "ดวงของอร่อย", text: "ออกงานไหนก็มีของอร่อยรออยู่ และยังเหลือถึงคิวเราเสมอ", tip: "มื้อนี้ค่อย ๆ เคี้ยว ไม่ต้องรีบ" },
  { icon: "🚗", title: "ดวงที่จอดรถ", text: "ไปถึงงานก็มีที่จอดว่างพอดี ใกล้เวทีแถมอยู่ในร่ม", tip: "เปิดเพลงโปรดฟังระหว่างทาง" },
  { icon: "❤️", title: "ดวงหัวใจรัว ๆ", text: "โพสต์ปีนี้มีคนกดหัวใจเพียบ คอมเมนต์ก็น่ารัก", tip: "ส่งคำชมให้เพื่อนวันละคำ" },
  { icon: "🎨", title: "ดวงสีสวย", text: "งานออกแบบสีสวย ถูกใจทุกคนตั้งแต่แบบแรก", tip: "ใส่เสื้อสีที่ชอบมาทำงานสักวัน" },
  { icon: "📡", title: "ดวงเน็ตแรง", text: "ไลฟ์ลื่นไม่มีสะดุด สัญญาณเต็มขีดแม้อยู่กลางสนาม", tip: "วางมือถือสัก 10 นาที ให้ตาได้พักบ้าง" },
  { icon: "🤝", title: "ดวงเพื่อนดี", text: "เหนื่อยเมื่อไรมีคนมาช่วยพอดี ทั้งที่ยังไม่ทันเอ่ยปาก", tip: "ชวนเพื่อนข้างโต๊ะไปเดินเล่นหลังมื้อเที่ยง" },
  { icon: "☕", title: "ดวงแก้วโปรด", text: "เครื่องดื่มแก้วแรกอร่อยทุกเช้า ไอเดียดี ๆ มาก่อนหมดแก้ว", tip: "จิบช้า ๆ สักแก้ว งานรอได้ 5 นาที" },
  { icon: "🌇", title: "ดวงถึงบ้านก่อนมืด", text: "งานเสร็จพอดีเวลา ถึงบ้านแล้วพระอาทิตย์ยังโบกมืออยู่", tip: "แวะมองฟ้าตอนเย็นสักครู่ก่อนกลับ" },
  { icon: "💡", title: "ดวงแคปชันปัง", text: "คิดแคปชันออกทันที สั้น โดน และสะกดถูกทุกตัว", tip: "จดไอเดียที่ชอบมาตอนอาบน้ำไว้ด้วย" },
  { icon: "👏", title: "ดวงเสียงปรบมือ", text: "งานไหนที่ช่วยกันทำ จบแล้วมีเสียงปรบมือตามมา", tip: "หายใจลึก ๆ 3 ครั้งก่อนเริ่มเรื่องใหม่" },
  { icon: "🚦", title: "ดวงไฟเขียว", text: "ออกงานทุกครั้งไปสบาย กลับปลอดภัย ไฟเขียวรออยู่ตลอดทาง", tip: "คาดเข็มขัดทุกครั้ง ง่วงเมื่อไรก็แวะพัก" },
  { icon: "🌟", title: "ดวงช็อตเด็ด", text: "อยู่ถูกที่ถูกเวลา ได้ภาพเด็ดที่ใครเห็นก็อยากขอไปใช้", tip: "ถ่ายรูปสวย ๆ ของตัวเองเก็บไว้บ้าง" },
  { icon: "😴", title: "ดวงหลับสบาย", text: "หัวถึงหมอนก็หลับ ตื่นมาสดใสก่อนนาฬิกาปลุก", tip: "คืนนี้วางมือถือให้ไกลหมอนอีกนิด" },
  { icon: "😄", title: "ดวงเสียงหัวเราะ", text: "ปีนี้มีเรื่องให้ขำทุกสัปดาห์ ขำจนลืมว่าเมื่อเช้าเหนื่อย", tip: "เล่ามุกให้เพื่อนฟังสักมุก แป้กก็นับ" },
  { icon: "🎈", title: "ดวงจังหวะดี", text: "งานไม่ชนกัน มีเวลาให้นั่งพักระหว่างงานพอดี ๆ", tip: "ลุกมายืดเส้นสักนิด หลังจะขอบคุณ" },
  { icon: "🎬", title: "ดวงตัดต่อลื่น", text: "เครื่องไม่ค้าง เพลงเข้าจังหวะ วิดีโอเสร็จก่อนขนมหมดถุง", tip: "กดบันทึกงาน แล้วลุกไปเดินเล่นสักรอบ" },
  { icon: "🌷", title: "ดวงคำขอบคุณ", text: "งานที่ตั้งใจทำมีคนเห็น และจะได้ยินคำว่า “ขอบคุณ” ตลอดปี", tip: "ขอบคุณตัวเองเป็นคนแรกเลย" },
  { icon: "🧩", title: "ดวงครบทีม", text: "งานใหญ่แค่ไหนก็ผ่านได้สบาย เพราะทีมนี้มีกันครบ", tip: "ถ่ายรูปรวมทีมไว้สักรูปตอนต้นปี" },
];

export const FORTUNES: FortuneSlip[] = SLIPS.map((s, i) => ({ no: i + 1, ...s }));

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

/** Slips on the TV: up to three at a time, by the clock like the wishes, but far less often. */
export const FORTUNE_EVERY_MIN = 15;
export const FORTUNE_SECONDS = 17;
export const fortunePageAt = (nowMs: number, pages: number): number => (pages > 0 ? Math.floor(nowMs / (FORTUNE_EVERY_MIN * 60_000)) % pages : 0);

/** 07:00–19:00; on the last working day only until 16:00, so the way to the 16:30 countdown is clear. */
export const fortuneAirs = (day: string, minutes: number): boolean =>
  fortuneSeason(day) !== null && minutes >= 7 * 60 && minutes < (day === lastWorkday(day.slice(0, 4)) ? 16 : 19) * 60;

/** Ticker line on the TV; null outside the season. */
export const fortuneTicker = (day: string): string | null =>
  fortuneSeason(day) ? '🥢 เซียมซีปีใหม่ · พิมพ์ "เซียมซี" ในแชทบอท ได้คนละใบ แล้วกดปุ่มให้ใบของคุณขึ้นจอนี้ได้ ถึง 8 ม.ค.' : null;
