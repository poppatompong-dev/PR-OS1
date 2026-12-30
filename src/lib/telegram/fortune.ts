// เซียมซีปีใหม่ ฝั่งบอท (owner, 28 Dec 2026). One slip per person per New Year. Asking again, or
// 🥢 under the slip, keeps the slip and gives new words and a new tip, none twice until its list
// has run out (owner, 29 Dec 2026). Only the person who taps gets an answer, and nobody else sees the result
// unless that person presses 📺, which puts their slip on the office TV beside their cartoon
// (owner, 29 Dec 2026); 🙈 takes it down again. Someone who drew before the button existed types
// the word again, or finds the button on the farewell.
// The bot never sends a message of its own for this. It is found through:
//   · a button on the year-end farewell (last working day, 15:00)
//   · one line in the 08:00 summary on the first working day of the year
//   · the TV ticker
// The seniors (WORK_ONLY_IDS) are never offered it, even with "fun" switched on (owner, 28 Dec 2026).
// Stored in notification_runs (no new table):
//   fortune:<พ.ศ.>:<person id>      detail { no, n }   the slip, and how many times it was asked again
//   fortune-tv:<พ.ศ.>:<person id>   there = on the TV

import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInBangkok } from "@/lib/date";
import { claimRun, getPeopleByIds } from "@/lib/line/data";
import { appUrl } from "@/lib/line/messages";
import { FORTUNES, fortuneSeason, type FortuneSeason, type FortuneSlip, type ShownSlip } from "@/lib/monitor/fortune";
import { FORTUNE_TEXTS } from "@/lib/monitor/fortune-texts";
import { nickname } from "@/lib/monitor/nicknames";
import { WORK_ONLY_IDS, loadPrefs, wants } from "@/lib/notifications/prefs";
import { TIP_TOPICS, TIPS_OF } from "@/lib/telegram/fortune-tips";
import { editTelegramCaption, esc, sendTelegram, type TgButton, type TgMessage } from "@/lib/telegram/api";

export const FORTUNE_CB = "ft";
export const FORTUNE_BUTTON: TgButton = { text: "🥢 เสี่ยงเซียมซีปีใหม่", callback_data: `${FORTUNE_CB}|draw` };
const AGAIN_BUTTON: TgButton = { text: "🥢 เขย่าอีกครั้ง", callback_data: `${FORTUNE_CB}|again` };
const SHOW_BUTTON: TgButton = { text: "📺 ให้ใบของฉันขึ้นจอทีวี", callback_data: `${FORTUNE_CB}|show` };
const HIDE_BUTTON: TgButton = { text: "🙈 เอาใบของฉันลงจากจอ", callback_data: `${FORTUNE_CB}|hide` };
export const FORTUNE_CLOSED: TgMessage = { text: "🥢 เซียมซีปีใหม่เปิดให้เสี่ยงทายช่วงปลาย ธ.ค. – 8 ม.ค. ครับ แล้วเจอกันปีใหม่นะครับ" };

/** Only the word by itself, so a sentence with "ดวง" in it is still read as usual. */
export const isFortuneCommand = (text: string): boolean =>
  /^(?:🥢)?(?:\/fortune|(?:ขอ|อยาก)?(?:เสี่ยง|เขย่า)?เซียมซี(?:ปีใหม่)?|เสี่ยงทาย|(?:ขอ)?ดูดวง(?:ปีใหม่)?|ดวงปีใหม่)(?:หน่อย|ครับ|คับ|ค่ะ|คะ|จ้า|นะ)*$/i.test(text.replace(/\s+/g, ""));

const prefix = (s: FortuneSeason) => `fortune:${s.be}:`;
const tvPrefix = (s: FortuneSeason) => `fortune-tv:${s.be}:`;

type Drawn = { no: number; n: number };
async function drawn(admin: SupabaseClient, s: FortuneSeason): Promise<Map<string, Drawn>> {
  const { data, error } = await admin.from("notification_runs").select("run_key, detail").like("run_key", `${prefix(s)}%`);
  if (error) throw new Error(`fortune: ${error.message}`);
  return new Map((data ?? []).map((r: { run_key: string; detail: { no?: number; n?: number } | null }) => [r.run_key.slice(prefix(s).length), { no: Number(r.detail?.no), n: Number(r.detail?.n) || 0 }]));
}

/** Who chose to have their slip on the TV, in the order they chose. */
async function shownIds(admin: SupabaseClient, s: FortuneSeason): Promise<string[]> {
  const { data, error } = await admin.from("notification_runs").select("run_key, created_at").like("run_key", `${tvPrefix(s)}%`).order("created_at", { ascending: true });
  if (error) throw new Error(`fortune: ${error.message}`);
  return (data ?? []).map((r: { run_key: string }) => r.run_key.slice(tvPrefix(s).length));
}

/** Every tip a slip can give, its own first. */
export const tipsFor = (slip: FortuneSlip): string[] => [...new Set([slip.tip, ...TIPS_OF[slip.no].flatMap((k) => TIP_TOPICS[k].tips)])];

/** Item n of an endless walk through the list: every item once per round, in an order of the
 *  person's own, the first item first of all, and never the same one twice in a row. */
export function nthOf<T>(list: T[], seed: string, n: number): T {
  const order = (round: number): number[] => {
    let h = 2166136261;
    for (const c of `${seed}:${round}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const rand = () => { // mulberry32
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const a = list.map((_, i) => i);
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return round === 0 ? [0, ...a.filter((i) => i !== 0)] : a;
  };
  const round = Math.floor(n / list.length), at = n % list.length;
  const now = order(round);
  // The last item of a round is never moved (lists are longer than two), so one round back is enough.
  if (round > 0 && now[0] === order(round - 1)[list.length - 1]) [now[0], now[1]] = [now[1], now[0]];
  return list[now[at]];
}

/** The slip with the words of the person's n-th look at it. */
export const withWords = (slip: FortuneSlip, personId: string, n: number): FortuneSlip => ({
  ...slip,
  text: nthOf(FORTUNE_TEXTS[slip.no], `text:${personId}`, n),
  tip: nthOf(tipsFor(slip), `tip:${personId}`, n),
});

/** The person's slip: the one they have, with its next words, or a new one nobody else has while there are any left. */
export async function drawFortune(admin: SupabaseClient, personId: string, s: FortuneSeason, rand: () => number = Math.random): Promise<{ slip: FortuneSlip; again: boolean }> {
  const slipOf = (no: number | undefined) => FORTUNES.find((f) => f.no === no);
  const all = await drawn(admin, s);
  const have = all.get(personId);
  const mine = slipOf(have?.no);
  if (have && mine) {
    let n = have.n + 1;
    const { error } = await admin.from("notification_runs").update({ detail: { no: mine.no, n } }).eq("run_key", `${prefix(s)}${personId}`);
    if (error) n = 1 + Math.floor(rand() * 5000); // the count cannot be kept: any words will do
    return { slip: withWords(mine, personId, n), again: true };
  }
  const taken = new Set([...all.values()].map((d) => d.no));
  const free = FORTUNES.filter((f) => !taken.has(f.no));
  const pool = free.length ? free : FORTUNES;
  const slip = pool[Math.floor(rand() * pool.length)];
  if (await claimRun(admin, `${prefix(s)}${personId}`, { no: slip.no })) return { slip, again: false };
  // A double tap: the other one was first, so show what it drew.
  return { slip: slipOf((await drawn(admin, s)).get(personId)?.no) ?? slip, again: true };
}

/** 🥢 again, and under it 📺 or 🙈; the seniors get no TV button, their slip stays between them and the bot. */
export function fortuneMessage(s: FortuneSeason, slip: FortuneSlip, again: boolean, button: TgButton | null = null): TgMessage {
  return {
    buttons: slipButtons(button),
    photo: appUrl(`/fortune-v2/${slip.no}.jpg`),
    text: [
      `🥢 <b>เซียมซีปีใหม่ ${s.be} · ใบที่ ${slip.no}</b>${again ? " (ใบเดิม คำทำนายใหม่)" : ""}`,
      "",
      `${slip.icon} <b>${esc(slip.title)}</b>`,
      esc(slip.text),
      "",
      `✨ เคล็ดเสริมดวง: ${esc(slip.tip)}`,
    ].join("\n"),
  };
}

const slipButtons = (button: TgButton | null): TgButton[][] => [[AGAIN_BUTTON], ...(button ? [[button]] : [])];
/** The buttons after 📺/🙈: a slip keeps its 🥢; the farewell, and slips from before it existed, never had one. */
export const fortuneButtons = (button: TgButton, had: unknown): TgButton[][] => (JSON.stringify(had ?? "").includes(AGAIN_BUTTON.callback_data!) ? slipButtons(button) : [[button]]);

/** Draws and sends to the one who asked. If the picture cannot go out, the words go alone.
 *  edit = 🥢 was pressed under this slip: its words change in place, so the chat does not fill up. */
export async function sendFortune(admin: SupabaseClient, chatId: number, personId: string, today = todayInBangkok(), edit: number | null = null): Promise<void> {
  const s = fortuneSeason(today);
  if (!s) return void (await sendTelegram(chatId, FORTUNE_CLOSED));
  const { slip, again } = await drawFortune(admin, personId, s);
  const shown = again && (await shownIds(admin, s)).includes(personId);
  const msg = fortuneMessage(s, slip, again, WORK_ONLY_IDS.has(personId) ? null : shown ? HIDE_BUTTON : SHOW_BUTTON);
  if (edit && again && (await editTelegramCaption(chatId, edit, msg))) return;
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
    return { toast: "📺 ได้เลยครับ ในช่วงที่จอฉาย ใบจะขึ้นภายในราว 5 นาที แล้ววนมาทุก 15 นาที", button: HIDE_BUTTON };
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
    const no = slips.get(id)?.no, name = nameOf.get(id);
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
