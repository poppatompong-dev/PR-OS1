// เซียมซีปีใหม่ (owner, 28 Dec 2026).
//   npx -y tsx@4.19.2 --test tests/fortune.unit.test.ts

import "./helpers/test-env";
import { existsSync } from "node:fs";
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { captureFetch, fakeDb } from "./helpers/fake-db";
import { FORTUNE_TEXTS } from "@/lib/monitor/fortune-texts";
import { FORTUNES, fortuneAirs, fortunePageAt, fortuneRound, fortuneRoundOpen, fortuneSeason, fortuneTicker, fortuneTvText } from "@/lib/monitor/fortune";
import { runFestiveNotes } from "@/lib/notifications/festive";
import { drawFortune, fortuneMessage, fortuneReminder, isFortuneCommand, loadShownSlips, nthOf, sendFortune, setFortuneShown, tipsFor, withWords } from "@/lib/telegram/fortune";
import { TIP_TOPICS } from "@/lib/telegram/fortune-tips";
import { handleTelegramUpdate } from "@/lib/telegram/webhook";

const EARTH = "00000000-0000-0000-0000-000000000502"; // "fun" is off by default
const person = (id: string, chat: number) => ({ id, display_name: `นาย${id} ทดสอบ`, telegram_chat_id: chat, line_user_id: null, is_active: true });
const seed = () => ({ people: [person("a", 1), person("b", 2), person(EARTH, 4)] });
const S = fortuneSeason("2026-12-29")!;

test("season: 29 Dec – 8 Jan, from the last working day when that is earlier", () => {
  assert.equal(fortuneSeason("2026-12-28"), null);
  assert.deepEqual(S, { be: 2570, from: "2026-12-29", to: "2027-01-08", firstDayBack: "2027-01-04" });
  assert.deepEqual(fortuneSeason("2027-01-08"), S);
  assert.equal(fortuneSeason("2027-01-09"), null);
  assert.equal(fortuneSeason("2029-12-28")!.from, "2029-12-28"); // 30 Dec 2029 is a Sunday
  assert.equal(fortuneTicker("2026-12-28"), null);
  assert.match(fortuneTicker("2026-12-29")!, /เซียมซี/);
});

test("slips: numbered, no repeats, a picture for each, short enough for a caption", () => {
  assert.equal(FORTUNES.length, 24);
  for (const k of ["title", "text", "tip", "icon"] as const) assert.equal(new Set(FORTUNES.map((f) => f[k])).size, 24, k);
  FORTUNES.forEach((f, i) => {
    assert.equal(f.no, i + 1);
    assert.ok(existsSync(`public/fortune-v2/${f.no}.jpg`), `picture ${f.no}`);
    assert.ok(fortuneMessage(S, f, true).text.length < 1024);
  });
});

test("words: many for each slip, none used twice, short enough for the TV card; every tip has a source", () => {
  const all = Object.values(FORTUNE_TEXTS).flat();
  assert.equal(new Set(all).size, all.length);
  for (const f of FORTUNES) {
    assert.ok(FORTUNE_TEXTS[f.no].length >= 15, `slip ${f.no}`);
    assert.ok(tipsFor(f).length >= 13, `tips ${f.no}: ${tipsFor(f).length}`);
  }
  for (const t of all) assert.ok(t.replace(/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/g, "").length <= 56, t);
  const tips = Object.values(TIP_TOPICS).flatMap((t) => t.tips);
  assert.equal(new Set(tips).size, tips.length);
  for (const [k, t] of Object.entries(TIP_TOPICS)) assert.ok(t.from.length && t.from.every((u) => u.startsWith("https://")), k);
});

test("asking again: same slip, other words, none twice until the list runs out, nor twice in a row", async () => {
  for (const list of [["a", "b", "c"], FORTUNE_TEXTS[1]]) for (let p = 0; p < 40; p++) {
    const seen = Array.from({ length: list.length * 6 }, (_, n) => nthOf(list, `p${p}`, n));
    assert.equal(seen[0], list[0]);
    for (let r = 0; r < 6; r++) assert.equal(new Set(seen.slice(r * list.length, (r + 1) * list.length)).size, list.length);
    seen.forEach((x, i) => assert.ok(i === 0 || x !== seen[i - 1]));
  }
  const db = fakeDb({ notification_runs: [{ run_key: "fortune:2570:old", detail: { no: 7 } }] }); // drew before the words changed
  const got = [];
  for (let i = 0; i < 14; i++) got.push((await drawFortune(db, "old", S)).slip);
  assert.ok(got.every((g) => g.no === 7 && g.text !== FORTUNES[6].text));
  assert.equal(new Set(got.map((g) => g.text)).size, 14);
  assert.deepEqual(db.tables.notification_runs[0].detail, { no: 7, n: 14 });
  assert.notDeepEqual(withWords(FORTUNES[6], "x", 3), withWords(FORTUNES[6], "y", 3)); // everyone has an order of their own
  // The count cannot be saved: still an answer.
  const from = db.from;
  db.from = (t: string) => { const q = from(t); q.update = () => ({ eq: async () => ({ error: { message: "no" } }) }); return q; };
  assert.equal((await drawFortune(db, "old", S)).slip.no, 7);
});

test("🥢 under the slip changes its words in place; 📺 keeps the 🥢; a message that cannot be edited gets a new one", async () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-29T15:00:00+07:00") });
  const db = fakeDb(seed());
  const real = globalThis.fetch;
  let calls: Array<{ url: string; body: any }> = [], refuse = "";
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url).split("/").pop()!, body: JSON.parse(init.body) });
    const bad = refuse && String(url).endsWith("/editMessageCaption");
    return new Response(JSON.stringify(bad ? { ok: false, description: refuse } : { ok: true, result: { message_id: 7 } }), { status: bad ? 400 : 200 });
  }) as any;
  let n = 0;
  const press = async (chat: number, data: string, reply_markup?: unknown) => {
    calls = [];
    await handleTelegramUpdate({ admin: db }, { update_id: ++n, callback_query: { id: "q", from: { id: chat }, data, message: { message_id: 7, chat: { id: chat, type: "private" }, reply_markup } } });
    mock.timers.tick(1000);
    return calls;
  };
  try {
    const first = (await press(1, "ft|draw"))[1].body;
    const again = await press(1, "ft|again", first.reply_markup);
    assert.deepEqual(again.map((c) => c.url), ["answerCallbackQuery", "editMessageCaption"]);
    assert.equal(again[1].body.message_id, 7);
    assert.notEqual(again[1].body.caption, first.caption);
    const kb = (c: { body: any }) => JSON.stringify(c.body.reply_markup);
    assert.match(kb((await press(1, "ft|show", first.reply_markup))[1]), /ft\|again.*ft\|hide/);
    assert.doesNotMatch(kb((await press(1, "ft|show", { inline_keyboard: [[{ callback_data: "ft|show" }]] }))[1]), /ft\|again/); // the farewell
    assert.match(kb((await press(1, "ft|again", first.reply_markup))[1]), /ft\|hide/);
    refuse = "message is not modified";
    assert.equal((await press(1, "ft|again")).length, 2);
    refuse = "there is no caption in the message to edit";
    assert.deepEqual((await press(1, "ft|again")).map((c) => c.url), ["answerCallbackQuery", "editMessageCaption", "sendPhoto"]);
  } finally {
    globalThis.fetch = real;
    mock.timers.reset();
  }
});

test("the word by itself is the command; a sentence is not", () => {
  for (const t of ["เซียมซี", "เสี่ยงเซียมซี", "เซียมซีปีใหม่ครับ", "ขอเซียมซีหน่อยค่ะ", "ดูดวง", "เสี่ยงทาย", "/fortune", "🥢 เสี่ยงเซียมซีปีใหม่"]) assert.equal(isFortuneCommand(t), true, t);
  for (const t of ["งานวันนี้", "เซียมซีคืออะไร", "อวยพร ขอให้ดวงดี", "ดวงดีนะ", "มุก เซียมซี"]) assert.equal(isFortuneCommand(t), false, t);
});

test("one slip each, kept; no two alike while any are left; a double tap draws once", async () => {
  const db = fakeDb();
  const got = [];
  for (let i = 0; i < 24; i++) got.push((await drawFortune(db, `p${i}`, S)).slip.no);
  assert.equal(new Set(got).size, 24);
  assert.deepEqual(await drawFortune(db, "p3", S), { slip: withWords(FORTUNES[got[3] - 1], "p3", 1), again: true });
  assert.equal((await drawFortune(db, "p99", S)).again, false); // more people than slips
  const two = fakeDb();
  const [x, y] = await Promise.all([drawFortune(two, "a", S), drawFortune(two, "a", S)]);
  assert.equal(x.slip.no, y.slip.no);
  assert.equal(two.tables.notification_runs.length, 1);
  // A new year is a new draw.
  assert.equal((await drawFortune(db, "p3", fortuneSeason("2027-12-29")!)).again, false);
});

test("a picture Telegram refuses: the words go alone", async () => {
  const real = globalThis.fetch;
  const calls: Array<{ url: string; body: any }> = [];
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    const ok = !String(url).endsWith("/sendPhoto");
    return new Response(JSON.stringify(ok ? { ok, result: { message_id: 1 } } : { ok, description: "wrong file" }), { status: ok ? 200 : 400 });
  }) as any;
  try {
    await sendFortune(fakeDb(), 1, "a", "2026-12-30");
  } finally { globalThis.fetch = real; }
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.text, calls[0].body.caption);
});

test("chat: word and button answer only the one who asked, also while a wish is awaited; closed out of season", async () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-30T10:00:00+07:00") });
  const db = fakeDb(seed());
  const f = captureFetch();
  let n = 0;
  const calls = async (u: object) => { const k = f.calls.length; await handleTelegramUpdate({ admin: db }, { update_id: ++n, ...u } as any); mock.timers.tick(1000); return f.calls.slice(k).map((c) => c.body); };
  const say = (text: string) => calls({ message: { message_id: n, chat: { id: 1, type: "private" }, text } });
  const tap = () => calls({ callback_query: { id: "q", from: { id: 1 }, data: "ft|draw", message: { message_id: 1, chat: { id: 1, type: "private" } } } });
  try {
    await say("อวยพร");
    const a = await say("เซียมซี");
    assert.equal(a.length, 1);
    assert.equal(a[0].chat_id, 1);
    assert.match(a[0].photo, /\/fortune-v2\/\d+\.jpg$/);
    assert.match(a[0].caption, /เซียมซีปีใหม่ 2570/);
    const b = await tap();
    assert.match(b[1].caption, /ใบเดิม คำทำนายใหม่/);
    assert.equal(b[1].photo, a[0].photo);
    assert.match((await say("ขอให้ทุกคนมีความสุข"))[0].text ?? "", /รับคำอวยพรแล้ว/); // the wish was still awaited
    mock.timers.setTime(new Date("2027-01-09T10:00:00+07:00").getTime());
    assert.match((await say("เซียมซี"))[0].text, /ปลาย ธ\.ค\./);
  } finally {
    f.restore();
    mock.timers.reset();
  }
});

const HEAD = "774174ff-e0cc-4bc5-922e-13fd1b05750d";
const PAI = "00000000-0000-0000-0000-000000000501";
test("offered only in messages that go out anyway, never to someone who has a slip, nor to the seniors even with fun on", async () => {
  const db = fakeDb({ ...seed(), settings: [{ key: "notify_prefs", value: { [EARTH]: [], [HEAD]: [], [PAI]: [] } }] });
  db.tables.people.push(person(HEAD, 5), person(PAI, 6));
  await drawFortune(db, "b", S);
  const f = captureFetch();
  try {
    assert.equal(await runFestiveNotes(db, new Date("2026-12-30T15:00:00+07:00")), 2);
  } finally { f.restore(); }
  const markup = (chat: number) => JSON.stringify(f.calls.find((c) => c.body.chat_id === chat)?.body.reply_markup ?? null);
  assert.match(markup(1), /ft\|draw/);
  assert.match(markup(2), /ft\|show/); // has a slip: offered the TV instead
  assert.deepEqual(f.calls.map((c) => c.body.chat_id), [1, 2]);
  const line = await fortuneReminder(db, "2027-01-04");
  assert.match(line("a")!, /เซียมซี/);
  assert.equal(line("b"), null);
  for (const id of [EARTH, HEAD, PAI]) assert.equal(line(id), null);
  assert.equal((await fortuneReminder(db, "2027-01-05"))("a"), null);
});

test("on the TV: only who pressed 📺, never a senior; 🙈 takes it down", async () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-29T15:00:00+07:00") });
  const db = fakeDb(seed());
  const f = captureFetch();
  let n = 0;
  const press = async (chat: number, data: string) => {
    const k = f.calls.length;
    await handleTelegramUpdate({ admin: db }, { update_id: ++n, callback_query: { id: "q", from: { id: chat }, data, message: { message_id: 7, chat: { id: chat, type: "private" } } } });
    mock.timers.tick(1000);
    return f.calls.slice(k);
  };
  const onTv = async () => (await loadShownSlips(db)).map((x) => x.personId);
  try {
    assert.match((await press(1, "ft|show"))[0].body.text, /ยังไม่มีใบ/);
    assert.deepEqual(await onTv(), []);
    for (const chat of [1, 2, 4]) await press(chat, "ft|draw");
    assert.deepEqual(await onTv(), []); // drawing alone shows nothing
    const shown = await press(1, "ft|show");
    assert.match(shown[1].url, /editMessageReplyMarkup$/);
    assert.match(JSON.stringify(shown[1].body), /ft\|hide/);
    await press(1, "ft|show");
    const [slip] = await loadShownSlips(db);
    assert.deepEqual([slip.personId, slip.no], ["a", (await drawFortune(db, "a", S)).slip.no]);
    assert.match(JSON.stringify((await press(1, "ft|draw"))[1].body), /ft\|hide/); // asked again: now offers to take it down
    await press(4, "ft|show"); // a senior
    assert.deepEqual(await onTv(), ["a"]);
    assert.doesNotMatch(JSON.stringify((await press(4, "ft|draw"))[1].body), /ft\|(show|hide)/);
    await press(1, "ft|hide");
    assert.deepEqual(await onTv(), []);
    assert.equal((await drawFortune(db, "a", S)).again, true); // the slip itself is kept
    await press(1, "ft|show");
    assert.deepEqual(await loadShownSlips(db, "2027-01-09"), []);
    assert.equal((await setFortuneShown(db, "b", true, "2027-01-09")).button, null);
  } finally {
    f.restore();
    mock.timers.reset();
  }
});

test("on the TV: hours, clear of the last day's countdown, pages by the clock", () => {
  assert.equal(fortuneAirs("2026-12-28", 600), false);
  assert.equal(fortuneAirs("2026-12-29", 18 * 60), true);
  assert.equal(fortuneAirs("2026-12-30", 16 * 60 - 1), true);
  assert.equal(fortuneAirs("2026-12-30", 16 * 60), false);
  assert.equal(fortuneAirs("2027-01-04", 6 * 60), false);
  assert.deepEqual([0, 1, 2].map((r) => fortunePageAt(r, 2)), [0, 1, 0]);
  const at = (t: string) => Date.parse(`2026-12-30T${t}:00+07:00`);
  assert.equal(fortuneRound(at("09:05")), fortuneRound(at("09:04")) + 1);
  assert.equal(fortuneRound(at("09:19")), fortuneRound(at("09:05")));
  assert.deepEqual(["09:05", "09:14", "09:15", "09:19", "09:20"].map((t) => fortuneRoundOpen(at(t))), [true, true, false, false, true]);
  // Two pages: 15 rounds of a page, 15 different predictions.
  assert.equal(new Set(Array.from({ length: 15 }, (_, k) => fortuneTvText(3, k * 2, 2))).size, 15);
});
