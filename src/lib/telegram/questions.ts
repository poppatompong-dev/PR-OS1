// คำถามจากน้อง ๆ ที่บอทตอบเองไม่ได้ (owner, 6 Nov 2026): instead of a dead-end
// "ยังไม่เข้าใจ", the question goes to the admin recipients (ป๊อบ + พี่เอิร์ธ) on
// Telegram with a #Qxxxxx tag. An admin taps Reply on it and types the answer;
// the bot sends that answer back to whoever asked and tells the other admins it
// is done. Logged as audit team_question / team_answer. Free: Telegram only.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminRecipientIds, getFunRecipientIds, getPeopleByIds, type LinePerson } from "@/lib/line/data";
import { esc, sendTelegram, type TgMessage } from "@/lib/telegram/api";
import { titleFor } from "@/lib/telegram/chat";

export const Q_TAG = /#Q([A-Z0-9]{5})\b/;
const OWNER_IDS = new Set(["c6f31b24-ea1e-4394-9b98-79f26c476ab9"]); // ป๊อปปี้ (system owner)
const LAUGH = /^(5{2,}|ฮ่?า+|ha+|อิ+|อุ+|โอเค|ok|ค่ะ|คะ|ครับ|คับ|จ้า|จ้ะ|ได้|ๆ|\.)+$/i;

/** Worth a human's time: real Thai words (or a ?), not a laugh, an emoji or a key-mash. */
export function looksLikeQuestion(text: string): boolean {
  const t = text.replace(/[\s\p{Extended_Pictographic}️!.,~]/gu, "");
  if (t.length < 4 || LAUGH.test(t)) return false;
  const thai = (t.match(/[ก-ฮะ-ฺเ-ๅ]/g) ?? []).length;
  if (/[?？]/.test(text)) return true;
  // 9 Nov 2026: chatter ("อากาศร้อน", "ยินดีกับ…") reached the admins — a question needs a question word.
  return thai >= 4 && QUESTION_CUE.test(t);
}

/** Thai question words / asking for help / reporting a problem. */
export const QUESTION_CUE =
  /(ไหม|มั้ย|มั๊ย|ป่าว|เปล่า|ยังไง|ยังงัย|อย่างไร|ทำไง|ไง|ทำไม|เมื่อไร|เมื่อไหร่|ตอนไหน|ที่ไหน|ตรงไหน|ใคร|อะไร|กี่|หรือยัง|รึยัง|ช่วย|สอบถาม|ถามหน่อย|สงสัย|ไม่ได้|ไม่ขึ้น|ไม่เห็น|ไม่มา|ไม่ทำงาน|เสีย|ค้าง|error|ผิด|ปัญหา)/;

export function isChatter(text: string): boolean {
  const t = text.replace(/[\s\p{Extended_Pictographic}\uFE0F!.,~]/gu, "");
  return (t.match(/[ก-ฮะ-ฺเ-ๅ]/g) ?? []).length >= 4 && !looksLikeQuestion(text);
}

const newCode = () => Array.from({ length: 5 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

/**
 * พักคำถามไว้ให้ผู้ช่วยตอบก่อน (owner, 12 Nov 2026: "ไม่มีใครเป็นแอดมินนอกจากผม แต่ผมไม่มีเวลา …
 * ให้บอทตอบเองก่อน ติดจริงค่อยส่งต่อ"): Mon–Fri 09:00–16:00 a question waits in /settings for
 * the admin's helper (Claude, every ~15 min) instead of pinging the admins. Not answered in
 * HOLD_MINUTES → the scheduler sends it on to the admins as before (releaseHeldQuestions).
 */
export const HOLD_MINUTES = 35;
export function isHoldTime(now = new Date()): boolean {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", weekday: "short", hour: "2-digit", hour12: false }).formatToParts(now);
  const wd = p.find((x) => x.type === "weekday")?.value ?? "";
  const h = Number(p.find((x) => x.type === "hour")?.value ?? "0");
  return wd !== "Sat" && wd !== "Sun" && h >= 9 && h < 16;
}
// Off by default since 13 Nov 2026 (owner: the 15-minute answering rounds cost
// too much) — questions go to the admins at once again. QUESTION_HOLD=on brings it back.
export const holdNow = (now = new Date()) => process.env.QUESTION_HOLD === "on" && isHoldTime(now);

async function sendQuestionToAdmins(admin: SupabaseClient, askerId: string, who: string, text: string, code: string, late = false): Promise<number> {
  const ids = (await getFunRecipientIds(admin)).filter((id) => id !== askerId);
  const admins = (await getPeopleByIds(admin, ids)).filter((a) => a.telegramChatId);
  let sent = 0;
  for (const a of admins) {
    const res = await sendTelegram(a.telegramChatId!, {
      text: `❓ <b>คำถามจาก ${esc(who)}</b>${late ? " <i>(ยังไม่มีใครตอบ)</i>" : ""}\n\n${esc(text)}\n\n↩️ กด <b>ตอบกลับ (Reply)</b> ที่ข้อความนี้ แล้วพิมพ์คำตอบ บอทจะส่งถึง${esc(who)}ให้ · #Q${code}`,
    });
    if (res.ok) sent += 1;
  }
  return sent;
}

/** Forward to every admin recipient except the asker — or, in hold hours, keep it for the helper.
 *  Returns how many will see it (0 = nobody, or the asker is the owner). */
export async function forwardQuestion(admin: SupabaseClient, person: LinePerson, raw: string, held = holdNow()): Promise<number> {
  // The system owner's own test questions stay put; any other admin (the new head of
  // section, 12 Nov 2026) gets their question to the *other* admins.
  if (OWNER_IDS.has(person.id)) return 0;
  const ids = (await getFunRecipientIds(admin)).filter((id) => id !== person.id);
  const admins = (await getPeopleByIds(admin, ids)).filter((a) => a.telegramChatId);
  if (!admins.length) return 0;
  const text = raw.trim().slice(0, 800);
  const code = newCode();
  const who = titleFor(person.id, person.displayName);
  await admin.from("audit_logs").insert({
    entity_type: "person",
    entity_id: person.id,
    action: "team_question",
    changed_by: null,
    summary: "คำถามจากทีม (Telegram)",
    new_values: { text, code, via: "telegram", ...(held ? { held: true } : {}) },
  });
  if (held) return 1;
  return sendQuestionToAdmins(admin, person.id, who, text, code);
}

type QRow = { entity_id: string; action: string; new_values: { code?: string; text?: string; held?: boolean } | null; changed_at: string };

/** Send one held question on to the admins (the helper could not answer it, or nobody did in time). */
export async function escalateQuestion(admin: SupabaseClient, code: string, late = false): Promise<{ ok: boolean; sent: number; error?: string }> {
  const { data } = await admin.from("audit_logs").select("entity_id, action, new_values, changed_at").in("action", ["team_question", "team_answer", "team_question_fwd"]).order("changed_at", { ascending: false }).limit(600);
  const rows = (data ?? []) as QRow[];
  const q = rows.find((r) => r.action === "team_question" && r.new_values?.code === code);
  if (!q) return { ok: false, sent: 0, error: `ไม่พบคำถาม #Q${code}` };
  if (rows.some((r) => r.action !== "team_question" && r.new_values?.code === code)) return { ok: false, sent: 0, error: "ข้อนี้ตอบหรือส่งต่อไปแล้ว" };
  const [asker] = await getPeopleByIds(admin, [q.entity_id]);
  const who = asker ? titleFor(asker.id, asker.displayName) : "ทีม ปชส.";
  await admin.from("audit_logs").insert({ entity_type: "person", entity_id: q.entity_id, action: "team_question_fwd", changed_by: null, summary: "ส่งคำถามต่อให้แอดมิน", new_values: { code, late } });
  const sent = await sendQuestionToAdmins(admin, q.entity_id, who, String(q.new_values?.text ?? ""), code, late);
  return { ok: true, sent };
}

/** Scheduler safety net: held questions nobody answered within HOLD_MINUTES go to the admins. */
export async function releaseHeldQuestions(admin: SupabaseClient, now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - 3 * 86_400_000).toISOString();
  const { data } = await admin.from("audit_logs").select("entity_id, action, new_values, changed_at").in("action", ["team_question", "team_answer", "team_question_fwd"]).gte("changed_at", since).limit(600);
  const rows = (data ?? []) as QRow[];
  const handled = new Set(rows.filter((r) => r.action !== "team_question").map((r) => r.new_values?.code));
  const due = rows.filter((r) => r.action === "team_question" && r.new_values?.held && r.new_values.code && !handled.has(r.new_values.code) && now.getTime() - Date.parse(r.changed_at) >= HOLD_MINUTES * 60_000);
  let n = 0;
  for (const q of due) if ((await escalateQuestion(admin, q.new_values!.code!, true)).ok) n += 1;
  return n;
}

/** An admin replied to a #Q message. null = not an answer (handle the text as usual). */
export async function answerQuestion(admin: SupabaseClient, answerer: LinePerson, repliedTo: string, raw: string): Promise<TgMessage[] | null> {
  const code = repliedTo.match(Q_TAG)?.[1];
  if (!code) return null;
  const ids = await getAdminRecipientIds(admin);
  if (!ids.includes(answerer.id)) return null;
  const answer = raw.trim().slice(0, 1500);
  if (!answer) return null;

  const { data } = await admin.from("audit_logs").select("entity_id, new_values").eq("action", "team_question").order("created_at", { ascending: false }).limit(300);
  type Row = { entity_id: string; new_values: { code?: string; text?: string } | null };
  const q = ((data ?? []) as Row[]).find((r) => r.new_values?.code === code);
  if (!q) return [{ text: `⚠️ หาคำถาม #Q${code} ไม่เจอ · ตอบน้องในแชทส่วนตัวแทนนะ` }];
  const [asker] = await getPeopleByIds(admin, [q.entity_id]);
  const askerName = asker ? titleFor(asker.id, asker.displayName) : "เจ้าของคำถาม";
  if (!asker?.telegramChatId) return [{ text: `⚠️ ${esc(askerName)} ไม่ได้ผูก Telegram แล้ว ส่งคำตอบไม่ได้ · บอกเองนะ` }];

  const by = titleFor(answerer.id, answerer.displayName);
  const question = String(q.new_values?.text ?? "");
  const res = await sendTelegram(asker.telegramChatId, {
    text: `💬 <b>แอดมินตอบคำถามแล้ว</b> (${esc(by)})\n\n${esc(answer)}\n\n<i>คำถาม: ${esc(question.length > 120 ? `${question.slice(0, 119)}…` : question)}</i>\n\nถามต่อได้เลย พิมพ์มาในแชทนี้`,
  });
  if (!res.ok) return [{ text: `⚠️ ส่งคำตอบถึง${esc(askerName)}ไม่สำเร็จ ลองใหม่อีกครั้ง` }];

  await admin.from("audit_logs").insert({
    entity_type: "person",
    entity_id: asker.id,
    action: "team_answer",
    changed_by: null,
    summary: "แอดมินตอบคำถามทีม (Telegram)",
    new_values: { code, text: answer, by: answerer.id },
  });
  for (const a of await getPeopleByIds(admin, ids.filter((id) => id !== answerer.id))) {
    if (a.telegramChatId) await sendTelegram(a.telegramChatId, { text: `✅ ${esc(by)} ตอบคำถาม #Q${code} ของ${esc(askerName)}แล้ว` });
  }
  return [{ text: `✅ ส่งคำตอบถึง${esc(askerName)}แล้ว` }];
}

export type TeamQuestion = { code: string; personId: string; name: string; text: string; at: string; answer: { text: string; at: string } | null; held: boolean };

/** An unanswered question stays on the list this long; answered ones leave after `days`. */
const OPEN_DAYS = 180;

/** /settings "คำถามจากทีม" (owner, 12 Nov 2026: "คุยกับน้องให้จบข้อสงสัย"): open ones first. */
export async function loadTeamQuestions(admin: SupabaseClient, days = 21, now = new Date()): Promise<TeamQuestion[]> {
  const recent = now.getTime() - days * 86_400_000;
  const since = new Date(now.getTime() - Math.max(days, OPEN_DAYS) * 86_400_000).toISOString();
  const { data } = await admin
    .from("audit_logs")
    .select("entity_id, action, new_values, changed_at")
    .in("action", ["team_question", "team_answer", "team_question_fwd"])
    .gte("changed_at", since)
    .order("changed_at", { ascending: false })
    .limit(1000);
  type Row = { entity_id: string; action: string; new_values: { code?: string; text?: string; held?: boolean } | null; changed_at: string };
  const rows = ((data ?? []) as Row[]).reverse(); // oldest first: the latest answer wins
  const fwd = new Set(rows.filter((r) => r.action === "team_question_fwd").map((r) => r.new_values?.code));
  const answers = new Map<string, { text: string; at: string }>();
  for (const r of rows) if (r.action === "team_answer" && r.new_values?.code) answers.set(r.new_values.code, { text: String(r.new_values.text ?? ""), at: r.changed_at });
  const qs = rows.filter((r) => r.action === "team_question" && r.new_values?.code && (!answers.has(r.new_values.code) || Date.parse(r.changed_at) >= recent));
  const people = await getPeopleByIds(admin, [...new Set(qs.map((q) => q.entity_id))]);
  const nameOf = new Map(people.map((p) => [p.id, titleFor(p.id, p.displayName)]));
  return qs
    .map((q) => ({
      code: q.new_values!.code!,
      personId: q.entity_id,
      name: nameOf.get(q.entity_id) ?? "ไม่ทราบชื่อ",
      text: String(q.new_values?.text ?? ""),
      at: q.changed_at,
      answer: answers.get(q.new_values!.code!) ?? null,
      held: q.new_values?.held === true && !fwd.has(q.new_values.code),
    }))
    .sort((a, b) => Number(!!a.answer) - Number(!!b.answer) || b.at.localeCompare(a.at));
}

/** Answer from the web (admin): same message as a Telegram reply, logged as team_answer. */
export async function answerQuestionFromWeb(admin: SupabaseClient, code: string, raw: string, by: string): Promise<{ ok: boolean; error?: string; who?: string }> {
  const answer = raw.trim().slice(0, 1500);
  if (!answer) return { ok: false, error: "พิมพ์คำตอบก่อน" };
  const { data } = await admin.from("audit_logs").select("entity_id, new_values").eq("action", "team_question").order("changed_at", { ascending: false }).limit(300);
  type Row = { entity_id: string; new_values: { code?: string; text?: string } | null };
  const q = ((data ?? []) as Row[]).find((r) => r.new_values?.code === code);
  if (!q) return { ok: false, error: `ไม่พบคำถาม #Q${code}` };
  const [asker] = await getPeopleByIds(admin, [q.entity_id]);
  const who = asker ? titleFor(asker.id, asker.displayName) : "เจ้าของคำถาม";
  if (!asker?.telegramChatId) return { ok: false, error: `${who} ไม่ได้ผูก Telegram แล้ว ส่งคำตอบไม่ได้` };
  const question = String(q.new_values?.text ?? "");
  const res = await sendTelegram(asker.telegramChatId, {
    text: `💬 <b>แอดมินตอบคำถามแล้ว</b>\n\n${esc(answer)}\n\n<i>คำถาม: ${esc(question.length > 120 ? `${question.slice(0, 119)}…` : question)}</i>\n\nถามต่อได้เลย พิมพ์มาในแชทนี้`,
  });
  if (!res.ok) return { ok: false, error: `ส่งคำตอบถึง${who}ไม่สำเร็จ` };
  await admin.from("audit_logs").insert({
    entity_type: "person",
    entity_id: asker.id,
    action: "team_answer",
    changed_by: null,
    summary: "แอดมินตอบคำถามทีม (เว็บ)",
    new_values: { code, text: answer, by, via: "web" },
  });
  // A held question the admins never saw: no "answered" ping either (12 Nov 2026).
  const held = (q.new_values as { held?: boolean } | null)?.held === true;
  const { data: fwd } = held ? await admin.from("audit_logs").select("new_values").eq("action", "team_question_fwd").eq("entity_id", q.entity_id).limit(50) : { data: [] };
  const pinged = !held || ((fwd ?? []) as { new_values: { code?: string } | null }[]).some((r) => r.new_values?.code === code);
  if (pinged) {
    for (const a of await getPeopleByIds(admin, await getFunRecipientIds(admin))) {
      if (a.telegramChatId) await sendTelegram(a.telegramChatId, { text: `✅ ตอบคำถาม #Q${code} ของ${esc(who)}แล้ว (ทางเว็บ)` });
    }
  }
  return { ok: true, who };
}

/**
 * A joke typed without "มุก" (12 Nov 2026: "ทำไมลูกถึงปาบอลใส่แม่? .....เพราะแม่เป็นห่วง"
 * reached the admins as a question): a question followed by its own punchline.
 */
export function looksLikeJoke(text: string): boolean {
  const t = text.replace(/\s+/g, " ").trim();
  const q = t.search(/[?？]|ทำไม|อะไรเอ่ย|อะไรเอย|รู้ไหม|รู้มั้ย/);
  if (q < 0) return false;
  const after = t.slice(q);
  return /(\.{3,}|…|เฉลย|คำตอบ|ตอบ\s*[:：]|เพราะ)/.test(after) && after.replace(/^[^?？]*[?？]/, "").trim().length >= 3;
}

export function jokeHintText(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim();
  const m = t.match(/^(.*?[?？])\s*\.*\s*(.+)$/);
  const example = m ? `มุก ${m[1]} | ${m[2].replace(/^[.…\s]+/, "")}` : `มุก ${t}`;
  return `😂 เหมือนมุกเลย! ถ้าจะส่งขึ้นจอ / ประกวดมุก พิมพ์ขึ้นต้นด้วย "มุก" แบบนี้\n\n${esc(example.slice(0, 300))}`;
}

export type HelpSignal = { id: string; kind: "unknown" | "confused" | "note" | "buddy"; personId: string; name: string; text: string; at: string };

/** 🆘 ต้องการความช่วยเหลือ (owner, 12 Nov 2026: "หมั่นดูข้อความ … เผื่อต้องการความช่วยเหลือ"):
 *  what the bot didn't understand + "ยังงงอยู่" / "อยากบอก" answers, not yet handled. */
export async function loadHelpSignals(admin: SupabaseClient, days = 14, now = new Date()): Promise<HelpSignal[]> {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const { data } = await admin
    .from("audit_logs")
    .select("id, entity_id, action, new_values, changed_at")
    .in("action", ["bot_unknown", "pulse_reply", "help_done", "buddy_optin"])
    .gte("changed_at", since)
    .order("changed_at", { ascending: false })
    .limit(400);
  type Row = { id: string; entity_id: string; action: string; new_values: { text?: string; answer?: string; note?: string; buddy?: boolean; on?: boolean } | null; changed_at: string };
  const rows = (data ?? []) as Row[];
  const done = new Set(rows.filter((r) => r.action === "help_done").map((r) => r.entity_id));
  const sig = rows.filter(
    (r) => !done.has(r.id) && (r.action === "bot_unknown" || r.action === "buddy_optin" || (r.action === "pulse_reply" && (r.new_values?.answer === "confused" || r.new_values?.answer === "note"))),
  );
  const people = await getPeopleByIds(admin, [...new Set(sig.map((r) => r.entity_id))]);
  const nameOf = new Map(people.map((p) => [p.id, titleFor(p.id, p.displayName)]));
  return sig.map((r) => ({
    id: r.id,
    kind: r.action === "buddy_optin" || r.new_values?.buddy ? "buddy" : r.action === "bot_unknown" ? "unknown" : r.new_values?.answer === "confused" ? "confused" : "note",
    personId: r.entity_id,
    name: nameOf.get(r.entity_id) ?? "ไม่ทราบชื่อ",
    text: r.action === "buddy_optin" ? (r.new_values?.on ? "🤝 เปิดรับชวนคุยแล้ว" : "🙅 ไม่รับ / หยุดชวนคุย") : String(r.new_values?.text ?? r.new_values?.note ?? (r.new_values?.answer === "confused" ? "กด 😕 ยังงงอยู่" : "")),
    at: r.changed_at,
  }));
}
