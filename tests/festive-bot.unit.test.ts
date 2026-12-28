// ข้อความเทศกาลในบอท (owner, 22 Dec 2026).
//   npx -y tsx@4.19.2 --test tests/festive-bot.unit.test.ts

import "./helpers/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { captureFetch, fakeDb } from "./helpers/fake-db";
import { closedThanks, farewellDue, festiveMorning, runFestiveNotes, thanksOpen } from "@/lib/notifications/festive";
import { tgDailySummary } from "@/lib/telegram/messages";

const at = (d: string, t: string) => new Date(`${d}T${t}:00+07:00`);
const EARTH = "00000000-0000-0000-0000-000000000502"; // "fun" is off by default

const person = (id: string, chat: number | null, extra = {}) => ({ id, telegram_chat_id: chat, is_active: true, ...extra });
const people = [person("p1", 1), person("p2", 2), person("p3", null), person("gone", 4, { is_active: false }), person(EARTH, 5)];
const asg = (id: string, personId: string, eventId: string, extra: Record<string, unknown> = {}, ev: Record<string, unknown> = {}) => ({
  id, person_id: personId, event_id: eventId, assignment_status: "assigned", unavailable_at: null,
  person: people.find((p) => p.id === personId),
  event: { id: eventId, title: `งาน ${eventId}`, event_date: "2026-12-24", status: "completed", deleted_at: null, ...ev },
  ...extra,
});
const done = (eventId: string, when: Date) => ({ entity_type: "event", entity_id: eventId, action: "complete", changed_at: when.toISOString() });

async function run(db: any, now: Date) {
  const f = captureFetch();
  try {
    const n = await runFestiveNotes(db, now);
    return { n, calls: f.calls.map((c) => c.body as { chat_id: number; text: string; disable_notification?: boolean }) };
  } finally {
    f.restore();
  }
}

const task = (over = {}) => ({
  personId: "x", personName: "นายสมมติ ทดสอบ", roleName: "ภาพนิ่ง", acknowledged: false, unavailable: false,
  event: { title: "พิธีเปิด", icon: null, eventDate: "2026-12-24", startTime: "09:00", endTime: null, locationName: "ห้อง 1", status: "published" }, ...over,
}) as any;

test("morning greeting: 24–25 Dec only, work part unchanged", () => {
  assert.equal(festiveMorning("2026-12-23", "ก", 1), null);
  assert.equal(festiveMorning("2026-12-26", "ก", 1), null);
  const plain = tgDailySummary("นายสมมติ ทดสอบ", [task()], [], "2026-12-23").text.split("\n");
  const eve = tgDailySummary("นายสมมติ ทดสอบ", [task()], [], "2026-12-24").text.split("\n");
  assert.equal(plain[0], "☀️ อรุณสวัสดิ์ครับ คุณสมมติ");
  assert.equal(eve[0], "🎄 สวัสดีเช้าวันคริสต์มาสอีฟครับ คุณสมมติ");
  assert.equal(eve[1], "วันนี้มีงาน 1 รายการ ขอให้ราบรื่นทุกงานนะครับ");
  assert.deepEqual(eve.slice(2), plain.slice(1));
  assert.match(tgDailySummary("นายสมมติ ทดสอบ", [], [task()], "2026-12-25").text, /^🎄 สวัสดีเช้าวันคริสต์มาสครับ คุณสมมติ\nขอให้เป็นวันที่ดีนะครับ/);
});

test("the farewell never reaches ผู้ใหญ่, even with fun stored as on (28 Dec 2026)", async () => {
  const HEAD = "774174ff-e0cc-4bc5-922e-13fd1b05750d", PAI = "00000000-0000-0000-0000-000000000501";
  const db = fakeDb({ people: [person("p1", 1), person(EARTH, 5), person(HEAD, 6), person(PAI, 7)], settings: [{ key: "notify_prefs", value: { [EARTH]: [], [HEAD]: [], [PAI]: [] } }] });
  assert.deepEqual((await run(db, at("2026-12-30", "15:00"))).calls.map((c) => c.chat_id), [1]);
});

test("windows", () => {
  assert.equal(thanksOpen("2026-12-18"), false);
  assert.equal(thanksOpen("2026-12-19"), true);
  assert.equal(thanksOpen("2027-01-03"), true);
  assert.equal(thanksOpen("2027-01-04"), false);
  assert.equal(farewellDue(at("2026-12-30", "14:59")), false);
  assert.equal(farewellDue(at("2026-12-30", "15:00")), true);
  assert.equal(farewellDue(at("2026-12-30", "17:00")), false);
  assert.equal(farewellDue(at("2026-12-31", "15:00")), false);
  assert.equal(farewellDue(at("2028-12-29", "15:00")), true); // 30 Dec 2028 is a Saturday
  assert.equal(farewellDue(at("2027-01-01", "09:00")), false);
});

test("closing thanks: the job's people, once, all jobs in one message", async () => {
  const now = at("2026-12-24", "14:00");
  const db = fakeDb({
    audit_logs: [done("e1", now), done("e2", now)],
    assignments: [asg("1", "p1", "e1"), asg("2", "p1", "e2"), asg("3", "p2", "e1", { unavailable_at: "x" }), asg("4", "p3", "e1"), asg("5", "gone", "e1"), asg("6", EARTH, "e1")],
  });
  const a = await run(db, now);
  assert.equal(a.n, 1);
  assert.equal(a.calls[0].chat_id, 1);
  assert.match(a.calls[0].text, /งาน e1\n• งาน e2/);
  assert.equal((await run(db, now)).calls.length, 0);
  // a second job closed the same day: no second thank-you
  db.tables.audit_logs.push(done("e3", now));
  db.tables.assignments.push(asg("7", "p1", "e3"));
  assert.equal((await run(db, now)).calls.length, 0);
});

test("closing thanks: evening waits for office hours; old jobs, reopened jobs and full-day leave stay quiet", async () => {
  const closed = at("2026-12-25", "17:30"); // Friday
  const db = fakeDb({ audit_logs: [done("e1", closed)], assignments: [asg("1", "p1", "e1")] });
  assert.equal((await run(db, closed)).calls.length, 0);
  assert.equal((await run(db, at("2026-12-27", "10:00"))).calls.length, 0);
  assert.equal((await run(db, at("2026-12-28", "08:00"))).calls.length, 1);

  const now = at("2026-12-24", "10:00");
  const quiet = fakeDb({
    audit_logs: [done("old", now), done("back", now), done("lv", now)],
    assignments: [asg("1", "p1", "old", {}, { event_date: "2026-11-02" }), asg("2", "p1", "back", {}, { status: "published" }), asg("3", "p2", "lv")],
    settings: [{ key: "leaves", value: [{ id: "a", personId: "p2", from: "2026-12-24", to: "2026-12-24", part: "full", by: "p2", at: "" }] }],
  });
  assert.equal((await run(quiet, now)).calls.length, 0);
  const jan = at("2027-01-05", "10:00");
  assert.equal((await run(fakeDb({ audit_logs: [done("e", jan)], assignments: [asg("1", "p1", "e", {}, { event_date: "2027-01-05" })] }), jan)).calls.length, 0);
});

test("farewell: once per linked, active person who keeps fun notes on; retried after a passing fault", async () => {
  const db = fakeDb({ people: people.filter((p) => p.telegram_chat_id) });
  const a = await run(db, at("2026-12-30", "15:00"));
  assert.deepEqual(a.calls.map((c) => c.chat_id), [1, 2]);
  assert.match(a.calls[0].text, /ขอบคุณทีม ปชส/);
  assert.equal((await run(db, at("2026-12-30", "15:05"))).calls.length, 0);

  const db2 = fakeDb({ people: [people[0]] });
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response("{}", { status: 502 })) as any;
  try { assert.equal(await runFestiveNotes(db2, at("2026-12-30", "15:00")), 0); } finally { globalThis.fetch = real; }
  assert.equal((await run(db2, at("2026-12-30", "15:05"))).calls.length, 1);
});

test("titles are escaped and long lists are cut", () => {
  const t = closedThanks(["<b>", "2", "3", "4", "5", "6"]).text;
  assert.match(t, /&lt;b&gt;/);
  assert.match(t, /และอีก 1 งาน/);
});
