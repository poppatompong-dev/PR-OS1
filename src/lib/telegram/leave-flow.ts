// แจ้งลา / บันทึกลา / ยกเลิกลา / ใครลา in Telegram (owner, 9 Dec 2026): calendar buttons,
// many days at once, เต็มวัน / ครึ่งเช้า / ครึ่งบ่าย for a single day. Jobs that fall on the
// leave go to พี่เอิร์ธ (and heads who keep ⛔ on) to find someone else; no clash → a quiet note.

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, todayInBangkok } from "@/lib/date";
import { canEditJobs, JOB_OWNER_ID } from "@/lib/auth/job-editor";
import { getAdminRecipientIds, getPeopleByIds, loadTasks, type LinePerson, type TaskItem } from "@/lib/line/data";
import { esc, sendTelegram, type TgButton, type TgMessage } from "@/lib/telegram/api";
import { jobsButton } from "@/lib/telegram/messages";
import { nickname } from "@/lib/monitor/nicknames";
import { HEAD_IDS } from "@/lib/notifications/head-brief";
import { keepWanting } from "@/lib/notifications/prefs";
import { mayNotifyJob, jobStartMs, officeOpen } from "@/lib/notifications/office-hours";
import {
  MAX_DAYS_AHEAD,
  addLeave,
  clashes,
  covered,
  loadAllLeaves,
  dayLabel,
  isWeekend,
  leaveCb,
  leavesBetween,
  loadLeaves,
  markTold,
  rangeLabel,
  removeLeave,
  shortId,
  type Leave,
  type LeaveCb,
  type LeavePart,
} from "@/lib/leaves";

const PAGE = 15; // days per calendar page (5 rows × 3)

function calendar(step: "s" | "e", who: string, first: string, count: number, from?: string): TgButton[][] {
  const rows: TgButton[][] = [];
  let row: TgButton[] = [];
  for (let i = 0; i < count; i++) {
    const d = addDays(first, i);
    row.push({ text: `${isWeekend(d) ? "· " : ""}${dayLabel(d)}`, callback_data: leaveCb(step, who, step === "s" ? d : from, step === "e" ? d : undefined) });
    if (row.length === 3) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length) rows.push(row);
  return rows;
}

const cancelRow: TgButton[] = [{ text: "✖️ ไม่ลาแล้ว", callback_data: "lv|x" }];

/** Step 1: the first day. `page` moves 15 days at a time. */
export function startPicker(who: string, whoName: string | null, page = 0, today = todayInBangkok()): TgMessage {
  const first = addDays(today, page * PAGE);
  const nav: TgButton[] = [];
  if (page > 0) nav.push({ text: "◀ ก่อนหน้า", callback_data: `lv|w|${who}|${page - 1}` });
  if ((page + 1) * PAGE < MAX_DAYS_AHEAD) nav.push({ text: "ถัดไป ▶", callback_data: `lv|w|${who}|${page + 1}` });
  return {
    text: [`🏖 <b>${whoName ? `บันทึกลาให้ ${esc(whoName)}` : "แจ้งลา / หยุด"}</b>`, "", "1️⃣ เลือก<b>วันแรก</b>ที่ลา 👇", `<i>${esc(dayLabel(first))} – ${esc(dayLabel(addDays(first, PAGE - 1)))} · จุด · = เสาร์-อาทิตย์</i>`].join("\n"),
    buttons: [...calendar("s", who, first, PAGE), ...(nav.length ? [nav] : []), cancelRow],
  };
}

/** Step 2: the last day (or just that one day). */
export function endPicker(who: string, from: string): TgMessage {
  return {
    text: [`🏖 วันแรก: <b>${esc(dayLabel(from))}</b>`, "", "2️⃣ ลาถึงวันไหน?"].join("\n"),
    buttons: [[{ text: `แค่วันเดียว (${dayLabel(from)})`, callback_data: leaveCb("e", who, from, from) }], ...calendar("e", who, addDays(from, 1), 14, from), cancelRow],
  };
}

/** Step 3 (single day only): full / morning / afternoon. */
export function partPicker(who: string, day: string): TgMessage {
  return {
    text: [`🏖 <b>${esc(dayLabel(day))}</b>`, "", "3️⃣ ลาช่วงไหน?"].join("\n"),
    buttons: [
      [{ text: "🌕 เต็มวัน", callback_data: leaveCb("p", who, day, day, "full") }],
      [{ text: "🌅 ครึ่งเช้า (08:30–12:00)", callback_data: leaveCb("p", who, day, day, "am") }],
      [{ text: "🌇 ครึ่งบ่าย (12:00–16:30)", callback_data: leaveCb("p", who, day, day, "pm") }],
      cancelRow,
    ],
  };
}

export function jobLine(t: TaskItem): string {
  return `• ${esc(dayLabel(t.event.eventDate))} ${t.event.startTime.slice(0, 5)} ${esc(t.event.title)} (${esc(t.roleName)})`;
}

/**
 * Jobs on the leave that still matter: a job that has already ended (a leave recorded late
 * for today) needs no one to stand in, and must not set off an after-hours alert.
 */
async function clashingTasks(admin: SupabaseClient, personId: string, from: string, to: string, part: LeavePart, now = new Date()): Promise<TaskItem[]> {
  const tasks = await loadTasks(admin, { from, to, personId });
  const leave = [{ id: "x", personId, from, to, part, by: "", at: "" }];
  return tasks.filter(
    (t) =>
      !t.unavailable &&
      jobStartMs(t.event.eventDate, t.event.endTime ?? t.event.startTime) > now.getTime() &&
      clashes(leave, personId, t.event.eventDate, t.event.startTime, t.event.endTime),
  );
}

/** Step 4: confirm, with the jobs it would clash with. */
export async function confirmMessage(admin: SupabaseClient, who: string, target: LinePerson, from: string, to: string, part: LeavePart): Promise<TgMessage> {
  const clash = await clashingTasks(admin, target.id, from, to, part);
  const lines = [`🏖 <b>ยืนยันการลา</b>`, "", `👤 ${esc(nickname(target.id, target.displayName))}`, `🗓 ${esc(rangeLabel({ from, to, part }))}`];
  if (clash.length) lines.push("", `⚠️ <b>ตรงกับงานที่ได้รับมอบหมาย ${clash.length} งาน</b>`, ...clash.slice(0, 8).map(jobLine), "<i>กดยืนยันแล้ว ระบบแจ้งพี่เอิร์ธให้หาคนแทนให้</i>");
  return {
    text: lines.join("\n"),
    buttons: [[{ text: "✅ ยืนยัน", callback_data: leaveCb("ok", who, from, to, part) }], cancelRow],
  };
}

// ---- notices -------------------------------------------------------------------------

function noticeText(l: Leave, name: string, clash: TaskItem[]): string {
  if (!clash.length) return `🏖 <b>${esc(name)}</b> ลา ${esc(rangeLabel(l))} · ไม่มีงานชน`;
  return [
    `🏖 <b>${esc(name)} ลา ${esc(rangeLabel(l))}</b>`,
    `⚠️ ตรงกับงานที่มอบหมายไว้ ${clash.length} งาน — ช่วยหาคนแทนด้วยครับ`,
    ...clash.slice(0, 8).map(jobLine),
  ].join("\n");
}

/**
 * Tell พี่เอิร์ธ (+ heads who keep ⛔ on, when jobs clash). Office hours only, except a clash
 * with a job before the next office morning. Returns true once it is dealt with.
 */
export async function tellLeave(admin: SupabaseClient, l: Leave, now = new Date()): Promise<boolean> {
  const [person] = await getPeopleByIds(admin, [l.personId]);
  if (!person) return true;
  const name = nickname(person.id, person.displayName);
  const clash = await clashingTasks(admin, l.personId, l.from, l.to, l.part, now);
  const urgentNow = clash.some((t) => mayNotifyJob(jobStartMs(t.event.eventDate, t.event.startTime), now));
  if (!officeOpen(now) && !(clash.length && urgentNow)) return false;
  // พี่เอิร์ธ recorded it himself: he saw the clashes on the confirm screen.
  const toEarth = l.by !== JOB_OWNER_ID;
  const ids = new Set<string>(toEarth ? [JOB_OWNER_ID] : []);
  if (clash.length) for (const id of await keepWanting(admin, HEAD_IDS, "urgent")) ids.add(id);
  ids.delete(l.personId);
  const people = (await getPeopleByIds(admin, [...ids])).filter((p) => p.telegramChatId);
  const msg: TgMessage = { text: noticeText(l, name, clash), silent: clash.length === 0, ...(clash.length ? { buttons: [[jobsButton()]] } : {}) };
  for (const p of people) await sendTelegram(p.telegramChatId!, msg);
  // Recorded by someone else: the person hears it too (quietly).
  if (l.by !== l.personId && person.telegramChatId) {
    await sendTelegram(person.telegramChatId, { text: `🏖 บันทึกวันลาให้แล้ว: <b>${esc(rangeLabel(l))}</b>\nไม่ถูกต้อง พิมพ์ <b>ยกเลิกลา</b> ได้เลย`, silent: true });
  }
  return true;
}

/**
 * A leave พี่เอิร์ธ already knew about was cancelled: tell him (quietly) so he stops looking for
 * someone. Office hours only. Returns true once it is dealt with.
 */
export async function tellCancel(admin: SupabaseClient, l: Leave, now = new Date()): Promise<boolean> {
  if (!officeOpen(now)) return false;
  const [person] = await getPeopleByIds(admin, [l.personId]);
  if (!person) return true;
  const name = nickname(person.id, person.displayName);
  const clash = await clashingTasks(admin, l.personId, l.from, l.to, l.part, now);
  const ids = new Set<string>(l.by !== JOB_OWNER_ID && l.cancelledBy !== JOB_OWNER_ID ? [JOB_OWNER_ID] : []);
  if (clash.length) for (const id of await keepWanting(admin, HEAD_IDS, "urgent")) ids.add(id);
  ids.delete(l.personId);
  if (l.cancelledBy) ids.delete(l.cancelledBy);
  const text = `↩️ <b>${esc(name)}</b> ยกเลิกลา ${esc(rangeLabel(l))} · มาทำงานตามปกติ${clash.length ? ` (งานที่มอบหมายไว้ ${clash.length} งาน ไม่ต้องหาคนแทนแล้ว)` : ""}`;
  for (const p of (await getPeopleByIds(admin, [...ids])).filter((x) => x.telegramChatId)) await sendTelegram(p.telegramChatId!, { text, silent: true });
  if (l.cancelledBy && l.cancelledBy !== l.personId && person.telegramChatId) {
    await sendTelegram(person.telegramChatId, { text: `↩️ ยกเลิกวันลาให้แล้ว: <b>${esc(rangeLabel(l))}</b>`, silent: true });
  }
  return true;
}

/** Scheduler hook (every 5 min): notices held back out of office hours. */
export async function runLeaveNotices(admin: SupabaseClient, now = new Date(), today = todayInBangkok()): Promise<number> {
  const pending = (await loadAllLeaves(admin)).filter((l) => l.told === false);
  const done: string[] = [];
  for (const l of pending) {
    // Ended before anyone could be told (e.g. over a weekend): nothing left to act on.
    if (l.to < today) done.push(l.id);
    else if (await (l.cancelled ? tellCancel(admin, l, now) : tellLeave(admin, l, now)).catch(() => false)) done.push(l.id);
  }
  await markTold(admin, done);
  return done.length;
}

// ---- lists ---------------------------------------------------------------------------

export async function whoIsAway(admin: SupabaseClient, today = todayInBangkok()): Promise<TgMessage> {
  const leaves = leavesBetween(await loadLeaves(admin), today, addDays(today, 13));
  if (!leaves.length) return { text: "🏖 <b>ใครลา</b> · 14 วันข้างหน้า\n\n🙌 ยังไม่มีใครแจ้งลา" };
  const people = new Map((await getPeopleByIds(admin, [...new Set(leaves.map((l) => l.personId))])).map((p) => [p.id, p]));
  const lines = leaves.map((l) => `• ${esc(nickname(l.personId, people.get(l.personId)?.displayName ?? ""))} · ${esc(rangeLabel(l))}`);
  return { text: ["🏖 <b>ใครลา</b> · 14 วันข้างหน้า", "", ...lines].join("\n") };
}

/** Own upcoming leaves (or everyone's for พี่เอิร์ธ/admins) with a cancel button each. */
export async function cancelList(admin: SupabaseClient, me: LinePerson, all: boolean, today = todayInBangkok()): Promise<TgMessage> {
  const leaves = (await loadLeaves(admin)).filter((l) => l.to >= today && (all || l.personId === me.id)).sort((a, b) => a.from.localeCompare(b.from));
  if (!leaves.length) return { text: "ℹ️ ไม่มีวันลาที่ยกเลิกได้" };
  const people = new Map((await getPeopleByIds(admin, [...new Set(leaves.map((l) => l.personId))])).map((p) => [p.id, p]));
  return {
    text: "↩️ <b>ยกเลิกวันลา</b> · กดรายการที่จะยกเลิก",
    buttons: leaves.slice(0, 12).map((l) => [{ text: `✖️ ${all ? `${nickname(l.personId, people.get(l.personId)?.displayName ?? "")} · ` : ""}${rangeLabel(l)}`, callback_data: `lv|del|${l.id}` }]),
  };
}

/** บันทึกลา: pick the person first. */
export async function peoplePicker(admin: SupabaseClient): Promise<TgMessage> {
  const { data } = await admin.from("people").select("id, display_name, is_active").eq("is_active", true).order("display_name");
  const admins = new Set(await getAdminRecipientIds(admin));
  const team = ((data ?? []) as Array<{ id: string; display_name: string }>).filter((p) => !p.display_name.startsWith("[ทดสอบ]") && p.display_name !== "ป๊อปปี้" && (!admins.has(p.id) || p.id === JOB_OWNER_ID));
  const rows: TgButton[][] = [];
  for (let i = 0; i < team.length; i += 2) rows.push(team.slice(i, i + 2).map((p) => ({ text: nickname(p.id, p.display_name), callback_data: `lv|who|${shortId(p.id)}` })));
  return { text: "🏖 <b>บันทึกลาแทน</b> · เลือกชื่อ 👇", buttons: [...rows, cancelRow] };
}

export async function canRecordFor(admin: SupabaseClient, personId: string): Promise<boolean> {
  return (await canEditJobs(admin, personId)) || (await getAdminRecipientIds(admin)).includes(personId);
}

/** Resolve "me" / an id without dashes to a person. */
export async function resolveWho(admin: SupabaseClient, me: LinePerson, who: string): Promise<LinePerson | null> {
  if (who === "me") return me;
  const { data } = await admin.from("people").select("id").eq("is_active", true);
  const id = ((data ?? []) as Array<{ id: string }>).find((p) => shortId(p.id) === who)?.id;
  return id ? ((await getPeopleByIds(admin, [id]))[0] ?? null) : null;
}

export type LeaveStepResult = { toast?: string; edit?: TgMessage; send?: TgMessage[] };

/** Every lv|… button. */
export async function leaveStep(admin: SupabaseClient, me: LinePerson, cb: LeaveCb, today = todayInBangkok()): Promise<LeaveStepResult> {
  if (cb.step === "x") return { toast: "ยกเลิกแล้ว", edit: { text: "↩️ ไม่ได้บันทึกวันลา" } };
  if (cb.step === "del") {
    const all = await loadLeaves(admin);
    const l = all.find((x) => x.id === cb.who);
    if (!l) return { toast: "ไม่พบรายการนี้ (อาจยกเลิกไปแล้ว)" };
    if (l.personId !== me.id && !(await canRecordFor(admin, me.id))) return { toast: "ยกเลิกได้เฉพาะของตัวเองครับ" };
    // Ends today and the office has closed: by morning it is over, nobody needs telling.
    const late = l.to === today && !officeOpen();
    await removeLeave(admin, l.id, late ? undefined : me.id, today);
    // พี่เอิร์ธ knew about it: tell him now (office hours) or with the next scheduler run.
    let note = "";
    if (l.told && !late) {
      const sent = await tellCancel(admin, { ...l, cancelled: true, cancelledBy: me.id }).catch(() => false);
      if (sent) await markTold(admin, [l.id]);
      if (me.id !== JOB_OWNER_ID && l.by !== JOB_OWNER_ID) note = sent ? "\n📨 แจ้งพี่เอิร์ธแล้ว" : "\n📨 จะแจ้งพี่เอิร์ธในเวลาราชการ";
    }
    return { toast: "ยกเลิกวันลาแล้ว", edit: { text: `↩️ ยกเลิกวันลา <b>${esc(rangeLabel(l))}</b> แล้ว${note}` } };
  }
  const forOther = cb.who !== "me";
  if (forOther && !(await canRecordFor(admin, me.id))) return { toast: "บันทึกลาแทนได้เฉพาะพี่เอิร์ธ/แอดมินครับ" };

  const target = await resolveWho(admin, me, cb.who);
  if (!target) return { toast: "ไม่พบชื่อนี้" };
  const name = forOther ? nickname(target.id, target.displayName) : null;
  if (cb.step === "who") return { edit: startPicker(shortId(target.id), name, 0, today) };
  if (cb.step === "w") return { edit: startPicker(cb.who, name, Math.max(0, Number(cb.arg) || 0), today) };

  const { d1, d2 } = cb;
  if (!d1 || d1 < today) return { toast: "เลือกวันใหม่อีกครั้งครับ", edit: startPicker(cb.who, name, 0, today) };
  if (cb.step === "s") return { edit: endPicker(cb.who, d1) };
  if (!d2 || d2 < d1) return { edit: endPicker(cb.who, d1) };
  if (cb.step === "e") return { edit: d1 === d2 ? partPicker(cb.who, d1) : await confirmMessage(admin, cb.who, target, d1, d2, "full") };
  const part: LeavePart = d1 === d2 ? cb.part ?? "full" : "full";
  if (cb.step === "p") return { edit: await confirmMessage(admin, cb.who, target, d1, d2, part) };
  if (cb.step === "ok") {
    if (covered(await loadLeaves(admin), target.id, d1, d2, part)) return { toast: "บันทึกไว้แล้วครับ", edit: { text: `ℹ️ วันลา <b>${esc(rangeLabel({ from: d1, to: d2, part }))}</b> บันทึกไว้แล้ว\nดูรายการ พิมพ์ <b>ใครลา</b>` } };
    const leave = await addLeave(admin, { personId: target.id, from: d1, to: d2, part, by: me.id });
    const told = await tellLeave(admin, leave).catch(() => false);
    // Only today, recorded after the office closed: by the next office morning it is over.
    const over = !told && leave.to === today && !officeOpen();
    if (told || over) await markTold(admin, [leave.id]);
    const clash = await clashingTasks(admin, target.id, d1, d2, part);
    const lines = [`✅ <b>บันทึกวันลาแล้ว</b>`, `👤 ${esc(nickname(target.id, target.displayName))} · 🗓 ${esc(rangeLabel(leave))}`];
    if (me.id !== JOB_OWNER_ID && over) lines.push("📨 วันนี้เลิกงานแล้ว ไม่ต้องแจ้งพี่เอิร์ธ");
    else if (me.id !== JOB_OWNER_ID) lines.push(clash.length ? `⚠️ มีงานชน ${clash.length} งาน · ${told ? "แจ้งพี่เอิร์ธแล้ว" : "จะแจ้งพี่เอิร์ธในเวลาราชการ"} ให้หาคนแทน` : told ? "📨 แจ้งพี่เอิร์ธแล้ว" : "📨 จะแจ้งพี่เอิร์ธในเวลาราชการ");
    lines.push("", "<i>เปลี่ยนใจ พิมพ์ ยกเลิกลา</i>");
    return { toast: "บันทึกแล้ว", edit: { text: lines.join("\n") } };
  }
  return {};
}

