// กำแพงคำอวยพรปีใหม่ ฝั่งบอท (owner, 23 Dec 2026). One wish per person; a new one replaces it.
//   · "อวยพร <ข้อความ>", "อวยพร" alone, or the button on the invitation
//   · it goes up without waiting for approval; the admins get a silent note with 🗑
//   · one invitation per person (office hours, "fun" on), one reminder line inside the
//     08:00 summary the working day before the wall opens — no other messages
// Stored in audit_logs (no new table), entity_id = the sender's person id:
//   ny_wish      new_values { text }
//   ny_wish_off  new_values { by }     taken down by the sender or an admin

import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInBangkok } from "@/lib/date";
import { isTelegramConfigured } from "@/lib/env";
import { leaveOn, loadLeaves } from "@/lib/leaves";
import { claimRun, getAdminRecipientIds, getFunRecipientIds, getPeopleByIds, releaseRun } from "@/lib/line/data";
import { nickname } from "@/lib/monitor/nicknames";
import { cleanWish, wallOpen, wishDay, wishSeason, type Wish, type WishSeason } from "@/lib/monitor/wish-wall";
import { officeOpen } from "@/lib/notifications/office-hours";
import { loadPrefs, wants } from "@/lib/notifications/prefs";
import { esc, sendTelegram, type TgMessage } from "@/lib/telegram/api";

export const WISH_CB = "wh";
export const WISH_WAIT_MIN = 30;

/** "อวยพร ขอให้…" → the wish; "อวยพร" alone → "" (ask for it); anything else → null. */
export function parseWishCommand(text: string): string | null {
  const m = text.match(/^(?:🎆\s*)?(?:\/wish|(?:ส่ง|เขียน|ขอ)?(?:คำ)?อวยพร(?:ปีใหม่)?)\s*[:：]?\s*([\s\S]*)$/i);
  if (!m) return null;
  const rest = m[1].trim();
  if (/^วันเกิด/.test(rest)) return null;
  // "อวยพรยังไง", "อวยพรได้ไหม", "อวยพรครับ": asking, not wishing.
  if (/^(ยังไง|ยังงัย|อย่างไร|ไง|ได้ไหม|ได้มั้ย|ได้ถึง|คืออะไร|ตรงไหน|ที่ไหน|เมื่อไ|หน่อย|ครับ|ค่ะ|คะ)/.test(rest)) return "";
  return rest;
}

/** A question to the bot while it waits for the wish ("พรุ่งนี้มีงานไหม"). Only by its ending:
 *  "ขอบคุณที่ช่วยกัน" has a question cue in it and is a wish. */
export const asksSomething = (t: string): boolean => /(ไหม|มั้ย|มั๊ย|ยังไง|เมื่อไร|เมื่อไหร่|ที่ไหน|[?？])\s*(ครับ|คับ|ค่ะ|คะ)?\s*$/.test(t);

export function wishPrompt(s: WishSeason): TgMessage {
  return {
    text: [
      "🎆 <b>เขียนคำอวยพรปีใหม่ถึงทีมได้เลยครับ</b>",
      `พิมพ์ส่งมา 1 ข้อความ ไม่เกิน 120 ตัวอักษร (ภายใน ${WISH_WAIT_MIN} นาที)`,
      `ขึ้นจอทีวีคู่กับตัวการ์ตูนของคุณ ${wishDay(s.wallFrom)} – ${wishDay(s.to)}`,
    ].join("\n"),
  };
}

export const WISH_CLOSED: TgMessage = { text: "🎆 กำแพงคำอวยพรเปิดรับ 20 ธ.ค. – 8 ม.ค. ครับ แล้วเจอกันช่วงปีใหม่นะครับ" };

type Row = { id: string; entity_id: string; action: string; new_values: { text?: string } | null; changed_at: string };

/** The wish each person has up now (their latest row), oldest first. */
async function currentWishes(admin: SupabaseClient, s: WishSeason): Promise<Row[]> {
  const { data, error } = await admin
    .from("audit_logs")
    .select("id, entity_id, action, new_values, changed_at")
    .in("action", ["ny_wish", "ny_wish_off"])
    .gte("changed_at", `${s.from}T00:00:00+07:00`)
    .order("changed_at", { ascending: true })
    .limit(1000);
  if (error) throw new Error(`wishes: ${error.message}`);
  const by = new Map<string, Row>();
  for (const r of (data ?? []) as Row[]) {
    by.delete(r.entity_id);
    by.set(r.entity_id, r);
  }
  return [...by.values()].filter((r) => r.action === "ny_wish" && r.new_values?.text);
}

export async function wishedIds(admin: SupabaseClient, s: WishSeason): Promise<Set<string>> {
  return new Set((await currentWishes(admin, s)).map((r) => r.entity_id));
}

/** Public TV feed: how many so far; the words themselves only once the wall is open. */
export async function loadWishWall(admin: SupabaseClient, today = todayInBangkok()): Promise<{ count: number; wishes: Wish[] }> {
  const s = wishSeason(today);
  if (!s) return { count: 0, wishes: [] };
  const rows = await currentWishes(admin, s);
  const nameOf = new Map((await getPeopleByIds(admin, rows.map((r) => r.entity_id))).map((p) => [p.id, nickname(p.id, p.displayName)]));
  const wishes = rows.filter((r) => nameOf.has(r.entity_id)).map((r) => ({ personId: r.entity_id, name: nameOf.get(r.entity_id)!, text: String(r.new_values!.text) }));
  return { count: wishes.length, wishes: wallOpen(s, today) ? wishes : [] };
}

export async function submitWish(admin: SupabaseClient, person: { id: string; displayName: string }, raw: string, today = todayInBangkok()): Promise<{ ok: boolean; message: TgMessage }> {
  const s = wishSeason(today);
  if (!s) return { ok: false, message: WISH_CLOSED };
  const c = cleanWish(raw);
  if (!c.ok) return { ok: false, message: { text: `⚠️ ${esc(c.error)}\nพิมพ์ส่งมาใหม่ได้เลยครับ` } };
  const { data, error } = await admin
    .from("audit_logs")
    .insert({ entity_type: "person", entity_id: person.id, action: "ny_wish", changed_by: null, summary: "ส่งคำอวยพรปีใหม่ขึ้นจอทีวี (Telegram)", new_values: { text: c.text } })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: { text: "⚠️ ส่งไม่สำเร็จ ลองใหม่อีกครั้งครับ" } };
  // Already saved: a hiccup while telling the admins must not look like a failure to the sender.
  await tellAdmins(admin, person, c.text, data.id).catch((e) => console.error("wish note failed", e instanceof Error ? e.message : e));
  const when = wallOpen(s, today) ? "จะขึ้นจอทีวีในไม่กี่นาที" : `จะขึ้นจอทีวีตั้งแต่ ${wishDay(s.wallFrom)}`;
  return {
    ok: true,
    message: {
      text: ["🎆 <b>รับคำอวยพรแล้ว ขอบคุณครับ</b>", `“${esc(c.text)}”`, "", `${when} · อยากแก้ พิมพ์ <b>อวยพร</b> ตามด้วยข้อความใหม่`].join("\n"),
      buttons: [[{ text: "🗑 เอาออก", callback_data: `${WISH_CB}|${data.id}` }]],
    },
  };
}

async function tellAdmins(admin: SupabaseClient, person: { id: string; displayName: string }, text: string, wishId: string): Promise<void> {
  const ids = (await getFunRecipientIds(admin)).filter((id) => id !== person.id);
  for (const a of await getPeopleByIds(admin, ids)) {
    if (!a.telegramChatId) continue;
    await sendTelegram(a.telegramChatId, {
      text: `🎆 <b>คำอวยพรจาก ${esc(nickname(person.id, person.displayName))}</b>\n“${esc(text)}”`,
      buttons: [[{ text: "🗑 ไม่ขึ้นจอ", callback_data: `${WISH_CB}|${wishId}` }]],
      silent: true,
    });
  }
}

/** 🗑 pressed by the sender or an admin. */
export async function removeWish(admin: SupabaseClient, wishId: string, by: { id: string }, today = todayInBangkok()): Promise<{ toast: string; done: string | null }> {
  const s = wishSeason(today);
  const row = s ? (await currentWishes(admin, s)).find((r) => r.id === wishId) : undefined;
  if (!row) return { toast: "ข้อความนี้ไม่ได้อยู่บนจอแล้ว", done: null };
  const own = row.entity_id === by.id;
  if (!own && !(await getAdminRecipientIds(admin)).includes(by.id)) return { toast: "เฉพาะเจ้าของข้อความหรือแอดมินครับ", done: null };
  const { error } = await admin
    .from("audit_logs")
    .insert({ entity_type: "person", entity_id: row.entity_id, action: "ny_wish_off", changed_by: null, summary: "เอาคำอวยพรปีใหม่ลงจากจอทีวี", new_values: { by: by.id } });
  if (error) return { toast: "ทำไม่สำเร็จ ลองใหม่อีกครั้งครับ", done: null };
  if (!own) {
    const [sender] = await getPeopleByIds(admin, [row.entity_id]);
    if (sender?.telegramChatId) await sendTelegram(sender.telegramChatId, { text: "🙏 คำอวยพรนี้ขอไม่ขึ้นจอนะครับ พิมพ์ <b>อวยพร</b> ตามด้วยข้อความใหม่ ส่งมาอีกครั้งได้เลยครับ", silent: true });
  }
  return { toast: "🗑 เอาออกแล้ว", done: `🗑 เอาออกจากจอแล้ว · “${esc(String(row.new_values?.text ?? ""))}”` };
}

export function wishInvite(s: WishSeason): TgMessage {
  return {
    text: `🎆 <b>ชวนส่งคำอวยพรปีใหม่ถึงทีมครับ</b>\nคนละ 1 ข้อความ จะขึ้นจอทีวีคู่กับตัวการ์ตูนของคุณตั้งแต่ ${wishDay(s.wallFrom)}`,
    buttons: [[{ text: "✍️ เขียนคำอวยพร", callback_data: `${WISH_CB}|new` }]],
  };
}

/** Called on every processor run: one invitation per person per season, before the wall opens. */
export async function runWishInvites(admin: SupabaseClient, now = new Date()): Promise<number> {
  if (!isTelegramConfigured() || !officeOpen(now)) return 0;
  const today = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10); // Bangkok
  const s = wishSeason(today);
  if (!s || today >= s.wallFrom) return 0;
  const { data, error } = await admin.from("people").select("id, telegram_chat_id, is_active").not("telegram_chat_id", "is", null);
  if (error) throw new Error(`wishes: ${error.message}`);
  const { data: runs } = await admin.from("notification_runs").select("run_key").like("run_key", `wish:inv:${s.be}:%`);
  const told = new Set((runs ?? []).map((r: { run_key: string }) => r.run_key));
  const todo = (data ?? []).filter((p) => p.is_active !== false && p.telegram_chat_id && !told.has(`wish:inv:${s.be}:${p.id}`));
  if (!todo.length) return 0;
  const [prefs, leaves, wished] = await Promise.all([loadPrefs(admin), loadLeaves(admin), wishedIds(admin, s)]);
  let sent = 0;
  for (const p of todo) {
    // Away today: asked on the next working day instead.
    if (!wants(prefs, p.id, "fun") || wished.has(p.id) || leaveOn(leaves, p.id, today)) continue;
    const key = `wish:inv:${s.be}:${p.id}`;
    if (!(await claimRun(admin, key))) continue;
    const res = await sendTelegram(Number(p.telegram_chat_id), wishInvite(s));
    if (res.ok) sent++;
    else if (res.status === 429 || (res.status ?? 0) >= 500) await releaseRun(admin, key);
  }
  return sent;
}

/** One line for the 08:00 summary the working day before the wall opens; null for everyone else. */
export async function wishReminder(admin: SupabaseClient, today: string): Promise<(personId: string) => string | null> {
  const s = wishSeason(today);
  if (!s || today !== s.remind) return () => null;
  const [prefs, wished] = await Promise.all([loadPrefs(admin), wishedIds(admin, s)]);
  return (id) => (wished.has(id) || !wants(prefs, id, "fun") ? null : `🎆 คำอวยพรขึ้นจอ ${wishDay(s.wallFrom)} · ยังส่งได้ พิมพ์ <b>อวยพร</b> ตามด้วยข้อความ`);
}
