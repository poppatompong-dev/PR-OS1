// ย้อนดูปีนี้ (owner, 23 Dec 2026): on the last working day of the year the office TV looks
// back at the work the team finished, and closes with a thank-you. Team totals only: no
// names, no job titles, no ranking of people.
//
// PR-OS has been in real use only since 11 Oct 2026, so this year's recap says "ตั้งแต่
// 11 ต.ค." and never claims the whole year. From 2027 on the window is 1 Jan.
// Pure; tests/year-recap.unit.test.ts covers it.

import { jobIcon } from "@/lib/events/job-icon";
import { isBirthdayJob } from "@/lib/monitor/birthday";
import { isTestTitle } from "@/lib/monitor/team-stats";
import { isWelcomeJob } from "@/lib/monitor/welcome";
import { TH_MONTH_LONG, TH_MONTH_SHORT, isoParts } from "@/lib/monitor/thai-time";

/** The day PR-OS went into real use: nothing before it was recorded. */
export const PROS_START = "2026-10-11";

/**
 * คำขอบคุณจากหัวหน้า. It speaks for a real person, so it stays a draft until the owner
 * confirms the words: while `confirmed` is false only previews show it, and the TV closes
 * with TEAM_THANKS instead.
 */
export const HEAD_THANKS = {
  confirmed: false,
  from: "หัวหน้าฝ่ายบริการและเผยแพร่วิชาการ",
  lines: ["ที่ช่วยกันดูแลงานมาด้วยดีเสมอ", "ทุกงานสำเร็จได้เพราะเราช่วยกัน", "พักผ่อนให้เต็มที่ แล้วพบกันใหม่ปีหน้า"],
};
export const TEAM_THANKS = { from: "", lines: ["ทุกงานสำเร็จได้เพราะเราช่วยกัน", "พักผ่อนให้เต็มที่ แล้วพบกันใหม่ปีหน้า"] };

export type RecapJob = { id: string; title: string; screenTitle?: string | null; icon?: string | null; date: string; start: string; place: string | null };

export type YearRecap = {
  from: string;
  to: string;
  /** Under a full year of records: say since when. */
  partial: boolean;
  jobs: number;
  slots: number;
  places: number;
  days: number;
  months: Array<{ label: string; jobs: number }>;
  kinds: Array<{ emoji: string; label: string; jobs: number }>;
  weekend: number;
  early: number;
  evening: number;
  busiest: { date: string; jobs: number } | null;
  /** Made-up numbers (local preview without a database). */
  sample?: boolean;
};

/** 30 Dec, or the Friday before it when that is a weekend (31 Dec is a holiday). */
export function recapDay(year: number): string {
  const d = new Date(Date.UTC(year, 11, 30));
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
export const isRecapDay = (iso: string) => iso === recapDay(Number(iso.slice(0, 4)));

/** Six showings in office hours, away from the morning card, noon and the going-home card. */
export const RECAP_SLOTS = [9 * 60 + 15, 10 * 60 + 30, 11 * 60 + 40, 13 * 60 + 15, 14 * 60 + 30, 15 * 60 + 30];
export const RECAP_GRACE_MIN = 20;
/** The slot that is due now (it may start a little late behind another show), or null. */
export function recapSlot(minutes: number): number | null {
  return RECAP_SLOTS.find((s) => minutes >= s && minutes < s + RECAP_GRACE_MIN) ?? null;
}

export function recapFrom(year: number): string {
  const jan1 = `${year}-01-01`;
  return jan1 > PROS_START ? jan1 : PROS_START;
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const isWork = (j: RecapJob) => {
  const e = { title: j.title, screenTitle: j.screenTitle ?? "", status: "published" as const };
  return !isTestTitle(j.title) && !isBirthdayJob(e) && !isWelcomeJob(e); // those two are TV switches, not work
};

/** slots = one entry per person sent to a job (its event id). */
export function buildRecap(all: RecapJob[], slotEventIds: string[], today: string): YearRecap {
  const year = Number(today.slice(0, 4));
  const from = recapFrom(year);
  const jobs = all.filter((j) => j.date >= from && j.date <= today && isWork(j));
  const ids = new Set(jobs.map((j) => j.id));
  const count = <T,>(xs: T[]) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>());

  const perMonth = count(jobs.map((j) => Number(j.date.slice(5, 7))));
  const months = [];
  for (let m = Number(from.slice(5, 7)); m <= Number(today.slice(5, 7)); m++) months.push({ label: TH_MONTH_SHORT[m - 1], jobs: perMonth.get(m) ?? 0 });

  const icons = jobs.map((j) => jobIcon(j.title, j.icon)).filter((i) => i.key !== "photo"); // "งานทั่วไป" says nothing
  const kinds = [...count(icons)].sort((a, b) => b[1] - a[1] || a[0].label.localeCompare(b[0].label, "th")).slice(0, 5).map(([i, n]) => ({ emoji: i.emoji, label: i.label, jobs: n }));

  const perDay = [...count(jobs.map((j) => j.date))].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]));
  return {
    from,
    to: today,
    partial: !from.endsWith("-01-01"),
    jobs: jobs.length,
    slots: slotEventIds.filter((id) => ids.has(id)).length,
    places: new Set(jobs.map((j) => j.place?.replace(/\s+/g, "")).filter(Boolean)).size,
    days: perDay.length,
    months,
    kinds,
    weekend: jobs.filter((j) => [0, 6].includes(isoParts(j.date).weekday)).length,
    early: jobs.filter((j) => j.start && mins(j.start) < 8 * 60).length,
    evening: jobs.filter((j) => j.start && mins(j.start) >= 16 * 60 + 30).length,
    busiest: perDay.length && perDay[0][1] >= 2 ? { date: perDay[0][0], jobs: perDay[0][1] } : null,
  };
}

/** "11 ตุลาคม – 30 ธันวาคม 2569" */
export function recapSpan(r: Pick<YearRecap, "from" | "to">): string {
  const a = isoParts(r.from), b = isoParts(r.to);
  return `${a.d} ${TH_MONTH_LONG[a.m - 1]} – ${b.d} ${TH_MONTH_LONG[b.m - 1]} ${b.y + 543}`;
}

/** Only what really happened: a zero is left out instead of shown. */
export function recapMoments(r: YearRecap): Array<{ icon: string; n: number; text: string }> {
  const out = [];
  if (r.weekend) out.push({ icon: "🗓️", n: r.weekend, text: "งานในวันเสาร์–อาทิตย์" });
  if (r.early) out.push({ icon: "🌅", n: r.early, text: "งานที่เริ่มก่อน 8 โมงเช้า" });
  if (r.evening) out.push({ icon: "🌙", n: r.evening, text: "งานที่เริ่มหลังเลิกงาน" });
  if (r.busiest) {
    const p = isoParts(r.busiest.date);
    out.push({ icon: "🔥", n: r.busiest.jobs, text: `งานในวันที่ยุ่งที่สุด (${p.d} ${TH_MONTH_SHORT[p.m - 1]})` });
  }
  return out.slice(0, 4);
}

export const SAMPLE_RECAP: YearRecap = {
  from: "2026-10-11", to: "2026-12-30", partial: true, jobs: 128, slots: 264, places: 41, days: 63,
  months: [{ label: "ต.ค.", jobs: 31 }, { label: "พ.ย.", jobs: 44 }, { label: "ธ.ค.", jobs: 53 }],
  kinds: [
    { emoji: "🎤", label: "ประชุม / แถลงข่าว", jobs: 29 }, { emoji: "🎓", label: "อบรม / สัมมนา", jobs: 21 },
    { emoji: "🙏", label: "ทำบุญ / ศาสนา", jobs: 16 }, { emoji: "✂️", label: "พิธีเปิด / ส่งมอบ", jobs: 14 }, { emoji: "🏆", label: "กีฬา / แข่งขัน", jobs: 9 },
  ],
  weekend: 22, early: 17, evening: 12, busiest: { date: "2026-12-05", jobs: 6 }, sample: true,
};
