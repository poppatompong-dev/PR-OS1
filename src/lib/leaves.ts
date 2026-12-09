// ใครหยุด/ลา (owner, 9 Dec 2026 — "อยากให้ระบบรับรู้ว่าใครหยุด/ลา จะได้ปรับขั้นตอนการมอบหมายได้ถูก").
// Not the municipality's leave system: no leave type, no approval — only "not here".
// Staff tell the bot ("ลา"), พี่เอิร์ธ/admins can record it for someone ("บันทึกลา").
// Kept in the settings table under one key (no schema change).

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, todayInBangkok } from "@/lib/date";

export type LeavePart = "full" | "am" | "pm";
export type Leave = {
  id: string; // 8 hex, short enough for Telegram buttons
  personId: string;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD, >= from
  part: LeavePart; // am/pm only for a single day
  by: string; // who recorded it (person id)
  at: string; // ISO
  /** พี่เอิร์ธ (and heads with ⛔ on) were told; false = still to tell in office hours. */
  told?: boolean;
  /** Cancelled after พี่เอิร์ธ was told: kept only until the "ยกเลิกลา" notice goes out. */
  cancelled?: boolean;
  cancelledBy?: string;
};

export const LEAVES_KEY = "leaves";
export const PART_LABEL: Record<LeavePart, string> = { full: "เต็มวัน", am: "ครึ่งเช้า", pm: "ครึ่งบ่าย" };
/** ครึ่งเช้า 08:30–12:00 · ครึ่งบ่าย 12:00–16:30 (owner, 9 Dec 2026). */
export const NOON = "12:00";
export const MAX_DAYS_AHEAD = 90;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isPart = (p: unknown): p is LeavePart => p === "full" || p === "am" || p === "pm";

export function cleanLeaves(raw: unknown): Leave[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (l): l is Leave =>
      !!l && typeof l === "object" && typeof l.id === "string" && typeof l.personId === "string" &&
      ISO.test(String(l.from)) && ISO.test(String(l.to)) && l.to >= l.from && isPart(l.part),
  );
}

/** Every stored entry, cancelled ones waiting for their notice included. */
export async function loadAllLeaves(admin: SupabaseClient): Promise<Leave[]> {
  try {
    const { data } = await admin.from("settings").select("value").eq("key", LEAVES_KEY).maybeSingle();
    return cleanLeaves(data?.value);
  } catch {
    return [];
  }
}

/** Leaves in force (cancelled ones left out). */
export async function loadLeaves(admin: SupabaseClient): Promise<Leave[]> {
  return (await loadAllLeaves(admin)).filter((l) => !l.cancelled);
}

async function saveLeaves(admin: SupabaseClient, leaves: Leave[]): Promise<void> {
  const { error } = await admin
    .from("settings")
    .upsert({ key: LEAVES_KEY, value: leaves, description: "วันลา/หยุดของทีม (บันทึกจาก Telegram)" }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

/** Past leaves (ended over 30 days ago) are dropped on each save to keep the row small. */
export function prune(leaves: Leave[], today = todayInBangkok()): Leave[] {
  const cut = addDays(today, -30);
  return leaves.filter((l) => l.to >= cut);
}

export function newLeaveId(): string {
  return Math.random().toString(16).slice(2, 10).padEnd(8, "0");
}

export async function addLeave(admin: SupabaseClient, l: Omit<Leave, "id" | "at" | "told">): Promise<Leave> {
  const leave: Leave = { ...l, part: l.from === l.to ? l.part : "full", id: newLeaveId(), at: new Date().toISOString(), told: false };
  const all = prune(await loadAllLeaves(admin));
  await saveLeaves(admin, [...all, leave]);
  return leave;
}

/**
 * Cancel a leave. When พี่เอิร์ธ was already told about it (and it has not ended), it stays as
 * { cancelled, told: false } until the "ยกเลิกลา" notice goes out; otherwise it is dropped.
 */
export async function removeLeave(admin: SupabaseClient, id: string, by?: string, today = todayInBangkok()): Promise<Leave | null> {
  const all = await loadAllLeaves(admin);
  const gone = all.find((l) => l.id === id && !l.cancelled) ?? null;
  if (!gone) return null;
  const keep = gone.told === true && gone.to >= today && !!by;
  await saveLeaves(admin, prune(keep ? all.map((l) => (l.id === id ? { ...l, cancelled: true, cancelledBy: by, told: false } : l)) : all.filter((l) => l.id !== id)));
  return gone;
}

/** Notices sent: leaves become told; cancelled ones are dropped. */
export async function markTold(admin: SupabaseClient, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const all = await loadAllLeaves(admin);
  await saveLeaves(admin, all.filter((l) => !(l.cancelled && ids.includes(l.id))).map((l) => (ids.includes(l.id) ? { ...l, told: true } : l)));
}

/** Does an existing leave already cover this one (same person, days and half)? */
export function covered(leaves: Leave[], personId: string, from: string, to: string, part: LeavePart): boolean {
  return leaves.some((l) => l.personId === personId && l.from <= from && to <= l.to && (l.part === "full" || l.part === part));
}

/**
 * The leave covering this person on this date, if any. Two halves on the same day
 * (ครึ่งเช้า + ครึ่งบ่าย) count as a full day.
 */
export function leaveOn(leaves: Leave[], personId: string, date: string): Leave | null {
  const hit = leaves.filter((l) => l.personId === personId && l.from <= date && date <= l.to && !l.cancelled);
  if (!hit.length) return null;
  const full = hit.find((l) => l.part === "full");
  if (full) return full;
  const parts = new Set(hit.map((l) => l.part));
  return parts.has("am") && parts.has("pm") ? { ...hit[0], part: "full" } : hit[0];
}

/** Does a leave part clash with a job from start to end (HH:MM)? */
export function partClashes(part: LeavePart, start: string, end: string | null): boolean {
  if (part === "full") return true;
  const s = start.slice(0, 5);
  const e = (end ?? start).slice(0, 5);
  if (part === "am") return s < NOON;
  return e > NOON || s >= NOON;
}

export function clashes(leaves: Leave[], personId: string, date: string, start: string, end: string | null): Leave | null {
  const l = leaveOn(leaves, personId, date);
  return l && partClashes(l.part, start, end) ? l : null;
}

/** Leaves touching [from, to], sorted by start. */
export function leavesBetween(leaves: Leave[], from: string, to: string): Leave[] {
  return leaves.filter((l) => l.to >= from && l.from <= to).sort((a, b) => a.from.localeCompare(b.from));
}

// ---- Thai dates ---------------------------------------------------------------------
const TH_DAY = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export function dayLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${TH_DAY[d.getUTCDay()]} ${d.getUTCDate()} ${TH_MON[d.getUTCMonth()]}`;
}
export function isWeekend(iso: string): boolean {
  const g = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return g === 0 || g === 6;
}

export function rangeLabel(l: Pick<Leave, "from" | "to" | "part">): string {
  if (l.from === l.to) return `${dayLabel(l.from)}${l.part === "full" ? "" : ` (${PART_LABEL[l.part]})`}`;
  return `${dayLabel(l.from)} – ${dayLabel(l.to)}`;
}

/** "ลา" / "ขอลา" / "แจ้งลา" / "/leave" — the person's own leave. */
export function isLeaveCommand(text: string): boolean {
  return /^(🏖)?(ลา|ขอลา|แจ้งลา|ลางาน|ลาหยุด|แจ้งหยุด|หยุดงาน|\/leave)$/i.test(text.replace(/\s+/g, ""));
}
/** "บันทึกลา" — พี่เอิร์ธ/admins record someone else's. */
export function isLeaveForCommand(text: string): boolean {
  return /^(บันทึกลา|ลาแทน|บันทึกวันลา|\/leavefor)$/i.test(text.replace(/\s+/g, ""));
}
export function isCancelLeaveCommand(text: string): boolean {
  return /^(ยกเลิกลา|ยกเลิกวันลา|ไม่ลาแล้ว|\/unleave)$/i.test(text.replace(/\s+/g, ""));
}
export function isWhoLeaveCommand(text: string): boolean {
  return /^(ใครลา|ใครลาบ้าง|ใครหยุด|ใครหยุดบ้าง|วันลา|\/leaves)$/i.test(text.replace(/\s+/g, ""));
}

// ---- Telegram callback data (≤ 64 bytes): lv|step|who|d1|d2|part ----------------------
// who = "me" or the person id without dashes; dates as YYMMDD.
export const LEAVE_CB = "lv";
export const packDate = (iso: string) => iso.slice(2).replaceAll("-", "");
export const unpackDate = (s: string | undefined): string | null => (s && /^\d{6}$/.test(s) ? `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}` : null);
// The whole id without dashes (32 chars): the seeded ids share their first 8 ("00000000…").
export const shortId = (id: string) => id.replace(/-/g, "");

export type LeaveCb = { step: string; who: string; d1: string | null; d2: string | null; part: LeavePart | null; arg?: string };
export function parseLeaveCb(data: string): LeaveCb | null {
  const [a, step, who, x, y, z] = data.split("|");
  if (a !== LEAVE_CB || !step) return null;
  return { step, who: who ?? "me", d1: unpackDate(x), d2: unpackDate(y), part: isPart(z) ? z : null, arg: x };
}
export const leaveCb = (step: string, who: string, d1?: string, d2?: string, part?: LeavePart) =>
  [LEAVE_CB, step, who, d1 ? packDate(d1) : "", d2 ? packDate(d2) : "", part ?? ""].join("|").replace(/\|+$/, "");

/** Option suffix in the web forms: on the job date when known, else the next leave. */
export function awayNote(leaves: Leave[] | undefined, date?: string): string {
  if (!leaves?.length) return "";
  if (date) {
    const l = leaveOn(leaves.map((x) => ({ ...x, personId: "_" })), "_", date);
    return l ? ` 🏖 ลาวันงานนี้${l.part === "full" ? "" : ` (${PART_LABEL[l.part]})`}` : "";
  }
  const next = [...leaves].sort((a, b) => a.from.localeCompare(b.from))[0];
  return ` 🏖 ลา ${rangeLabel(next)}`;
}
