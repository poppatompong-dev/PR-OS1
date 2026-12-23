// กำแพงคำอวยพรปีใหม่ (owner, 23 Dec 2026).
//   npx -y tsx@4.19.2 --test tests/wish-wall.unit.test.ts

import "./helpers/test-env";
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { captureFetch, fakeDb } from "./helpers/fake-db";
import { cleanWish, wallOpen, wishPageAt, wishPages, wishSeason, wishTicker } from "@/lib/monitor/wish-wall";
import { loadWishWall, parseWishCommand, removeWish, runWishInvites, submitWish, wishReminder } from "@/lib/telegram/wishes";
import { handleTelegramUpdate } from "@/lib/telegram/webhook";

const EARTH = "00000000-0000-0000-0000-000000000502"; // "fun" is off by default
const person = (id: string, chat: number | null, extra = {}) => ({ id, display_name: `นาย${id} ทดสอบ`, telegram_chat_id: chat, line_user_id: null, is_active: true, ...extra });
const seed = () => ({
  people: [person("a", 1), person("b", 2), person("boss", 3), person(EARTH, 4), person("gone", 5, { is_active: false })],
  settings: [{ key: "line_admin_person_ids", value: ["boss", EARTH] }],
});
const wishRow = (id: string, who: string, at: string, text: string | null) => ({ id, entity_id: who, action: text ? "ny_wish" : "ny_wish_off", new_values: text ? { text } : { by: who }, changed_at: at });
const p = (id: string) => ({ id, displayName: `นาย${id} ทดสอบ` });

test("season: 20 Dec to 8 Jan, the wall from the last working day", () => {
  assert.equal(wishSeason("2026-12-19"), null);
  assert.equal(wishSeason("2027-01-09"), null);
  const s = wishSeason("2026-12-23")!;
  assert.deepEqual(s, { be: 2570, from: "2026-12-20", wallFrom: "2026-12-30", to: "2027-01-08", remind: "2026-12-29" });
  assert.deepEqual(wishSeason("2027-01-08"), s);
  assert.equal(wallOpen(s, "2026-12-29"), false);
  assert.equal(wallOpen(s, "2026-12-30"), true);
  assert.equal(wallOpen(s, "2027-01-08"), true);
  assert.equal(wishSeason("2028-12-25")!.wallFrom, "2028-12-29"); // 30 Dec 2028 is a Saturday
  assert.equal(wishSeason("2029-12-25")!.wallFrom, "2029-12-28"); // a Sunday
  assert.equal(wishSeason("2030-12-25")!.remind, "2030-12-27"); // wall on Monday 30 → Friday
});

test("command: with text, without a space, alone, a question, birthday", () => {
  assert.equal(parseWishCommand("อวยพร ขอให้สุขภาพดี"), "ขอให้สุขภาพดี");
  assert.equal(parseWishCommand("อวยพรขอให้สุขภาพดี"), "ขอให้สุขภาพดี");
  assert.equal(parseWishCommand("คำอวยพรปีใหม่: เฮง ๆ"), "เฮง ๆ");
  for (const t of ["อวยพร", "ส่งคำอวยพร", "/wish", "อวยพรยังไง", "อวยพรครับ"]) assert.equal(parseWishCommand(t), "");
  for (const t of ["อวยพรวันเกิดพี่", "งานวันนี้", "มุก อวยพร"]) assert.equal(parseWishCommand(t), null);
});

test("tidy, length, links", () => {
  assert.deepEqual(cleanWish(" ขอให้ \n เฮง  ๆ "), { ok: true, text: "ขอให้ เฮง ๆ" });
  for (const t of ["ก", "ก".repeat(121), "ดู https://x.co"]) assert.equal(cleanWish(t).ok, false);
});

test("pages are evened out and follow the clock", () => {
  const sizes = (n: number) => wishPages(Array.from({ length: n }, (_, i) => i)).map((x) => x.length);
  assert.deepEqual([0, 1, 3, 4, 7, 9].map(sizes), [[], [1], [3], [2, 2], [3, 2, 2], [3, 3, 3]]);
  assert.deepEqual([0, 6, 12, 18].map((m) => wishPageAt(m * 60_000, 3)), [0, 1, 2, 0]);
});

test("ticker: only in season", () => {
  assert.equal(wishTicker("2026-12-10", 0), null);
  assert.match(wishTicker("2026-12-24", 0)!, /ขึ้นจอนี้ 30 ธ\.ค\.$/);
  assert.match(wishTicker("2026-12-30", 4)!, /ถึง 8 ม\.ค\. · ส่งแล้ว 4 คน$/);
});

test("feed: latest wish per person, taken-down and inactive ones out, words hidden before the wall opens", async () => {
  const db = fakeDb({ ...seed(), audit_logs: [
    wishRow("old", "b", "2026-01-02T03:00:00.000Z", "ปีก่อน"),
    wishRow("1", "a", "2026-12-24T03:00:00.000Z", "แรก"),
    wishRow("2", "b", "2026-12-24T04:00:00.000Z", "ของบี"),
    wishRow("3", "a", "2026-12-24T05:00:00.000Z", "แก้แล้ว"),
    wishRow("4", "boss", "2026-12-24T06:00:00.000Z", "ลบ"),
    wishRow("5", "boss", "2026-12-24T07:00:00.000Z", null),
    wishRow("6", "gone", "2026-12-24T08:00:00.000Z", "ไม่อยู่แล้ว"),
  ] });
  assert.deepEqual(await loadWishWall(db, "2026-12-29"), { count: 2, wishes: [] });
  assert.deepEqual((await loadWishWall(db, "2026-12-30")).wishes.map((w) => [w.personId, w.text]), [["b", "ของบี"], ["a", "แก้แล้ว"]]);
  assert.deepEqual(await loadWishWall(db, "2027-01-09"), { count: 0, wishes: [] });
});

test("submit and take down: silent note to the admin, only the sender or an admin may remove", async () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-24T10:00:00+07:00") });
  const db = fakeDb(seed());
  const f = captureFetch();
  try {
    const r = await submitWish(db, p("a"), "ขอให้ <b>เฮง</b>", "2026-12-24");
    assert.equal(r.ok, true);
    assert.match(r.message.text, /&lt;b&gt;เฮง/);
    assert.deepEqual(f.calls.map((c) => [c.body.chat_id, c.body.disable_notification]), [[3, true]]); // not พี่เอิร์ธ
    const id = db.tables.audit_logs[0].id;
    assert.equal((await removeWish(db, id, p("b"), "2026-12-24")).done, null);
    mock.timers.tick(1000);
    assert.match((await removeWish(db, id, p("boss"), "2026-12-24")).done!, /เอาออกจากจอแล้ว/);
    assert.equal(f.calls.at(-1)!.body.chat_id, 1); // the sender is told
    assert.equal((await loadWishWall(db, "2026-12-30")).count, 0);
    assert.equal((await removeWish(db, id, p("boss"), "2026-12-24")).done, null);
    assert.equal((await submitWish(db, p("a"), "ขอให้เฮง", "2027-02-01")).ok, false);
  } finally {
    f.restore();
    mock.timers.reset();
  }
});

test("invitation: once each, office hours, before the wall, not to fun-off, away or already sent", async () => {
  const db = fakeDb({ ...seed(), audit_logs: [wishRow("1", "b", "2026-12-23T03:00:00.000Z", "ส่งแล้ว")] });
  db.tables.settings.push({ key: "leaves", value: [{ id: "x", personId: "boss", from: "2026-12-24", to: "2026-12-24", part: "full", by: "boss", at: "" }] });
  const f = captureFetch();
  const run = async (at: string) => { const n0 = f.calls.length; await runWishInvites(db, new Date(at)); return f.calls.slice(n0).map((c) => c.body.chat_id); };
  try {
    assert.deepEqual(await run("2026-12-24T07:30:00+07:00"), []);
    assert.deepEqual(await run("2026-12-24T09:00:00+07:00"), [1]);
    assert.deepEqual(await run("2026-12-24T09:05:00+07:00"), []);
    assert.deepEqual(await run("2026-12-25T09:00:00+07:00"), [3]); // back from leave
    assert.deepEqual(await run("2026-12-26T09:00:00+07:00"), []);
    db.tables.people.push(person("new", 9));
    assert.deepEqual(await run("2026-12-30T09:00:00+07:00"), []);
  } finally { f.restore(); }
  const line = await wishReminder(db, "2026-12-29");
  assert.match(line("a")!, /อวยพร/);
  assert.equal(line("b"), null);
  assert.equal(line(EARTH), null);
  assert.equal((await wishReminder(db, "2026-12-28"))("a"), null);
});

test("chat: button → prompt → next text is the wish; a menu button stays a menu button", async () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-24T10:00:00+07:00") });
  const db = fakeDb(seed());
  const f = captureFetch();
  let n = 0;
  const say = async (text: string) => { const k = f.calls.length; await handleTelegramUpdate({ admin: db }, { update_id: ++n, message: { message_id: n, chat: { id: 1, type: "private" }, text } }); mock.timers.tick(1000); return f.calls.slice(k).filter((c) => c.body?.chat_id === 1).map((c) => String(c.body.text)).join("\n"); };
  const wishes = () => (db.tables.audit_logs ?? []).filter((r: any) => r.action === "ny_wish").map((r: any) => r.new_values.text);
  try {
    await handleTelegramUpdate({ admin: db }, { update_id: ++n, callback_query: { id: "q", from: { id: 1 }, data: "wh|new", message: { message_id: 1, chat: { id: 1, type: "private" } } } });
    assert.match(String(f.calls.at(-1)!.body.text), /เขียนคำอวยพร/);
    await say("งานวันนี้");
    await say("พรุ่งนี้มีงานไหม");
    assert.deepEqual(wishes(), []);
    assert.match(await say("เฮง"), /สั้นไป/); // still waiting for a longer one
    assert.match(await say("ขอบคุณที่ช่วยกัน ขอให้มีความสุข"), /รับคำอวยพรแล้ว/);
    assert.deepEqual(wishes(), ["ขอบคุณที่ช่วยกัน ขอให้มีความสุข"]);
    await say("สวัสดีครับ");
    assert.equal(wishes().length, 1);
    await say("อวยพร เดินทางปลอดภัยนะ");
    assert.equal(wishes().at(-1), "เดินทางปลอดภัยนะ");
    assert.equal((await loadWishWall(db, "2026-12-30")).count, 1);
  } finally {
    f.restore();
    mock.timers.reset();
  }
});
