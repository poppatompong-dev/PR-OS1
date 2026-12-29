// เซียมซีปีใหม่ ฝั่งบอท (owner, 28 Dec 2026). One slip per person per New Year; asking again
// shows the same one. Only the person who taps gets an answer, and nobody else sees the result
// unless that person presses 📺, which puts their slip on the office TV beside their cartoon
// (owner, 29 Dec 2026); 🙈 takes it down again. Someone who drew before the button existed types
// the word again, or finds the button on the farewell.
// The bot never sends a message of its own for this. It is found through:
//   · a button on the year-end farewell (last working day, 15:00)
//   · one line in the 08:00 summary on the first working day of the year
//   · the TV ticker
// The seniors (WORK_ONLY_IDS) are never offered it, even with "fun" switched on (owner, 28 Dec 2026).
// Stored in notification_runs (no new table):
//   fortune:<พ.ศ.>:<person id>      detail { no }   the slip
//   fortune-tv:<พ.ศ.>:<person id>   there = on the TV

import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInBangkok } from "@/lib/date";
import { claimRun, getPeopleByIds } from "@/lib/line/data";
import { appUrl } from "@/lib/line/messages";
import { FORTUNES, fortuneSeason, type FortuneSeason, type FortuneSlip, type ShownSlip } from "@/lib/monitor/fortune";
import { nickname } from "@/lib/monitor/nicknames";
import { WORK_ONLY_IDS, loadPrefs, wants } from "@/lib/notifications/prefs";
import { esc, sendTelegram, type TgButton, type TgMessage } from "@/lib/telegram/api";

export const FORTUNE_CB = "ft";
export const FORTUNE_BUTTON: TgButton = { text: "🥢 เสี่ยงเซียมซีปีใหม่", callback_data: `${FORTUNE_CB}|draw` };
const SHOW_BUTTON: TgButton = { text: "📺 ให้ใบของฉันขึ้นจอทีวี", callback_data: `${FORTUNE_CB}|show` };
const HIDE_BUTTON: TgButton = { text: "🙈 เอาใบของฉันลงจากจอ", callback_data: `${FORTUNE_CB}|hide` };
export const FORTUNE_CLOSED: TgMessage = { text: "🥢 เซียมซีปีใหม่เปิดให้เสี่ยงทายช่วงปลาย ธ.ค. – 8 ม.ค. ครับ แล้วเจอกันปีใหม่นะครับ" };

/** Only the word by itself, so a sentence with "ดวง" in it is still read as usual. */
export const isFortuneCommand = (text: string): boolean =>
  /^(?:🥢)?(?:\/fortune|(?:ขอ|อยาก)?(?:เสี่ยง|เขย่า)?เซียมซี(?:ปีใหม่)?|เสี่ยงทาย|(?:ขอ)?ดูดวง(?:ปีใหม่)?|ดวงปีใหม่)(?:หน่อย|ครับ|คับ|ค่ะ|คะ|จ้า|นะ)*$/i.test(text.replace(/\s+/g, ""));

const prefix = (s: FortuneSeason) => `fortune:${s.be}:`;
const tvPrefix = (s: FortuneSeason) => `fortune-tv:${s.be}:`;

async function drawn(admin: SupabaseClient, s: FortuneSeason): Promise<Map<string, number>> {
  const { data, error } = await admin.from("notification_runs").select("run_key, detail").like("run_key", `${prefix(s)}%`);
  if (error) throw new Error(`fortune: ${error.message}`);
  return new Map((data ?? []).map((r: { run_key: string; detail: { no?: number } | null }) => [r.run_key.slice(prefix(s).length), Number(r.detail?.no)]));
}

/** Who chose to have their slip on the TV, in the order they chose. */
async function shownIds(admin: SupabaseClient, s: FortuneSeason): Promise<string[]> {
  const { data, error } = await admin.from("notification_runs").select("run_key, created_at").like("run_key", `${tvPrefix(s)}%`).order("created_at", { ascending: true });
  if (error) throw new Error(`fortune: ${error.message}`);
  return (data ?? []).map((r: { run_key: string }) => r.run_key.slice(tvPrefix(s).length));
}

/** The person's slip: the one they have, or a new one nobody else has while there are any left. */
export async function drawFortune(admin: SupabaseClient, personId: string, s: FortuneSeason, rand: () => number = Math.random): Promise<{ slip: FortuneSlip; again: boolean }> {
  const slipOf = (no: number | undefined) => FORTUNES.find((f) => f.no === no);
  const all = await drawn(admin, s);
  const mine = slipOf(all.get(personId));
  if (mine) return { slip: mine, again: true };
  const taken = new Set(all.values());
  const free = FORTUNES.filter((f) => !taken.has(f.no));
  const pool = free.length ? free : FORTUNES;
  const slip = pool[Math.floor(rand() * pool.length)];
  if (await claimRun(admin, `${prefix(s)}${personId}`, { no: slip.no })) return { slip, again: false };
  // A double tap: the other one was first, so show what it drew.
  return { slip: slipOf((await drawn(admin, s)).get(personId)) ?? slip, again: true };
}

/** button: 📺 or 🙈; left out for the seniors, whose slip stays between them and the bot. */
export function fortuneMessage(s: FortuneSeason, slip: FortuneSlip, again: boolean, button: TgButton | null = null): TgMessage {
  return {
    ...(button ? { buttons: [[button]] } : {}),
    photo: appUrl(`/fortune/${slip.no}.jpg`),
    text: [
      `🥢 <b>เซียมซีปีใหม่ ${s.be} · ใบที่ ${slip.no}</b>${again ? " (ใบเดิมของคุณ)" : ""}`,
      "",
      `${slip.icon} <b>${esc(slip.title)}</b>`,
      esc(slip.text),
      "",
      `✨ เคล็ดเสริมดวง: ${esc(slip.tip)}`,
    ].join("\n"),
  };
}

/** Draws and sends to the one who asked. If the picture cannot go out, the words go alone. */
export async function sendFortune(admin: SupabaseClient, chatId: number, personId: string, today = todayInBangkok()): Promise<void> {
  const s = fortuneSeason(today);
  if (!s) return void (await sendTelegram(chatId, FORTUNE_CLOSED));
  const { slip, again } = await drawFortune(admin, personId, s);
  const shown = again && (await shownIds(admin, s)).includes(personId);
  const msg = fortuneMessage(s, slip, again, WORK_ONLY_IDS.has(personId) ? null : shown ? HIDE_BUTTON : SHOW_BUTTON);
  const res = await sendTelegram(chatId, msg);
  if (!res.ok) await sendTelegram(chatId, { text: msg.text, buttons: msg.buttons });
}

/** 📺 / 🙈 pressed. button = what the message should offer now; null = leave the message as it is. */
export async function setFortuneShown(admin: SupabaseClient, personId: string, on: boolean, today = todayInBangkok()): Promise<{ toast: string; button: TgButton | null }> {
  const s = fortuneSeason(today);
  if (!s) return { toast: "เซียมซีปีใหม่ปิดแล้วครับ", button: null };
  if (WORK_ONLY_IDS.has(personId) || !(await drawn(admin, s)).has(personId)) return { toast: 'ยังไม่มีใบครับ พิมพ์ "เซียมซี" ก่อนนะครับ', button: null };
  if (on) {
    await claimRun(admin, `${tvPrefix(s)}${personId}`);
    return { toast: "📺 ได้เลยครับ ใบของคุณจะขึ้นจอในรอบถัดไป", button: HIDE_BUTTON };
  }
  const { error } = await admin.from("notification_runs").delete().eq("run_key", `${tvPrefix(s)}${personId}`);
  if (error) throw new Error(`fortune: ${error.message}`);
  return { toast: "🙈 เอาลงแล้วครับ จอจะเปลี่ยนตามในไม่กี่นาที", button: SHOW_BUTTON };
}

/** Public TV feed: nickname and slip of the people who chose to show theirs, nobody else. */
export async function loadShownSlips(admin: SupabaseClient, today = todayInBangkok()): Promise<ShownSlip[]> {
  const s = fortuneSeason(today);
  if (!s) return [];
  const ids = (await shownIds(admin, s)).filter((id) => !WORK_ONLY_IDS.has(id));
  if (!ids.length) return [];
  const [slips, people] = await Promise.all([drawn(admin, s), getPeopleByIds(admin, ids)]);
  const nameOf = new Map(people.map((p) => [p.id, nickname(p.id, p.displayName)]));
  return ids.flatMap((id) => {
    const no = slips.get(id), name = nameOf.get(id);
    return no && name ? [{ personId: id, name, no }] : [];
  });
}

/** Who may still be offered a slip in a message that goes out anyway: in season and not drawn yet. */
export async function fortuneOffer(admin: SupabaseClient, today: string): Promise<(personId: string) => boolean> {
  const s = fortuneSeason(today);
  if (!s) return () => false;
  const have = await drawn(admin, s);
  return (id) => !have.has(id) && !WORK_ONLY_IDS.has(id);
}

/** The button for the year-end farewell: draw one, or put the one they have on the TV; null for the rest. */
export async function fortuneFarewellButton(admin: SupabaseClient, today: string): Promise<(personId: string) => TgButton | null> {
  const s = fortuneSeason(today);
  if (!s) return () => null;
  const [have, shown] = await Promise.all([drawn(admin, s), shownIds(admin, s)]);
  return (id) => (WORK_ONLY_IDS.has(id) || shown.includes(id) ? null : have.has(id) ? SHOW_BUTTON : FORTUNE_BUTTON);
}

/** One line for the 08:00 summary on the first working day of the year; null for everyone else. */
export async function fortuneReminder(admin: SupabaseClient, today: string): Promise<(personId: string) => string | null> {
  if (fortuneSeason(today)?.firstDayBack !== today) return () => null;
  const [prefs, offer] = await Promise.all([loadPrefs(admin), fortuneOffer(admin, today)]);
  return (id) => (offer(id) && wants(prefs, id, "fun") ? "🥢 เริ่มปีใหม่เบา ๆ พิมพ์ <b>เซียมซี</b> เสี่ยงทายได้คนละใบ ถึง 8 ม.ค." : null);
}
