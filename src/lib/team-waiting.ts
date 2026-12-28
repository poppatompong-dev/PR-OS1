// น้องรอคำตอบ (owner, 28 Dec 2026: "ตกหล่นไปแล้วมั้ง คราวหน้าอย่าให้เกิดขึ้นอีก").
// A request or question used to reach the admins once, as a single Telegram message;
// if that one was missed nothing brought it back. Now everything still open rides on
// the 08:00 summary every working day until someone answers or closes it. Only admins
// who get team requests see it ("fun" switched on), never the heads.
// รอเลือก is not listed: there the person has to choose, not us.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getFunRecipientIds } from "@/lib/line/data";
import { appUrl } from "@/lib/line/messages";
import { loadTeamRequests, type TeamRequest } from "@/lib/team-requests";
import { esc, type TgButton, type TgMessage } from "@/lib/telegram/api";
import { loadHelpSignals, loadTeamQuestions, type HelpSignal, type TeamQuestion } from "@/lib/telegram/questions";

export type WaitingItem = { icon: string; what: string; name: string; text: string; at: string };

const SHOWN = 8;
const DAY = 86_400_000;

/** Everything nobody has answered yet, the longest wait first. */
export function waitingItems(requests: TeamRequest[], questions: TeamQuestion[], help: HelpSignal[]): WaitingItem[] {
  return [
    ...requests
      .filter((r) => r.status === "received" || r.status === "doing")
      .map((r) => ({ icon: r.status === "doing" ? "🛠" : "📥", what: r.kind === "look_request" ? "ขอลุค" : "ไอเดียแก็ก", name: r.name, text: r.text, at: r.at })),
    ...questions.filter((q) => !q.answer).map((q) => ({ icon: "❓", what: "ถาม", name: q.name, text: q.text, at: q.at })),
    ...help.map((h) => ({ icon: "🆘", what: h.kind === "unknown" ? "บอทไม่เข้าใจ" : "บอกมา", name: h.name, text: h.text, at: h.at })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

const bangkokDay = (ms: number) => Math.floor((ms + 7 * 3600_000) / DAY);

function waited(at: string, now: Date): string {
  const days = bangkokDay(now.getTime()) - bangkokDay(Date.parse(at));
  return days <= 0 ? "วันนี้" : `รอ ${days} วัน`;
}

export function waitingLines(items: WaitingItem[], now = new Date()): string[] {
  if (!items.length) return [];
  const short = (t: string) => {
    const s = t.replace(/\s+/g, " ").trim();
    return s.length > 80 ? `${s.slice(0, 79).trimEnd()}…` : s;
  };
  return [
    `🙋 <b>น้องรอคำตอบ</b> · ${items.length} เรื่อง`,
    ...items.slice(0, SHOWN).map((i) => `${i.icon} ${esc(i.name)} ${i.what}: ${esc(short(i.text))} (${waited(i.at, now)})`),
    ...(items.length > SHOWN ? [`… และอีก ${items.length - SHOWN} เรื่อง`] : []),
  ];
}

export const waitingButton = (): TgButton => ({ text: "🙋 เปิดหน้าตอบน้อง", url: appUrl("/settings#team-questions") });

/** For an admin who switched the 08:00 summary off but still takes team requests. */
export const waitingOnly = (lines: string[]): TgMessage => ({ text: lines.join("\n"), buttons: [[waitingButton()]] });

/** Lines for the summary and who may see them. */
export async function loadWaiting(admin: SupabaseClient, now = new Date()): Promise<{ lines: string[]; readers: string[] }> {
  const [requests, questions, help] = await Promise.all([loadTeamRequests(admin, now), loadTeamQuestions(admin, undefined, now), loadHelpSignals(admin, undefined, now)]);
  const lines = waitingLines(waitingItems(requests, questions, help), now);
  return { lines, readers: lines.length ? await getFunRecipientIds(admin) : [] };
}
