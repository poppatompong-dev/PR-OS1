// ใครรับข้อความอะไร — set by each person in Telegram ("ตั้งค่าแจ้งเตือน"), 9 Dec 2026
// (owner: หัวหน้าฝ่ายแจ้งว่าบอทส่งข้อความอยู่ตลอด). Kept in the settings table under one
// key, so no schema change: { [personId]: kinds switched OFF }.
// A person's own job cards and reminders are never switchable: that is the work itself.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { TgMessage } from "@/lib/telegram/api";

export type NotifyKind = "brief" | "urgent" | "report" | "fun" | "daily";
export const NOTIFY_KINDS: NotifyKind[] = ["brief", "urgent", "report", "fun", "daily"];
export const PREFS_KEY = "notify_prefs";

export const KIND_LABEL: Record<NotifyKind, string> = {
  brief: "🌅 สรุปงานทีม 08:00",
  urgent: "⛔ แจ้งด่วน (ไม่สะดวก · ยังไม่มีคนรับ)",
  report: "🕓 รายงาน 16:00",
  fun: "🎨 คำขอลุค · มุก · คำถามน้อง · ระบบ",
  daily: "☀️ สรุปงานของฉันตอนเช้า",
};

export type Prefs = Record<string, NotifyKind[]>;

const SAMATCHA = "774174ff-e0cc-4bc5-922e-13fd1b05750d";
const EARTH = "00000000-0000-0000-0000-000000000502";
const PAI = "00000000-0000-0000-0000-000000000501";
/** ผู้ใหญ่: work messages only, whatever is stored (owner, 28 Dec 2026: "ห้ามสร้างความรำคาญกับ
 *  ผู้ใหญ่เด็ดขาด โดยเฉพาะพี่เอิร์ธ"). Festive notes, medals, looks, jokes and team requests never go to them. */
export const WORK_ONLY_IDS: ReadonlySet<string> = new Set([SAMATCHA, EARTH, PAI]);
/** Starting point until the person changes it themselves. */
export const DEFAULT_OFF: Prefs = {
  [SAMATCHA]: ["report", "fun"], // สรุป 08:00 + ด่วน เท่านั้น (owner, 9 Dec 2026)
  [EARTH]: ["fun"], // งานเท่านั้น (owner via พี่เอิร์ธ, 20 Nov 2026)
};

const isKind = (k: unknown): k is NotifyKind => typeof k === "string" && (NOTIFY_KINDS as string[]).includes(k);

export function cleanPrefs(raw: unknown): Prefs {
  const out: Prefs = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) if (Array.isArray(v)) out[id] = [...new Set(v.filter(isKind))];
  return out;
}

/** Stored choice wins; otherwise the default above. */
export function offKinds(prefs: Prefs, personId: string): NotifyKind[] {
  return prefs[personId] ?? DEFAULT_OFF[personId] ?? [];
}

export function wants(prefs: Prefs, personId: string, kind: NotifyKind): boolean {
  if (kind === "fun" && WORK_ONLY_IDS.has(personId)) return false;
  return !offKinds(prefs, personId).includes(kind);
}

export async function loadPrefs(admin: SupabaseClient): Promise<Prefs> {
  try {
    const { data } = await admin.from("settings").select("value").eq("key", PREFS_KEY).maybeSingle();
    return cleanPrefs(data?.value);
  } catch {
    return {};
  }
}

/** Only the ids that still want this kind. A failed read keeps everyone (never silences work by accident). */
export async function keepWanting(admin: SupabaseClient, ids: string[], kind: NotifyKind): Promise<string[]> {
  const prefs = await loadPrefs(admin);
  return ids.filter((id) => wants(prefs, id, kind));
}

export function toggled(prefs: Prefs, personId: string, kind: NotifyKind, on: boolean): Prefs {
  const off = new Set(offKinds(prefs, personId));
  if (on) off.delete(kind);
  else off.add(kind);
  return { ...prefs, [personId]: NOTIFY_KINDS.filter((k) => off.has(k)) };
}

export async function setPref(admin: SupabaseClient, personId: string, kind: NotifyKind, on: boolean): Promise<Prefs> {
  const next = toggled(await loadPrefs(admin), personId, kind, on);
  const { error } = await admin
    .from("settings")
    .upsert({ key: PREFS_KEY, value: next, description: "การแจ้งเตือนที่แต่ละคนปิดไว้ (ตั้งเองใน Telegram)" }, { onConflict: "key" });
  if (error) throw new Error(error.message);
  return next;
}

/** Which switches a person sees: the team's ones only for heads/admins. */
export function kindsFor(watcher: boolean): NotifyKind[] {
  return watcher ? NOTIFY_KINDS : ["daily"];
}

export const PREFS_CB = "np";

export function prefsMessage(prefs: Prefs, personId: string, watcher: boolean, saved?: string): TgMessage {
  const kinds = kindsFor(watcher).filter((k) => k !== "fun" || !WORK_ONLY_IDS.has(personId));
  const lines = [
    "🔔 <b>ตั้งค่าแจ้งเตือน</b>",
    "กดเพื่อเปิด/ปิดได้เลย · มีผลทันที",
    "",
    ...kinds.map((k) => `${wants(prefs, personId, k) ? "✅" : "🔕"} ${KIND_LABEL[k]}`),
    "",
    "<i>การ์ดงานของตัวเองและเตือนก่อนงาน ส่งเสมอ</i>",
  ];
  if (saved) lines.push("", `💾 ${saved}`);
  return {
    text: lines.join("\n"),
    buttons: kinds.map((k) => {
      const on = wants(prefs, personId, k);
      return [{ text: `${on ? "✅ เปิดอยู่" : "🔕 ปิดอยู่"} · ${KIND_LABEL[k]}`, callback_data: `${PREFS_CB}|${k}|${on ? 0 : 1}` }];
    }),
  };
}

export function isPrefsCommand(text: string): boolean {
  return /^(🔔)?(ตั้งค่าแจ้งเตือน|ตั้งค่าการแจ้งเตือน|ปรับแจ้งเตือน|แจ้งเตือน|ปิดแจ้งเตือน|ลดแจ้งเตือน|\/notify|\/settings)$/i.test(text.replace(/\s+/g, ""));
}

export function parseKind(k: string | undefined): NotifyKind | null {
  return isKind(k) ? k : null;
}
