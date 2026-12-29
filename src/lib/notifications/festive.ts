// ข้อความเทศกาลในบอท (owner, 22 Dec 2026: "ได้นะ" to three short kinds). Dates switch
// themselves on and off in Bangkok time, every year, like the TV theme. The bot is not
// allowed to become chatty (20 Nov 2026), so:
//   เช้า 24–25 ธ.ค.   the greeting line of the usual 08:00 summary changes; no extra message
//   ปิดงาน            19 ธ.ค.–3 ม.ค. (the TV's Christmas + new-year windows): a thank-you to
//                     the people on the job; one a day per person at most
//   ส่งท้ายปี          last working day before 31 ธ.ค. (a holiday), 15:00–16:30: once per person
// The last two go out in office hours only and never to someone who switched off "fun".
// Job cards, reminders and urgent notes never change.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isTelegramConfigured } from "@/lib/env";
import { claimRun, releaseRun } from "@/lib/line/data";
import { leaveOn, loadLeaves } from "@/lib/leaves";
import { festivalFor } from "@/lib/monitor/festivals";
import { lastWorkday } from "@/lib/monitor/wish-wall";
import { officeOpen } from "@/lib/notifications/office-hours";
import { loadPrefs, wants } from "@/lib/notifications/prefs";
import { esc, sendTelegram, type TgMessage } from "@/lib/telegram/api";
import { fortuneFarewellButton } from "@/lib/telegram/fortune";

const DAY = 24 * 3600_000;
/** Long enough for a job closed on Friday evening to be thanked on Monday. */
const LOOKBACK_DAYS = 3;
const FAREWELL_FROM_MIN = 15 * 60;

function bangkok(now: Date) {
  const local = new Date(now.getTime() + 7 * 3600_000).toISOString();
  return { date: local.slice(0, 10), minutes: Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16)) };
}

/** First lines of the 08:00 summary on 24–25 Dec (HTML-safe); null on every other day. */
export function festiveMorning(dateIso: string, who: string, jobsToday: number): string[] | null {
  const day = dateIso.slice(5);
  if (day !== "12-24" && day !== "12-25") return null;
  return [
    `🎄 สวัสดีเช้าวันคริสต์มาส${day === "12-24" ? "อีฟ" : ""}ครับ ${esc(who)}`,
    jobsToday > 0 ? `วันนี้มีงาน ${jobsToday} รายการ ขอให้ราบรื่นทุกงานนะครับ` : "ขอให้เป็นวันที่ดีนะครับ",
  ];
}

export function thanksOpen(dateIso: string): boolean {
  const key = festivalFor(dateIso)?.key;
  return key === "xmas" || key === "newyear";
}

export function closedThanks(titles: string[]): TgMessage {
  const shown = titles.slice(0, 5).map((t) => `• ${esc(t)}`);
  if (titles.length > 5) shown.push(`… และอีก ${titles.length - 5} งาน`);
  return { text: ["🎁 <b>ปิดงานเรียบร้อย ขอบคุณที่ช่วยกันครับ</b>", ...shown].join("\n") };
}

export function farewellDue(now: Date): boolean {
  const { date, minutes } = bangkok(now);
  if (!officeOpen(now)) return false;
  return date === lastWorkday(date.slice(0, 4)) && minutes >= FAREWELL_FROM_MIN;
}

export const FAREWELL: TgMessage = {
  text: "🎆 <b>ขอบคุณทีม ปชส. สำหรับทุกงานในปีนี้ครับ</b>\nพักผ่อนให้เต็มที่ เดินทางปลอดภัยครับ",
};

export type ClosedRow = {
  personId: string;
  chatId: number | null;
  active: boolean;
  unavailable: boolean;
  eventId: string;
  title: string;
};

/** One entry per person with every job closed since the last run. */
export function groupClosed(rows: ClosedRow[], skip: (personId: string) => boolean): Array<{ personId: string; chatId: number; titles: string[] }> {
  const by = new Map<string, { personId: string; chatId: number; jobs: Map<string, string> }>();
  for (const r of rows) {
    if (!r.chatId || !r.active || r.unavailable || skip(r.personId)) continue;
    const p = by.get(r.personId) ?? { personId: r.personId, chatId: r.chatId, jobs: new Map<string, string>() };
    p.jobs.set(r.eventId, r.title);
    by.set(r.personId, p);
  }
  return [...by.values()].map((p) => ({ personId: p.personId, chatId: p.chatId, titles: [...p.jobs.values()] }));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const one = (v: any) => (Array.isArray(v) ? v[0] : v);

/** Claim first, then send. A passing fault gives the claim back (the farewell is then retried on the next run). */
async function sendOnce(admin: SupabaseClient, key: string, chatId: number, message: TgMessage): Promise<boolean> {
  if (!(await claimRun(admin, key))) return false;
  const res = await sendTelegram(chatId, message);
  // Any other refusal (blocked bot, gone chat) would fail for ever.
  if (!res.ok && (res.status === 429 || (res.status ?? 0) >= 500)) await releaseRun(admin, key);
  return res.ok;
}

async function sendClosedThanks(admin: SupabaseClient, now: Date): Promise<number> {
  const today = bangkok(now).date;
  if (!thanksOpen(today)) return 0;
  const { data: closed, error } = await admin
    .from("audit_logs")
    .select("entity_id")
    .eq("entity_type", "event")
    .eq("action", "complete")
    .gte("changed_at", new Date(now.getTime() - LOOKBACK_DAYS * DAY).toISOString());
  if (error) throw new Error(`festive: ${error.message}`);
  const ids = [...new Set((closed ?? []).map((r) => String(r.entity_id)))];
  if (!ids.length) return 0;

  // Old jobs closed in a tidy-up are not news: only jobs held in the last few days.
  const { data, error: e2 } = await admin
    .from("assignments")
    .select("person_id, unavailable_at, person:people(telegram_chat_id, is_active), event:events!inner(id, title, event_date, status, deleted_at)")
    .eq("assignment_status", "assigned")
    .in("event_id", ids)
    .eq("event.status", "completed")
    .is("event.deleted_at", null)
    .gte("event.event_date", new Date(now.getTime() - (LOOKBACK_DAYS + 4) * DAY).toISOString().slice(0, 10));
  if (e2) throw new Error(`festive: ${e2.message}`);
  if (!data?.length) return 0;

  const fresh = new Set<string>();
  for (const id of new Set(data.map((a) => String(one(a.event).id)))) if (await claimRun(admin, `fest:done:${id}`)) fresh.add(id);
  if (!fresh.size) return 0;

  const [prefs, leaves] = await Promise.all([loadPrefs(admin), loadLeaves(admin)]);
  const rows: ClosedRow[] = data
    .filter((a) => fresh.has(String(one(a.event).id)))
    .map((a) => ({
      personId: a.person_id,
      chatId: Number(one(a.person)?.telegram_chat_id) || null,
      active: one(a.person)?.is_active !== false,
      unavailable: Boolean(a.unavailable_at),
      eventId: String(one(a.event).id),
      title: one(a.event).title,
    }));
  let sent = 0;
  for (const p of groupClosed(rows, (id) => !wants(prefs, id, "fun") || leaveOn(leaves, id, today)?.part === "full")) {
    if (await sendOnce(admin, `fest:thx:${today}:${p.personId}`, p.chatId, closedThanks(p.titles))) sent++;
  }
  return sent;
}

async function sendFarewell(admin: SupabaseClient, now: Date): Promise<number> {
  if (!farewellDue(now)) return 0;
  const { data, error } = await admin.from("people").select("id, telegram_chat_id, is_active").not("telegram_chat_id", "is", null);
  if (error) throw new Error(`festive: ${error.message}`);
  const [prefs, leaves] = await Promise.all([loadPrefs(admin), loadLeaves(admin)]);
  const { date } = bangkok(now);
  // The เซียมซี button rides on this message (28 Dec 2026); the farewell goes out even if that lookup fails.
  const buttonFor = await fortuneFarewellButton(admin, date).catch(() => () => null);
  let sent = 0;
  for (const p of data ?? []) {
    if (p.is_active === false || !wants(prefs, p.id, "fun")) continue;
    // Someone already on leave still gets it, without a sound.
    const silent = Boolean(leaveOn(leaves, p.id, date));
    const button = buttonFor(p.id);
    if (await sendOnce(admin, `fest:bye:${date.slice(0, 4)}:${p.id}`, Number(p.telegram_chat_id), { ...FAREWELL, silent, ...(button ? { buttons: [[button]] } : {}) })) sent++;
  }
  return sent;
}

/** Called by the notification processor on every run; does nothing outside its dates. */
export async function runFestiveNotes(admin: SupabaseClient, now = new Date()): Promise<number> {
  if (!isTelegramConfigured() || !officeOpen(now)) return 0;
  return (await sendClosedThanks(admin, now)) + (await sendFarewell(admin, now));
}
