// What the Telegram bot does with each update (owner, 29 Oct 2026). Private
// chats only: everything is a free send, so there is no reply-token race like
// LINE's, but the bot still only speaks when spoken to.

import { NOT_EDITOR_MSG, canEditJobs } from "@/lib/auth/job-editor";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, todayInBangkok } from "@/lib/date";
import { alertAdminsUnavailable, tellAdminsByTelegram } from "@/lib/line/alerts";
import { getAvatarChoice, saveAvatarSource, setAvatarChoice } from "@/lib/avatar-choice";
import { PHOTO_PROMPT } from "@/lib/line/webhook";
import { loadChangeInfo } from "@/lib/line/change-diff";
import {
  claimRun,
  clearPending,
  findPersonByTelegramChatId,
  loadTask,
  loadTasks,
  recordAck,
  recordUnavailable,
  setPendingReason,
  setPendingAction,
  takePendingAction,
  takePendingReason,
  withinRateLimit,
  type LinePerson,
  type TaskItem,
} from "@/lib/line/data";
import { matchCommand } from "@/lib/line/webhook";
import { HEAD_IDS } from "@/lib/notifications/head-brief";
import { LEAVE_CB, isCancelLeaveCommand, isLeaveCommand, isLeaveForCommand, isWhoLeaveCommand, parseLeaveCb } from "@/lib/leaves";
import { canRecordFor, cancelList, leaveStep, peoplePicker, startPicker, whoIsAway } from "@/lib/telegram/leave-flow";
import { KIND_LABEL, PREFS_CB, isPrefsCommand, kindsFor, loadPrefs, parseKind, prefsMessage, setPref } from "@/lib/notifications/prefs";
import { faqText, matchFaq } from "@/lib/line/faq";
import { UNAVAILABLE_PRESETS, appUrl } from "@/lib/line/messages";
import { announceDoneText, createAnnouncement, parseAnnounceCommand } from "@/lib/announcements";
import { avatarUrl, hasAvatar } from "@/lib/avatars";
import { answerCallback, downloadTelegramFile, editTelegram, editTelegramButtons, esc, sendTelegram, type TgMessage } from "@/lib/telegram/api";
import { consumeLinkToken, unlinkTelegram } from "@/lib/telegram/link";
import {
  PULSE_NOTE_MINUTES,
  PULSE_NOTE_THANKS,
  isPulseAnswer,
  logPulse,
  pulseAdminText,
  pulseNoteAdminText,
  pulseButtons,
  pulseReply,
} from "@/lib/telegram/pulse";
import { parseAdPick } from "@/lib/monitor/contest";
import { buddyGotText, buddyLive, buddyOffText, buddyOnText, parseBuddyCommand, setBuddy } from "@/lib/telegram/buddy";
import { Q_TAG, answerQuestion, forwardQuestion, holdNow, isChatter, jokeHintText, looksLikeJoke, looksLikeQuestion } from "@/lib/telegram/questions";
import { TRIAL_STEPS, markTrial, trialDone } from "@/lib/trial";
import { WISH_CB, WISH_CLOSED, WISH_WAIT_MIN, asksSomething, parseWishCommand, removeWish, submitWish, wishPrompt } from "@/lib/telegram/wishes";
import { wishSeason } from "@/lib/monitor/wish-wall";
import { FORTUNE_CB, fortuneButtons, isFortuneCommand, sendFortune, setFortuneShown } from "@/lib/telegram/fortune";
import { JOKE_PROMPT, decideJoke, parseJokeCommand, submitJoke } from "@/lib/tv-jokes";
import { REQ_STATUSES, REQ_STATUS_ICON, REQ_STATUS_TH, isAdminOf, setRequestStatus, tellAdminsRequest } from "@/lib/team-requests";
import {
  FAQ,
  HOW,
  IDEA_PROMPT,
  isAnnounceQuestion,
  LOOK_PROMPT,
  lookAskMore,
  vagueLook,
  chatterText,
  didNotGetText,
  questionHeldText,
  questionSentText,
  matchIntent,
  momAddr,
  momOn,
  myDayText,
  myWeekText,
  nextJobText,
  rolesIn,
  roleKey,
  smallTalk,
  tipText,
  titleFor,
  whatCanText,
  whoWithText,
} from "@/lib/telegram/chat";
import {
  KEYBOARD,
  STATUS_TOAST,
  cb,
  parseCb,
  tgPendingTeam,
  tgTeamDay,
  tgHelp,
  tgHeadGuide,
  tgLinked,
  tgTour,
  tgTourDone,
  tgTrial,
  tgTrialComplete,
  tgNotLinked,
  tgReasonPrompt,
  tgTask,
  tgAddEvent,
  tgJobs,
} from "@/lib/telegram/messages";

export type TgUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { id: number; first_name?: string; last_name?: string; username?: string };
    text?: string;
    photo?: Array<{ file_id: string; file_size?: number; width: number; height: number }>;
    document?: { file_id: string; mime_type?: string; file_size?: number };
    reply_to_message?: { message_id: number; text?: string; caption?: string };
  };
  callback_query?: {
    id: string;
    from: { id: number };
    data?: string;
    message?: { message_id: number; chat: { id: number; type: string }; reply_markup?: unknown };
  };
};

type Ctx = { admin: SupabaseClient };

/** Pending-reason rows share LINE's chat-state table under a "tg:" key. */
const stateKey = (chatId: number) => `tg:${chatId}`;

/** A hiccup (Telegram 5xx/429, network) gets one more try, so a reply does not just vanish. */
async function reply(chatId: number, msg: TgMessage): Promise<void> {
  const r = await sendTelegram(chatId, msg);
  if (r.ok || (r.status && r.status < 500 && r.status !== 429)) return;
  await new Promise((res) => setTimeout(res, 700));
  await sendTelegram(chatId, msg);
}

/** Something broke while answering: say so, so nobody waits for a reply that never comes. */
export const HICCUP: TgMessage = { text: "🙏 ระบบสะดุดชั่วคราว ลองพิมพ์อีกครั้งนะครับ" };

export async function handleTelegramUpdate(ctx: Ctx, u: TgUpdate): Promise<void> {
  // Telegram retries a delivery that was not answered quickly: do each once.
  if (!(await claimRun(ctx.admin, `tgu:${u.update_id}`))) return;
  if (u.callback_query) {
    try {
      return await handleCallback(ctx, u.callback_query);
    } catch (err) {
      console.error("telegram callback failed", err instanceof Error ? err.message : err);
      await answerCallback(u.callback_query.id, "ระบบสะดุด ลองกดอีกครั้งครับ").catch(() => 0);
      return;
    }
  }
  const m = u.message;
  if (!m || m.chat.type !== "private") return;
  const chatId = m.chat.id;
  if (!(await withinRateLimit(ctx.admin, stateKey(chatId)))) return;
  if (m.photo?.length || (m.document && (m.document.mime_type ?? "").startsWith("image/"))) {
    const fileId = m.photo?.length ? m.photo[m.photo.length - 1].file_id : m.document!.file_id;
    const out = await handlePhoto(ctx, chatId, fileId);
    for (const msg of out) await sendTelegram(chatId, msg);
    return;
  }
  if (typeof m.text !== "string") return;
  // An admin answering a team question: Reply on the "#Qxxxxx" message.
  const repliedTo = m.reply_to_message?.text ?? m.reply_to_message?.caption ?? "";
  if (Q_TAG.test(repliedTo) && !m.text.trim().startsWith("/")) {
    const me = await findPersonByTelegramChatId(ctx.admin, chatId);
    const done = me ? await answerQuestion(ctx.admin, me, repliedTo, m.text) : null;
    if (done) {
      for (const msg of done) await sendTelegram(chatId, msg);
      return;
    }
  }
  let out: TgMessage[];
  try {
    out = await handleText(ctx, chatId, m.text.trim(), m.from);
  } catch (err) {
    console.error("telegram text failed", err instanceof Error ? err.message : err);
    out = [HICCUP];
  }
  for (const msg of out) await reply(chatId, msg);
}

async function handleText(ctx: Ctx, chatId: number, raw: string, from?: { first_name?: string; last_name?: string; username?: string }): Promise<TgMessage[]> {
  const start = raw.match(/^\/start(?:\s+(\S+))?$/);
  if (start) {
    const token = start[1];
    if (!token) {
      const p = await findPersonByTelegramChatId(ctx.admin, chatId);
      return [p ? tgHelp() : tgNotLinked()];
    }
    const res = await consumeLinkToken(ctx.admin, token, chatId);
    if (res.ok) {
      // A link can travel through a group chat (12 Nov 2026): tell the admins which
      // Telegram account took it, so a wrong one is caught and unlinked at once.
      const tgName = [from?.first_name, from?.last_name].filter(Boolean).join(" ") || "ไม่มีชื่อ";
      await tellAdminsByTelegram(
        ctx.admin,
        `🔗 <b>${esc(res.displayName)}</b> ผูก Telegram แล้ว\nบัญชี Telegram: ${esc(tgName)}${from?.username ? ` (@${esc(from.username)})` : ""}\n<i>ไม่ใช่เจ้าตัว? /settings › ⋯ › ยกเลิกผูก Telegram แล้วออกลิงก์ใหม่</i>`,
      ).catch(() => 0);
      // หัวหน้า / ผู้ติดตามงาน also get their own short guide (12 Nov 2026).
      const linkedId = (await findPersonByTelegramChatId(ctx.admin, chatId))?.id;
      if (linkedId && (await isAdminOf(ctx.admin, linkedId))) return [tgLinked(res.displayName), tgHeadGuide(res.displayName, pulseButtons()), tgTour(0)];
      return [tgLinked(res.displayName), tgTour(0)];
    }
    const why = {
      invalid: "ลิงก์นี้ใช้ไม่ได้",
      expired: "ลิงก์หมดอายุแล้ว",
      used: "ลิงก์นี้ใช้ไปแล้ว",
      inactive: "บัญชีนี้ถูกระงับ · ติดต่อแอดมิน",
      taken: "ผูกไม่สำเร็จ ลองใหม่อีกครั้ง",
    }[res.reason];
    return [{ text: `⚠️ <b>${why}</b>\n\n🔁 ขอลิงก์ใหม่จากแอดมิน หรือใน LINE "ผู้ช่วยงาน ปชส." พิมพ์ <b>ผูก Telegram</b>` }];
  }
  if (raw === "/stop") {
    const name = await unlinkTelegram(ctx.admin, chatId);
    return [{ text: name ? `🔕 <b>เลิกรับแจ้งทาง Telegram แล้ว</b>\nแจ้งเตือนกลับไปทาง LINE · ผูกใหม่ได้ทุกเมื่อ` : "ℹ️ Telegram นี้ยังไม่ได้ผูกกับใคร" }];
  }

  const person = await findPersonByTelegramChatId(ctx.admin, chatId);
  if (!person) return [tgNotLinked()];

  // 🥢 เซียมซีปีใหม่: before the waiting states, so the word is never taken for a wish, a joke or a look.
  if (isFortuneCommand(raw)) {
    await sendFortune(ctx.admin, chatId, person.id);
    return [];
  }

  // "💬 อยากบอกอะไร" was tapped: this text goes to the admins (checked first —
  // takePendingReason clears any waiting state).
  if (!raw.startsWith("/") && (await takePendingAction(ctx.admin, stateKey(chatId), "pulse_note"))) {
    await logPulse(ctx.admin, person.id, "note", raw);
    await tellAdminsByTelegram(ctx.admin, pulseNoteAdminText(person.displayName, raw));
    return [PULSE_NOTE_THANKS];
  }

  // ตู้ส่งมุก: "มุก" was sent alone a moment ago → this text is the joke.
  if (!raw.startsWith("/") && (await takePendingAction(ctx.admin, stateKey(chatId), "tv_joke"))) {
    return [{ text: await submitJoke(ctx.admin, person, raw) }];
  }

  // ขอลุค / ไอเดียแก็ก: the text after the prompt goes to the admins.
  // A menu button pressed while a wish is awaited is still that button (the wait can be
  // hours when an admin asked for the detail), so it never becomes the wish.
  const menuTap = KEYBOARD.flat().includes(raw);
  for (const kind of ["look_request", "gag_idea"] as const) {
    if (!raw.startsWith("/") && !menuTap && (await takePendingAction(ctx.admin, stateKey(chatId), kind))) {
      // Too vague to draw? Ask the person again, not the admins (17 Nov 2026).
      if (kind === "look_request" && vagueLook(raw)) return [await askLookDetail(ctx, chatId, person)];
      return [await forwardWish(ctx, person, kind, raw)];
    }
  }

  // กำแพงคำอวยพร: the text after the prompt is the wish; a command, menu button or question is still itself.
  if (!raw.startsWith("/") && !menuTap && !matchCommand(raw) && !asksSomething(raw) && parseWishCommand(raw) === null && (await takePendingAction(ctx.admin, stateKey(chatId), "ny_wish"))) {
    const r = await submitWish(ctx.admin, person, raw);
    if (!r.ok && wishSeason(todayInBangkok())) await setPendingAction(ctx.admin, stateKey(chatId), "ny_wish", WISH_WAIT_MIN);
    return [r.message];
  }

  const pendingAssignment = await takePendingReason(ctx.admin, stateKey(chatId));
  if (pendingAssignment && !raw.startsWith("/")) return finishUnavailable(ctx, person, pendingAssignment, raw);

  const text = raw.replace(/^\/(help|menu)$/, "วิธีใช้").replace(/^\/my$/, "งานของฉัน").replace(/^\/today$/, "งานวันนี้");
  if (isAnnounceQuestion(text)) return [{ text: FAQ.faq_announce, keyboard: KEYBOARD }];
  const announce = parseAnnounceCommand(text);
  if (announce !== null) {
    const res = await createAnnouncement(ctx.admin, { text: announce, personId: person.id, authorName: person.displayName, source: "telegram" });
    return [{ text: esc(res.ok ? announceDoneText(res.message, res.endsAt) : res.error) }];
  }
  const joke = parseJokeCommand(text);
  if (joke !== null) {
    if (joke) return [{ text: await submitJoke(ctx.admin, person, joke) }];
    await setPendingAction(ctx.admin, stateKey(chatId), "tv_joke", 10);
    return [{ text: JOKE_PROMPT }];
  }
  const wish = parseWishCommand(text);
  if (wish !== null) {
    if (wish) return [(await submitWish(ctx.admin, person, wish)).message];
    return [await askWish(ctx, chatId)];
  }
  if (/^(🖼)?(รูปของฉัน|รูปฉัน|avatar|เปลี่ยนรูป)$/i.test(text.replace(/\s+/g, ""))) {
    const r = await markTrial(ctx.admin, person.id, "avatar").catch(() => null);
    const out = [await avatarMessage(ctx, person)];
    if (r?.first && r.done >= TRIAL_STEPS.length) out.push(tgTrialComplete());
    return out;
  }
  if (/^(ภารกิจ|ภารกิจทดสอบ|\/test)$/i.test(text.replace(/\s+/g, ""))) {
    const { data } = await ctx.admin.from("people").select("metadata").eq("id", person.id).maybeSingle();
    return [tgTrial(trialDone(data?.metadata), TRIAL_STEPS)];
  }
  if (/^(ทัวร์|ทัวร|tour|\/tour)$/i.test(text.replace(/\s+/g, ""))) return [tgTour(0)];
  if (/^(คู่มือ|คู่มือหัวหน้า|\/guide)$/i.test(text.replace(/\s+/g, "")) && (await isAdminOf(ctx.admin, person.id))) return [tgHeadGuide(person.displayName, pulseButtons())];

  // 🏖 วันลา (9 Dec 2026): ลา · บันทึกลา (พี่เอิร์ธ/แอดมิน) · ยกเลิกลา · ใครลา.
  if (isLeaveCommand(text)) return [startPicker("me", null)];
  if (isLeaveForCommand(text)) return [(await canRecordFor(ctx.admin, person.id)) ? await peoplePicker(ctx.admin) : { text: "🙏 บันทึกลาแทนได้เฉพาะพี่เอิร์ธ/แอดมิน · ลาของตัวเองพิมพ์ <b>ลา</b>", keyboard: KEYBOARD }];
  if (isCancelLeaveCommand(text)) return [await cancelList(ctx.admin, person, await canRecordFor(ctx.admin, person.id))];
  if (isWhoLeaveCommand(text)) return [await whoIsAway(ctx.admin)];

  // 🔔 ตั้งค่าแจ้งเตือน (9 Dec 2026): each person switches their own messages on/off.
  if (isPrefsCommand(text)) return [prefsMessage(await loadPrefs(ctx.admin), person.id, await isWatcher(ctx, person.id))];

  const cmd = matchCommand(text);
  const today = todayInBangkok();
  switch (cmd) {
    case "help":
      return [tgHelp()];
    case "today":
      return [tgTeamDay("งานวันนี้", today, await loadTasks(ctx.admin, { from: today, to: today }))];
    case "tomorrow": {
      const d = addDays(today, 1);
      return [tgTeamDay("งานพรุ่งนี้", d, await loadTasks(ctx.admin, { from: d, to: d }))];
    }
    case "pending": {
      const tasks = (await loadTasks(ctx.admin, { from: today, to: addDays(today, 7) })).filter((t) => !t.acknowledged);
      return [tgPendingTeam(tasks)];
    }
    case "mine": {
      const tasks = await loadTasks(ctx.admin, { from: today, to: addDays(today, 7), personId: person.id });
      if (tasks.length === 0) return [{ text: "🎉 ไม่มีงานใน 7 วันข้างหน้า", keyboard: KEYBOARD }];
      return [{ text: `📋 <b>งานของฉัน</b> · 7 วันข้างหน้า · ${tasks.length} งาน`, keyboard: KEYBOARD }, ...tasks.slice(0, 10).map((t) => tgTask(t, "list"))];
    }
  }
  if (/^(📋)?(รายการงาน|แก้งาน|แก้ไขงาน|จัดการงาน|ยกเลิกงาน|เลื่อนงาน|ลบงาน|\/jobs)$/.test(text.replace(/\s+/g, ""))) return [tgJobs()];
  if (/^(เพิ่มงาน|สร้างงาน|\/add)/.test(text.replace(/\s+/g, ""))) return [(await canEditJobs(ctx.admin, person.id)) ? tgAddEvent() : { text: `🙏 ${NOT_EDITOR_MSG}`, keyboard: KEYBOARD }];
  // น้องบอทชวนคุย (12 Nov 2026): "หยุดชวนคุย" / "ชวนคุย".
  const buddyCmd = parseBuddyCommand(text);
  if (buddyCmd) {
    await setBuddy(ctx.admin, person.id, buddyCmd === "on");
    return [{ text: buddyCmd === "on" ? buddyOnText : buddyOffText, keyboard: KEYBOARD }];
  }
  // เลือกแบบโฆษณามุก (12 Nov 2026): "แบบ 2" goes to the admins (and the ❓ panel), not "ไม่เข้าใจ".
  const adPick = parseAdPick(text);
  if (adPick) {
    await forwardQuestion(ctx.admin, person, `🗳 เลือกแบบโฆษณามุกเต็มจอ: แบบ ${adPick}`);
    return [{ text: `👍 รับทราบครับ แบบ ${adPick} · ส่งให้แอดมินแล้ว เดี๋ยวขึ้นจอทีวีให้ครับ`, keyboard: KEYBOARD }];
  }
  const said = await chatReply(ctx, person, chatId, text);
  if (said) return said;
  const faq = matchFaq(text);
  if (faq === "start" || faq === "telegram") return [tgHelp()];
  if (faq) return [{ text: esc(faqText(faq, false).replace("ที่เมนูด้านล่าง", "ในแชท LINE หรือที่เว็บ")) }];
  const v = await voiceOf(ctx, person);
  // Not something the bot knows: a real question goes to the admins (6 Nov 2026).
  if (looksLikeJoke(text)) return [{ text: jokeHintText(text), keyboard: KEYBOARD }];
  // A reply to today's buddy line: kept for the 🆘 panel (answered on the next round), not sent to the admins.
  if (await buddyLive(ctx.admin, person.id)) {
    await ctx.admin
      .from("audit_logs")
      .insert({ entity_type: "person", entity_id: person.id, action: "bot_unknown", changed_by: null, summary: "ตอบน้องบอทชวนคุย (Telegram)", new_values: { text: text.slice(0, 500), buddy: true } })
      .then(() => undefined, () => undefined);
    return [{ text: buddyGotText, keyboard: KEYBOARD }];
  }
  if (looksLikeQuestion(text)) {
    const held = holdNow();
    if ((await forwardQuestion(ctx.admin, person, text, held)) > 0) return [{ text: held ? questionHeldText(v.title, v.mom) : questionSentText(v.title, v.mom), keyboard: KEYBOARD }];
  }
  if (isChatter(text)) return [{ text: chatterText(v.title, v.mom), keyboard: KEYBOARD }];
  // Kept so an admin (or Claude's sweep) can see who may need help (12 Nov 2026).
  await ctx.admin
    .from("audit_logs")
    .insert({ entity_type: "person", entity_id: person.id, action: "bot_unknown", changed_by: null, summary: "บอทไม่เข้าใจข้อความ (Telegram)", new_values: { text: text.slice(0, 500) } })
    .then(() => undefined, () => undefined);
  return [{ text: didNotGetText(v.title, v.mom), keyboard: KEYBOARD }];
}

/** Ask for the New Year wish and wait for the next text. */
async function askWish(ctx: Ctx, chatId: number): Promise<TgMessage> {
  const season = wishSeason(todayInBangkok());
  if (!season) return WISH_CLOSED;
  await setPendingAction(ctx.admin, stateKey(chatId), "ny_wish", WISH_WAIT_MIN);
  return wishPrompt(season);
}

/** คุยแบบพูดธรรมดา (5 Nov 2026) — keyword answers from lib/telegram/chat.ts. */
async function chatReply(ctx: Ctx, person: LinePerson, chatId: number, text: string): Promise<TgMessage[] | null> {
  const intent = matchIntent(text);
  if (!intent) return null;
  if (intent === "mom_on" || intent === "mom_off") return [await setMom(ctx, person, intent === "mom_on")];
  const { title, mom } = await voiceOf(ctx, person);
  const today = todayInBangkok();
  const mine = (from: string, to: string) => loadTasks(ctx.admin, { from, to, personId: person.id });
  const nextOf = (tasks: TaskItem[]) => tasks.find((t) => t.event.eventDate > today || (t.event.eventDate === today && (t.event.endTime ?? t.event.startTime) >= bangkokHhmmNow())) ?? null;
  switch (intent) {
    case "my_today":
      return [{ text: myDayText(title, "วันนี้", await mine(today, today), mom) }];
    case "my_tomorrow": {
      const d = addDays(today, 1);
      return [{ text: myDayText(title, "พรุ่งนี้", await mine(d, d), mom) }];
    }
    case "my_week":
      return [{ text: myWeekText(title, today, await mine(today, addDays(today, 6)), mom) }];
    case "my_next":
      return [{ text: nextJobText(title, nextOf(await mine(today, addDays(today, 30))), mom) }];
    case "who_with": {
      const next = nextOf(await mine(today, addDays(today, 30)));
      const team = next ? await loadTasks(ctx.admin, { from: next.event.eventDate, to: next.event.eventDate }) : [];
      return [{ text: whoWithText(title, next, team, mom) }];
    }
    case "tip": {
      let keys = rolesIn(text);
      if (!keys.length) {
        const next = nextOf(await mine(today, addDays(today, 14)));
        const k = next ? roleKey(next.roleName) : null;
        if (k) keys = [k];
      }
      return [{ text: tipText(keys) }];
    }
    case "how_avatar":
      return [{ text: HOW.how_avatar }, await avatarMessage(ctx, person)];
    case "how_attach":
    case "how_unavailable":
    case "how_joke":
    case "how_add":
      return [{ text: HOW[intent], keyboard: KEYBOARD }];
    case "what_can":
      return [{ text: whatCanText(title, mom), keyboard: KEYBOARD }];
    case "faq_edit":
    case "faq_ack":
    case "faq_notify":
    case "faq_nav":
    case "faq_tv":
    case "faq_line":
    case "faq_mute":
      return [{ text: FAQ[intent], keyboard: KEYBOARD }];
    case "team_day": {
      const d = /พรุ่งนี้/.test(text) ? addDays(today, 1) : today;
      return [tgTeamDay(d === today ? "งานวันนี้" : "งานพรุ่งนี้", d, await loadTasks(ctx.admin, { from: d, to: d }))];
    }
    case "look":
    case "idea": {
      const kind = intent === "look" ? "look_request" : "gag_idea";
      const rest = text
        .replace(/^\s*(ขอลุค|ขอฉายา|อยากได้ลุค|เปลี่ยนลุค|ไอเดียแก็ก|ไอเดีย|เสนอแก็ก|อยากให้มีแก็ก|ขอแก็ก)\s*[:：]?\s*/, "")
        .replace(/^\s*(อยาก)?\s*(ขอ|เปลี่ยน|ได้|มี)?\s*(ลุค|ฉายา)(ใหม่)?\s*(ค่ะ|คะ|ครับ|คับ|จ้า|หน่อย|นะ)*\s*[:：]?\s*/, "")
        .trim();
      if (intent === "look" && rest && vagueLook(rest)) return [await askLookDetail(ctx, chatId, person)];
      if (rest.length >= 4) return [await forwardWish(ctx, person, kind, rest)];
      await setPendingAction(ctx.admin, stateKey(chatId), kind, 15);
      return [{ text: intent === "look" ? LOOK_PROMPT : IDEA_PROMPT }];
    }
    default:
      return [{ text: smallTalk(intent, title, Date.now(), mom) }];
  }
}

/** โหมดแม่ or plain, and what to call the person in it. */
/** หัวหน้าฝ่าย / แอดมินผู้ติดตามงาน: they see the team-wide switches too. */
async function isWatcher(ctx: Ctx, personId: string): Promise<boolean> {
  return HEAD_IDS.includes(personId) || (await isAdminOf(ctx.admin, personId));
}

async function voiceOf(ctx: Ctx, person: LinePerson): Promise<{ mom: boolean; title: string }> {
  const { data } = await ctx.admin.from("people").select("metadata").eq("id", person.id).maybeSingle();
  const mom = momOn(person.id, (data?.metadata as Record<string, unknown> | null) ?? null);
  return { mom, title: mom ? momAddr(person.id, person.displayName) : titleFor(person.id, person.displayName) };
}

async function setMom(ctx: Ctx, person: LinePerson, on: boolean): Promise<TgMessage> {
  if (!momOn(person.id, null)) return { text: "🙂 บอทคุยกับบัญชีนี้แบบปกติครับ", keyboard: KEYBOARD };
  const { data } = await ctx.admin.from("people").select("metadata").eq("id", person.id).maybeSingle();
  const metadata = { ...((data?.metadata as Record<string, unknown>) ?? {}), mom: on ? "on" : "off" };
  await ctx.admin.from("people").update({ metadata }).eq("id", person.id);
  if (on && !momOn(person.id, metadata)) return { text: "🙂 บอทคุยกับบัญชีนี้แบบปกติครับ", keyboard: KEYBOARD };
  return {
    text: on
      ? `💅 เปิดโหมดแม่แล้วค่ะ${esc(momAddr(person.id, person.displayName))} มีอะไรทักแม่ได้ตลอดนะคะ ✨`
      : '🙂 ปิดโหมดแม่แล้วครับ บอทจะพูดแบบปกติ · เปิดใหม่พิมพ์ "เปิดโหมดแม่"',
    keyboard: KEYBOARD,
  };
}

function bangkokHhmmNow(): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
}

/** The bot asks what look they want and waits 15 min for the answer. */
async function askLookDetail(ctx: Ctx, chatId: number, person: LinePerson): Promise<TgMessage> {
  await setPendingAction(ctx.admin, stateKey(chatId), "look_request", 15);
  const { title, mom } = await voiceOf(ctx, person);
  return { text: lookAskMore(title, mom), keyboard: KEYBOARD };
}

/** ขอลุค / ไอเดียแก็ก → logged + every admin gets it on Telegram. */
async function forwardWish(ctx: Ctx, person: LinePerson, kind: "look_request" | "gag_idea", raw: string): Promise<TgMessage> {
  const textIn = raw.trim().slice(0, 500);
  if (textIn.length < 4) return { text: "สั้นไปนิด เล่าเพิ่มอีกหน่อยได้ไหม 🙂" };
  const { title, mom } = await voiceOf(ctx, person);
  const { data: row } = await ctx.admin
    .from("audit_logs")
    .insert({
      entity_type: "person",
      entity_id: person.id,
      action: kind,
      changed_by: null,
      summary: kind === "look_request" ? "ขอลุคพิเศษตัวการ์ตูน (Telegram)" : "เสนอไอเดียแก็กการ์ตูน (Telegram)",
      new_values: { text: textIn, via: "telegram" },
    })
    .select("id")
    .single();
  // คำขอจากทีม: admins move it along with the buttons; the TV board follows.
  await tellAdminsRequest(
    ctx.admin,
    `${kind === "look_request" ? "✨ <b>ขอลุคพิเศษ</b>" : "🎬 <b>ไอเดียแก็ก</b>"} จาก ${esc(titleFor(person.id, person.displayName))}\n\n${esc(textIn)}\n\n<i>📺 ขึ้นกระดาน "คำขอจากทีม" บนทีวีแล้ว · กดปุ่มเปลี่ยนสถานะ (รอเลือก/เสร็จ แจ้งน้องส่วนตัวให้)</i>`,
    (row as { id: string } | null)?.id ?? null,
  );
  return {
    text:
      kind === "look_request"
        ? mom
          ? `💌 ส่งคำขอลุคถึงแอดมินแล้วค่ะ${esc(title)} เดี๋ยวได้ตัวอย่างให้เลือกก่อนขึ้นจอนะคะ 💅\n📺 ติดตามสถานะได้บนทีวี "คำขอจากทีม"`
          : `💌 ส่งคำขอลุคถึงแอดมินแล้ว ${esc(title)} · จะได้ตัวอย่างให้เลือกก่อนขึ้นจอนะ\n📺 ติดตามสถานะได้บนทีวี "คำขอจากทีม"`
        : mom
          ? `🎬 ปังมากลูก! ได้ไอเดียแล้วค่ะ ถ้าได้ทำเป็นฉาก จะขึ้นชื่อ${esc(title)}บนจอด้วย ✨`
          : `🎬 ได้ไอเดียแล้ว ขอบคุณ ${esc(title)}! ถ้าได้ทำเป็นฉาก จะขึ้นชื่อคนคิดบนจอด้วย`,
    keyboard: KEYBOARD,
  };
}


async function avatarMessage(ctx: Ctx, person: LinePerson): Promise<TgMessage> {
  const photoBtn = { text: "📷 ส่งรูปให้ทำใหม่", callback_data: cb.avatarPhoto };
  if (!hasAvatar(person.id)) {
    return { text: "🖼 <b>ยังไม่มีรูปการ์ตูนของคุณ</b>\nตอนนี้จอโชว์แค่ชื่อ · อยากได้ กด 📷 แล้วส่งรูปมา", buttons: [[photoBtn]] };
  }
  const off = (await getAvatarChoice(ctx.admin, person.id)) === "off";
  return {
    photo: appUrl(avatarUrl(person.id)),
    text: off
      ? "🖼 <b>รูปการ์ตูนของคุณ</b>\nตอนนี้ตั้งไว้ 🚫 ไม่ใช้รูป (จอโชว์แค่ชื่อ)"
      : "🖼 <b>รูปการ์ตูนของคุณ</b> บนจอทีวี\nชอบไหมครับ? 👇",
    buttons: [
      [{ text: "👍 ใช้รูปนี้", callback_data: cb.avatarOk }, { text: "🚫 ไม่ใช้รูป", callback_data: cb.avatarOff }],
      [photoBtn],
    ],
  };
}

async function handlePhoto(ctx: Ctx, chatId: number, fileId: string): Promise<TgMessage[]> {
  const person = await findPersonByTelegramChatId(ctx.admin, chatId);
  if (!person) return [tgNotLinked()];
  if (!(await takePendingAction(ctx.admin, stateKey(chatId), "avatar_photo"))) {
    return [{ text: '📷 จะส่งรูปให้ทำการ์ตูนใหม่?\nพิมพ์ "รูปของฉัน" → กด "📷 ส่งรูปให้ทำใหม่" ก่อนนะครับ' }];
  }
  const file = await downloadTelegramFile(fileId);
  if (!file || !(await saveAvatarSource(ctx.admin, person.id, file.bytes, file.contentType, "telegram"))) {
    return [{ text: '⚠️ รับรูปไม่สำเร็จ (ไฟล์เกิน 10 MB?)\nพิมพ์ "รูปของฉัน" แล้วลองใหม่ครับ' }];
  }
  await tellAdminsByTelegram(ctx.admin, `📷 ${esc(person.displayName)} ส่งรูปจริงมาให้ทำการ์ตูนใหม่ (ทาง Telegram) · ดูได้ใน Supabase Storage › avatar-sources`);
  return [{ text: "🙏 <b>ได้รับรูปแล้ว</b>\n🎨 วาดเสร็จจะส่ง 2–3 แบบให้เลือกที่นี่\n🔒 รูปจริงลบทิ้งเมื่อวาดเสร็จ" }];
}

async function finishUnavailable(ctx: Ctx, person: LinePerson, assignmentId: string, reason: string): Promise<TgMessage[]> {
  const { outcome, task } = await recordUnavailable(ctx.admin, { assignmentId, personId: person.id, reason });
  if (outcome === "ok" && task) {
    await alertAdminsUnavailable(ctx.admin, task);
    return [tgTask(task, "list", [], null, new Date())];
  }
  return [{ text: outcomeText(outcome) }];
}

function outcomeText(outcome: string): string {
  return (
    {
      not_found: "ไม่พบงานนี้แล้ว อาจถูกนำชื่อออกหรือลบไปแล้ว",
      not_yours: "งานนี้ไม่ได้มอบหมายให้คุณครับ",
      closed: "งานนี้ถูกยกเลิก เลื่อน หรือปิดไปแล้ว ไม่ต้องดำเนินการ",
      already: "งานนี้แจ้งไม่สะดวกไว้แล้ว",
      acknowledged: "งานนี้คุณกดรับทราบไว้แล้ว ถ้าไปไม่ได้จริง ๆ กรุณาแจ้งแอดมินโดยตรงครับ",
    } as Record<string, string>
  )[outcome] ?? "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง";
}

async function handleCallback(ctx: Ctx, q: NonNullable<TgUpdate["callback_query"]>): Promise<void> {
  const chatId = q.message?.chat.id ?? q.from.id;
  const messageId = q.message?.message_id;
  const person = await findPersonByTelegramChatId(ctx.admin, q.from.id);
  if (!person) {
    await answerCallback(q.id, "ยังไม่ได้ผูก Telegram นี้กับ PR-OS");
    return;
  }
  const p = parseCb(q.data ?? "");
  const edit = async (m: TgMessage) => {
    if (messageId) await editTelegram(chatId, messageId, m);
    else await sendTelegram(chatId, m);
  };

  if (p.a === "t") {
    const tick = async (key: "tour" | "demo") => {
      const r = await markTrial(ctx.admin, person.id, key).catch(() => null);
      if (r?.first && r.done >= TRIAL_STEPS.length) await sendTelegram(chatId, tgTrialComplete());
    };
    if (p.id === "demo") {
      await answerCallback(q.id, "👍 แบบนี้แหละ · ของจริงจะบันทึกในระบบทันที");
      return void (await tick("demo"));
    }
    await answerCallback(q.id);
    await edit(p.id === "done" ? tgTourDone() : tgTour(Number(p.id)));
    if (p.id === "done") await tick("tour");
    return;
  }

  if (p.a === "a" && p.id) {
    const { outcome, task } = await recordAck(ctx.admin, { assignmentId: p.id, version: Number(p.v), personId: person.id, channel: "telegram" });
    if (outcome === "ok" || outcome === "already") {
      await answerCallback(q.id, STATUS_TOAST[outcome === "ok" ? "acked" : "already_acked"]);
      await edit(tgTask({ ...task!, acknowledged: true }, "list", [], null, outcome === "ok" ? new Date() : undefined));
      return;
    }
    if (outcome === "stale" && task) {
      await answerCallback(q.id, "งานนี้ถูกแก้หลังส่งข้อความนี้ ใช้ข้อความใหม่ด้านล่าง");
      const { changes, reason } = await loadChangeInfo(ctx.admin, task.event.id, task);
      await sendTelegram(chatId, tgTask(task, "change", changes, reason));
      return;
    }
    await answerCallback(q.id, outcomeText(outcome));
    if (outcome === "closed" && messageId) await editTelegram(chatId, messageId, { text: `ℹ️ ${esc(outcomeText(outcome))}` });
    return;
  }

  if (p.a === "u" && p.id) {
    const task = await loadTask(ctx.admin, p.id);
    if (!task || task.personId !== person.id) return void (await answerCallback(q.id, "ไม่พบงานนี้ หรืองานนี้ไม่ได้มอบหมายให้คุณแล้ว"));
    if (task.event.status !== "published") return void (await answerCallback(q.id, outcomeText("closed")));
    if (task.unavailable) return void (await answerCallback(q.id, STATUS_TOAST.already_unavailable));
    if (task.acknowledged) return void (await answerCallback(q.id, outcomeText("acknowledged")));
    await answerCallback(q.id);
    await edit(tgReasonPrompt(task));
    return;
  }

  if (p.a === "r" && p.id) {
    await clearPending(ctx.admin, stateKey(chatId));
    const reason = UNAVAILABLE_PRESETS[Number(p.v)] ?? "ไม่ระบุเหตุผล";
    const { outcome, task } = await recordUnavailable(ctx.admin, { assignmentId: p.id, personId: person.id, reason });
    if (outcome === "ok" && task) {
      await answerCallback(q.id, STATUS_TOAST.unavailable);
      await edit(tgTask(task, "list", [], null, new Date()));
      await alertAdminsUnavailable(ctx.admin, task);
      return;
    }
    await answerCallback(q.id, outcomeText(outcome));
    return;
  }

  if (p.a === "rt" && p.id) {
    await setPendingReason(ctx.admin, stateKey(chatId), p.id);
    await answerCallback(q.id);
    await sendTelegram(chatId, { text: "✏️ พิมพ์เหตุผลสั้น ๆ ส่งมาได้เลย (ภายใน 10 นาที)" });
    return;
  }

  if (p.a === "rc" && p.id) {
    await clearPending(ctx.admin, stateKey(chatId));
    const task: TaskItem | null = await loadTask(ctx.admin, p.id);
    await answerCallback(q.id, "ยกเลิกแล้ว งานยังอยู่ในชื่อของคุณตามเดิม");
    if (task) await edit(tgTask(task, "list"));
    return;
  }

  if (p.a === "pl" && isPulseAnswer(p.id)) {
    // One answer per message per person.
    if (messageId && !(await claimRun(ctx.admin, `pulse:${person.id}:${chatId}:${messageId}`))) {
      await answerCallback(q.id, "ได้รับคำตอบแล้วครับ ขอบคุณครับ 🙏");
      return;
    }
    await answerCallback(q.id);
    await logPulse(ctx.admin, person.id, p.id);
    if (p.id === "talk") await setPendingAction(ctx.admin, stateKey(chatId), "pulse_note", PULSE_NOTE_MINUTES);
    const toAdmins = pulseAdminText(person.displayName, p.id);
    if (toAdmins) await tellAdminsByTelegram(ctx.admin, toAdmins);
    await sendTelegram(chatId, pulseReply(p.id));
    return;
  }

  if (p.a === "bd" && (p.id === "on" || p.id === "off")) {
    await setBuddy(ctx.admin, person.id, p.id === "on");
    await answerCallback(q.id, p.id === "on" ? "🤝 จัดไปครับ" : "🙏 ได้ครับ");
    await sendTelegram(chatId, { text: p.id === "on" ? buddyOnText : buddyOffText });
    return;
  }

  if (p.a === "jk" && p.id) {
    const r = await decideJoke(ctx.admin, p.id, p.v === "1", person);
    await answerCallback(q.id, r.toast);
    if (r.done && messageId) await editTelegram(chatId, messageId, { text: r.done });
    return;
  }

  if (p.a === WISH_CB && p.id) {
    if (p.id === "new") {
      await answerCallback(q.id);
      await sendTelegram(chatId, await askWish(ctx, chatId));
      return;
    }
    const r = await removeWish(ctx.admin, p.id, person);
    await answerCallback(q.id, r.toast);
    if (r.done && messageId) await editTelegram(chatId, messageId, { text: r.done });
    return;
  }

  if (p.a === FORTUNE_CB) {
    if (p.id === "show" || p.id === "hide") {
      const r = await setFortuneShown(ctx.admin, person.id, p.id === "show");
      await answerCallback(q.id, r.toast);
      if (r.button && messageId) await editTelegramButtons(chatId, messageId, fortuneButtons(r.button, q.message?.reply_markup));
      return;
    }
    await answerCallback(q.id, "🥢 เขย่า… เขย่า… ได้แล้วครับ");
    await sendFortune(ctx.admin, chatId, person.id, undefined, p.id === "again" ? messageId : null);
    return;
  }

  if (p.a === "rq" && p.id) {
    const status = REQ_STATUSES[Number(p.v)];
    if (!status || !(await isAdminOf(ctx.admin, person.id))) return void (await answerCallback(q.id, "เฉพาะแอดมินครับ"));
    const r = await setRequestStatus(ctx.admin, { requestId: p.id, status, by: person.id, base: appUrl("/") });
    await answerCallback(q.id, r.ok ? `${REQ_STATUS_ICON[status]} ${REQ_STATUS_TH[status]}${r.notified ? " · แจ้งน้องแล้ว" : ""}` : (r.error ?? "ทำไม่สำเร็จ"));
    if (r.ok) await tellAdminsByTelegram(ctx.admin, `${REQ_STATUS_ICON[status]} ${esc(titleFor(person.id, person.displayName))} ตั้งคำขอเป็น "${REQ_STATUS_TH[status]}"${r.notified ? " · แจ้งเจ้าของคำขอแล้ว" : ""}`);
    return;
  }

  if (p.a === LEAVE_CB) {
    const lcb = parseLeaveCb(q.data ?? "");
    if (!lcb) return void (await answerCallback(q.id));
    // One ✅ per confirm screen: a double tap must not save (and announce) the leave twice.
    if (lcb.step === "ok" && messageId && !(await claimRun(ctx.admin, `leave_ok:${chatId}:${messageId}`))) {
      return void (await answerCallback(q.id, "บันทึกไว้แล้วครับ"));
    }
    try {
      const r = await leaveStep(ctx.admin, person, lcb);
      await answerCallback(q.id, r.toast);
      if (r.edit) await edit(r.edit);
    } catch {
      await answerCallback(q.id, "บันทึกไม่สำเร็จ ลองใหม่อีกครั้งครับ");
    }
    return;
  }

  if (p.a === PREFS_CB) {
    const kind = parseKind(p.id);
    const watcher = await isWatcher(ctx, person.id);
    if (!kind || !kindsFor(watcher).includes(kind)) return void (await answerCallback(q.id));
    const on = p.v === "1";
    try {
      const prefs = await setPref(ctx.admin, person.id, kind, on);
      await answerCallback(q.id, on ? "✅ เปิดแล้ว" : "🔕 ปิดแล้ว");
      await edit(prefsMessage(prefs, person.id, watcher, `${on ? "เปิด" : "ปิด"} ${KIND_LABEL[kind]} แล้ว`));
    } catch {
      await answerCallback(q.id, "บันทึกไม่สำเร็จ ลองใหม่อีกครั้งครับ");
    }
    return;
  }

  if (p.a === "av") {
    if (p.id === "photo") {
      await setPendingAction(ctx.admin, stateKey(chatId), "avatar_photo");
      await answerCallback(q.id);
      await sendTelegram(chatId, { text: esc(PHOTO_PROMPT) });
      return;
    }
    const choice = p.id === "off" ? "off" : "on";
    await setAvatarChoice(ctx.admin, person.id, choice, "telegram");
    await answerCallback(q.id, choice === "on" ? "👍 ใช้รูปนี้ ขอบคุณครับ" : "🚫 ไม่ใช้รูป · จอโชว์แค่ชื่อ");
    if (choice === "off") await sendTelegram(chatId, { text: '🚫 <b>ไม่ใช้รูปแล้ว</b> · จอโชว์แค่ชื่อ\nเปลี่ยนใจ: พิมพ์ "รูปของฉัน" → 👍' });
    return;
  }
  await answerCallback(q.id);
}
