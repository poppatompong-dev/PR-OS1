// เซียมซีปีใหม่ (owner, 28 Dec 2026).
//   npx -y tsx@4.19.2 --test tests/fortune.unit.test.ts

import "./helpers/test-env";
import { existsSync } from "node:fs";
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { captureFetch, fakeDb } from "./helpers/fake-db";
import { FORTUNES, fortuneSeason, fortuneTicker } from "@/lib/monitor/fortune";
import { runFestiveNotes } from "@/lib/notifications/festive";
import { drawFortune, fortuneMessage, fortuneReminder, isFortuneCommand, sendFortune } from "@/lib/telegram/fortune";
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
    assert.ok(existsSync(`public/fortune/${f.no}.jpg`), `picture ${f.no}`);
    assert.ok(fortuneMessage(S, f, true).text.length < 1024);
  });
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
  assert.deepEqual(await drawFortune(db, "p3", S), { slip: FORTUNES[got[3] - 1], again: true });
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
    assert.match(a[0].photo, /\/fortune\/\d+\.jpg$/);
    assert.match(a[0].caption, /เซียมซีปีใหม่ 2570/);
    const b = await tap();
    assert.match(b[1].caption, /ใบเดิมของคุณ/);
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
  assert.equal(markup(2), "null");
  assert.deepEqual(f.calls.map((c) => c.body.chat_id), [1, 2]);
  const line = await fortuneReminder(db, "2027-01-04");
  assert.match(line("a")!, /เซียมซี/);
  assert.equal(line("b"), null);
  for (const id of [EARTH, HEAD, PAI]) assert.equal(line(id), null);
  assert.equal((await fortuneReminder(db, "2027-01-05"))("a"), null);
});
