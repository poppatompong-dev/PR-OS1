// น้องรอคำตอบ (28 Dec 2026): what is still open comes back every working morning.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHeadBrief } from "@/lib/notifications/head-brief";
import { captureFetch, fakeDb } from "./helpers/fake-db";
import { waitingItems, waitingLines } from "@/lib/team-waiting";

const now = new Date("2026-12-28T01:00:00Z"); // 08:00 BKK
const req = (o: object) => ({ id: "r", personId: "p", name: "ภัส", kind: "look_request", text: "ลุคแซนตี้", topic: "", status: "received", image: null, avatar: "", at: "2026-12-23T02:13:00Z", updatedAt: "", ...o }) as any;
const q = (o: object) => ({ code: "ABCDE", personId: "p", name: "แข", text: "ลางานยังไงคะ", at: "2026-12-28T00:30:00Z", answer: null, held: false, ...o }) as any;

test("open requests and unanswered questions, oldest first; closed and รอเลือก left out", () => {
  const items = waitingItems(
    [req({}), req({ name: "นัท", at: "2026-11-27T03:37:00Z" }), req({ status: "done" }), req({ status: "dropped" }), req({ status: "choose" })],
    [q({}), q({ answer: { text: "ok", at: "" } })],
    [{ id: "h", kind: "unknown", personId: "p", name: "กุ๊ก", text: "<b>", at: "2026-12-27T20:00:00Z" }],
  );
  assert.deepEqual(items.map((i) => i.name), ["นัท", "ภัส", "กุ๊ก", "แข"]);
  const lines = waitingLines(items, now);
  assert.match(lines[0], /4 เรื่อง/);
  assert.match(lines[1], /นัท ขอลุค: .*รอ 31 วัน/);
  assert.match(lines[2], /รอ 5 วัน/);
  assert.match(lines[3], /&lt;b&gt;.*วันนี้/); // 03:00 Bangkok is already today
});

test("nothing open: no lines, and the summary is unchanged", () => {
  assert.deepEqual(waitingLines([], now), []);
  const base = { greet: "ป๊อปปี้", today: "2026-12-28", jobs: [], changes: [] };
  assert.deepEqual(buildHeadBrief({ ...base, waiting: [] }), buildHeadBrief(base));
});

test("a long list is cut, the count is not", () => {
  const lines = waitingLines(waitingItems(Array.from({ length: 11 }, () => req({})), [], []), now);
  assert.match(lines[0], /11 เรื่อง/);
  assert.match(lines.at(-1)!, /อีก 3 เรื่อง/);
});

test("in the summary: a block and its own button", () => {
  const m = buildHeadBrief({ greet: "ป๊อปปี้", today: "2026-12-28", jobs: [], changes: [], waiting: waitingLines(waitingItems([req({})], [], []), now) });
  assert.match(m.text, /น้องรอคำตอบ<\/b> · 1 เรื่อง\n📥 ภัส ขอลุค: ลุคแซนตี้ \(รอ 5 วัน\)/);
  assert.equal(m.buttons?.length, 2);
});

test("08:00 run: only admins who take team requests see it, once a day, until it is closed", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-28T01:05:00Z") }); // Mon 08:05
  const { runHeadDuties, HEAD_IDS } = await import("@/lib/notifications/head-brief");
  const OWNER = "c6f31b24-ea1e-4394-9b98-79f26c476ab9";
  const EARTH = "00000000-0000-0000-0000-000000000502";
  const PAT = "dd5a7eb4-d62a-45bc-b11b-33dae93d6b49";
  const person = (id: string, chat: number) => ({ id, display_name: "นายทดสอบ ระบบ", line_user_id: null, telegram_chat_id: chat, is_active: true });
  const seed = (prefs: object = {}) =>
    fakeDb({
      people: [person(OWNER, 1), person(EARTH, 2), person(HEAD_IDS[0], 3), person(PAT, 4)],
      settings: [{ key: "line_admin_person_ids", value: [OWNER, EARTH] }, { key: "notify_prefs", value: prefs }],
      audit_logs: [{ id: "r1", entity_type: "person", entity_id: PAT, action: "look_request", new_values: { text: "ลุคแซนตี้" }, changed_at: "2026-10-12T02:13:00.000Z" }],
    });
  const run = async (db: any) => {
    const f = captureFetch();
    try {
      await runHeadDuties(db, new Date());
      const to = (id: number) => f.calls.filter((c) => c.body?.chat_id === id).map((c) => String(c.body.text));
      return { owner: to(1), earth: to(2), head: to(3), pat: to(4) };
    } finally { f.restore(); }
  };

  const db = seed();
  const first = await run(db);
  assert.equal(first.owner.length, 1); // inside the usual summary, not an extra message
  assert.match(first.owner[0], /น้องรอคำตอบ[\s\S]*ภัส ขอลุค: ลุคแซนตี้ \(รอ 77 วัน\)/); // older than 45 days, still there
  for (const other of [first.earth, first.head]) {
    assert.equal(other.length, 1);
    assert.doesNotMatch(other[0], /น้องรอคำตอบ/);
  }
  assert.equal(first.pat.length, 0);
  assert.equal((await run(db)).owner.length, 0); // same day: nothing more

  t.mock.timers.setTime(Date.parse("2026-12-29T01:05:00Z"));
  assert.match((await run(db)).owner[0], /น้องรอคำตอบ/); // still open: back the next morning

  db.tables.audit_logs.push({ id: "s1", entity_id: "r1", action: "team_request_status", new_values: { status: "done" }, changed_at: "2026-12-29T03:00:00.000Z" });
  t.mock.timers.setTime(Date.parse("2026-12-30T01:05:00Z"));
  assert.doesNotMatch((await run(db)).owner[0], /น้องรอคำตอบ/);

  const off = await run(seed({ [OWNER]: ["brief"] }));
  assert.equal(off.owner.length, 1); // summary switched off: the list comes alone
  assert.match(off.owner[0], /^🙋/);
});
