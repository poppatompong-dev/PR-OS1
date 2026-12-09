// วันลา (9 Dec 2026).
import "./helpers/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { captureFetch, fakeDb } from "./helpers/fake-db";
import { addDays, todayInBangkok } from "@/lib/date";
import {
  awayNote, clashes, cleanLeaves, isCancelLeaveCommand, isLeaveCommand, isLeaveForCommand, isWhoLeaveCommand,
  covered, leaveCb, leaveOn, removeLeave, packDate, shortId, parseLeaveCb, partClashes, rangeLabel, unpackDate, type Leave,
} from "@/lib/leaves";
import { buildHeadBrief } from "@/lib/notifications/head-brief";

const L = (o: Partial<Leave>): Leave => ({ id: "aaaa1111", personId: "p1", from: "2026-12-10", to: "2026-12-10", part: "full", by: "p1", at: "", ...o });

test("ครึ่งเช้า/บ่าย ชนกับงานไหน", () => {
  assert.equal(partClashes("am", "09:00", "11:00"), true);
  assert.equal(partClashes("am", "13:00", "15:00"), false);
  assert.equal(partClashes("pm", "09:00", "11:00"), false);
  assert.equal(partClashes("pm", "10:00", "13:00"), true); // ลากยาวเข้าบ่าย
  assert.equal(partClashes("pm", "13:30", null), true);
  assert.equal(partClashes("full", "07:00", null), true);
});

test("leaveOn / clashes ครอบหลายวัน", () => {
  const ls = [L({ from: "2026-12-10", to: "2026-12-12" }), L({ id: "b", personId: "p2", part: "am" })];
  assert.ok(leaveOn(ls, "p1", "2026-12-11"));
  assert.equal(leaveOn(ls, "p1", "2026-12-13"), null);
  assert.ok(clashes(ls, "p2", "2026-12-10", "08:30", "10:00"));
  assert.equal(clashes(ls, "p2", "2026-12-10", "13:00", "15:00"), null);
});

test("ข้อมูลเสียถูกทิ้ง", () => {
  assert.deepEqual(cleanLeaves([L({}), { id: 1 }, L({ from: "2026-12-12", to: "2026-12-10" }), L({ part: "x" as never })]).length, 1);
});

test("callback ปุ่มสั้นกว่า 64 ไบต์ และอ่านกลับได้", () => {
  const d = leaveCb("ok", "dd5a7eb4", "2026-12-10", "2026-12-12", "full");
  assert.ok(Buffer.byteLength(d) <= 64, d);
  const p = parseLeaveCb(d)!;
  assert.equal(p.step, "ok");
  assert.equal(p.who, "dd5a7eb4");
  assert.equal(p.d1, "2026-12-10");
  assert.equal(p.d2, "2026-12-12");
  assert.equal(p.part, "full");
  assert.equal(unpackDate(packDate("2027-01-05")), "2027-01-05");
});

test("คำสั่ง", () => {
  for (const t of ["ลา", "ขอลา", "แจ้งลา", "/leave"]) assert.ok(isLeaveCommand(t), t);
  assert.equal(isLeaveCommand("ลาป่วยทำไง"), false);
  assert.ok(isLeaveForCommand("บันทึกลา"));
  assert.ok(isCancelLeaveCommand("ยกเลิกลา"));
  assert.ok(isWhoLeaveCommand("ใครลา"));
});

test("ป้ายในฟอร์มเว็บ + ช่วงวัน", () => {
  assert.equal(rangeLabel(L({ part: "am" })), "พฤ. 10 ธ.ค. (ครึ่งเช้า)");
  assert.equal(rangeLabel(L({ to: "2026-12-12" })), "พฤ. 10 ธ.ค. – ส. 12 ธ.ค.");
  assert.equal(awayNote([L({})], "2026-12-10"), " 🏖 ลาวันงานนี้");
  assert.equal(awayNote([L({ part: "am" }), L({ id: "b", part: "pm" })], "2026-12-10"), " 🏖 ลาวันงานนี้");
  assert.equal(awayNote([L({})], "2026-12-11"), "");
  assert.equal(awayNote([L({})]), " 🏖 ลา พฤ. 10 ธ.ค.");
});

test("สรุปหัวหน้า 08:00 มีบรรทัดใครลา", () => {
  const m = buildHeadBrief({ greet: "คุณสมัชชา", today: "2026-12-10", jobs: [], changes: [], away: { today: ["นัท (ครึ่งเช้า)"], tomorrow: [] } });
  assert.match(m.text, /🏖 ลาวันนี้: นัท \(ครึ่งเช้า\)/);
  assert.doesNotMatch(m.text, /ลาพรุ่งนี้/);
});

// ---- end to end in Telegram ---------------------------------------------------------
const today = todayInBangkok();
const tomorrow = addDays(today, 1);
const EARTH = "00000000-0000-0000-0000-000000000502";
const KAE = "00000000-0000-0000-0000-000000000506";
const ADMIN = "p-admin";
const people = [
  { id: KAE, display_name: "นางสาวเทียมแข กิจกล้า", line_user_id: null, telegram_chat_id: 506, is_active: true },
  { id: EARTH, display_name: "นายธนันธร พันธุ์รอด", line_user_id: null, telegram_chat_id: 502, is_active: true },
  { id: ADMIN, display_name: "ป๊อปปี้", line_user_id: null, telegram_chat_id: 999, is_active: true },
];
const ev = { id: "e1", title: "ถ่ายภาพพิธีเปิด", event_date: tomorrow, start_time: "09:00:00", end_time: "11:00:00", status: "published", deleted_at: null, location: { name: "ศาลากลาง" }, attachments: [], metadata: {} };
const seed = () =>
  fakeDb({
    people,
    settings: [{ key: "line_admin_person_ids", value: [ADMIN] }],
    assignments: [{ id: "a1", assignment_version: 1, person_id: KAE, assignment_status: "assigned", role_names: "ภาพนิ่ง", unavailable_at: null, person: people[0], acknowledgements: [], event: ev }],
  });
let uid = 5000;
const run = async (db: any, u: any) => {
  const { handleTelegramUpdate } = await import("@/lib/telegram/webhook");
  const f = captureFetch();
  try {
    await handleTelegramUpdate({ admin: db }, { update_id: uid++, ...u });
    return f.calls;
  } finally { f.restore(); }
};
const say = (db: any, chat: number, text: string) => run(db, { message: { message_id: uid, chat: { id: chat, type: "private" }, text } });
const tap = (db: any, chat: number, data: string) => run(db, { callback_query: { id: `q${uid}`, from: { id: chat }, data, message: { message_id: 9, chat: { id: chat, type: "private" } } } });
const texts = (calls: any[]) => calls.map((c) => String(c.body?.text ?? "")).join("\n");
const buttons = (calls: any[]) => calls.flatMap((c) => (c.body?.reply_markup?.inline_keyboard ?? []).flat()).map((b: any) => b.callback_data ?? "");

test("น้องแจ้งลาเองในปุ่มปฏิทิน: ครึ่งเช้าพรุ่งนี้ ชนงาน → เห็นงานที่ชน แล้วบันทึก", async () => {
  const db = seed();
  const c1 = await say(db, 506, "ลา");
  assert.match(texts(c1), /แจ้งลา \/ หยุด[\s\S]*วันแรก/);
  const start = buttons(c1).find((b) => b === leaveCb("s", "me", tomorrow));
  assert.ok(start, "พรุ่งนี้อยู่ในปฏิทิน");
  const c2 = await tap(db, 506, start!);
  assert.match(texts(c2), /ลาถึงวันไหน/);
  const c3 = await tap(db, 506, leaveCb("e", "me", tomorrow, tomorrow));
  assert.match(texts(c3), /ลาช่วงไหน/);
  const c4 = await tap(db, 506, leaveCb("p", "me", tomorrow, tomorrow, "am"));
  assert.match(texts(c4), /ยืนยันการลา[\s\S]*ครึ่งเช้า[\s\S]*ตรงกับงานที่ได้รับมอบหมาย 1 งาน[\s\S]*ถ่ายภาพพิธีเปิด/);
  const c5 = await tap(db, 506, leaveCb("ok", "me", tomorrow, tomorrow, "am"));
  assert.match(texts(c5), /บันทึกวันลาแล้ว/);
  const saved = db.tables.settings.find((r: any) => r.key === "leaves")?.value;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].personId, KAE);
  assert.equal(saved[0].part, "am");
  // ซ้ำ → ไม่บันทึกซ้ำ
  await tap(db, 506, leaveCb("ok", "me", tomorrow, tomorrow, "am"));
  assert.equal(db.tables.settings.find((r: any) => r.key === "leaves")?.value.length, 1);
  // ใครลา / ยกเลิกลา
  assert.match(texts(await say(db, 506, "ใครลา")), /แข · .*ครึ่งเช้า/);
  const c6 = await say(db, 506, "ยกเลิกลา");
  const del = buttons(c6).find((b) => b.startsWith("lv|del|"));
  assert.ok(del);
  await tap(db, 506, del!);
  // in force: none (a cancelled entry may wait for its office-hours notice to พี่เอิร์ธ)
  assert.equal(db.tables.settings.find((r: any) => r.key === "leaves")?.value.filter((l: any) => !l.cancelled).length, 0);
});

test("บันทึกลาแทน: เฉพาะพี่เอิร์ธ/แอดมิน · id ที่ขึ้นต้นเหมือนกันไม่ปนกัน", async () => {
  assert.notEqual(shortId(EARTH), shortId(KAE));
  assert.ok(Buffer.byteLength(leaveCb("ok", shortId(KAE), "2026-12-10", "2026-12-12", "full")) <= 64);
  const db = seed();
  assert.match(texts(await say(db, 506, "บันทึกลา")), /เฉพาะพี่เอิร์ธ/);
  await tap(db, 506, leaveCb("ok", shortId(EARTH), tomorrow, tomorrow, "full"));
  assert.equal(db.tables.settings.find((r: any) => r.key === "leaves"), undefined);
  const c1 = await say(db, 502, "บันทึกลา");
  assert.ok(buttons(c1).includes(`lv|who|${shortId(KAE)}`));
  await tap(db, 502, leaveCb("ok", shortId(KAE), tomorrow, addDays(tomorrow, 2), "am"));
  const saved = db.tables.settings.find((r: any) => r.key === "leaves")?.value;
  assert.equal(saved[0].personId, KAE);
  assert.equal(saved[0].part, "full"); // หลายวัน = เต็มวัน
  assert.equal(saved[0].by, EARTH);
});

test("ครึ่งเช้า + ครึ่งบ่าย วันเดียวกัน = ลาเต็มวัน (งานบ่ายก็ชน)", () => {
  const ls = [L({ part: "am" }), L({ id: "b", part: "pm" })];
  assert.equal(leaveOn(ls, "p1", "2026-12-10")?.part, "full");
  assert.ok(clashes(ls, "p1", "2026-12-10", "14:00", "15:00"));
  assert.ok(clashes(ls, "p1", "2026-12-10", "09:00", "10:00"));
  assert.equal(leaveOn([L({ cancelled: true })], "p1", "2026-12-10"), null);
});

test("บันทึกซ้อนกับวันลาที่มีอยู่ = ไม่บันทึกซ้ำ", () => {
  const ls = [L({ from: "2026-12-10", to: "2026-12-12" })];
  assert.ok(covered(ls, "p1", "2026-12-11", "2026-12-11", "am"));
  assert.ok(covered(ls, "p1", "2026-12-10", "2026-12-12", "full"));
  assert.equal(covered(ls, "p1", "2026-12-12", "2026-12-13", "full"), false);
  assert.equal(covered([L({ part: "am" })], "p1", "2026-12-10", "2026-12-10", "pm"), false);
});

test("ยกเลิกลาหลังแจ้งพี่เอิร์ธแล้ว → แจ้งพี่เอิร์ธว่ายกเลิก (ในเวลาราชการ) แล้วลบทิ้ง", async () => {
  const { runLeaveNotices } = await import("@/lib/telegram/leave-flow");
  const db = seed();
  db.tables.settings.push({ key: "leaves", value: [L({ personId: KAE, by: KAE, told: true })] });
  await removeLeave(db as any, "aaaa1111", KAE, "2026-12-10");
  const kept = db.tables.settings.find((r: any) => r.key === "leaves")?.value;
  assert.equal(kept.length, 1);
  assert.equal(kept[0].cancelled, true);
  // หลังเลิกงาน: ยังไม่ส่ง
  let f = captureFetch();
  try { await runLeaveNotices(db as any, new Date("2026-12-10T11:00:00Z"), "2026-12-10"); } finally { f.restore(); }
  assert.equal(f.calls.filter((c: any) => c.body?.chat_id).length, 0);
  // เช้าวันทำการ: ส่งพี่เอิร์ธ แล้วลบรายการ
  f = captureFetch();
  try { await runLeaveNotices(db as any, new Date("2026-12-10T02:30:00Z"), "2026-12-10"); } finally { f.restore(); }
  const sent = f.calls.filter((c: any) => c.body?.chat_id);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.chat_id, 502);
  assert.match(String(sent[0].body.text), /แข.*ยกเลิกลา/);
  assert.equal(db.tables.settings.find((r: any) => r.key === "leaves")?.value.length, 0);
});

test("ยกเลิกก่อนแจ้งพี่เอิร์ธ → ลบเลย ไม่มีข้อความ · ลาที่ผ่านไปแล้วไม่ตามแจ้ง", async () => {
  const { runLeaveNotices } = await import("@/lib/telegram/leave-flow");
  const db = seed();
  db.tables.settings.push({ key: "leaves", value: [L({ personId: KAE, told: false }), L({ id: "old00000", personId: KAE, from: "2026-12-04", to: "2026-12-05", told: false })] });
  await removeLeave(db as any, "aaaa1111", KAE, "2026-12-08");
  const f = captureFetch();
  try { await runLeaveNotices(db as any, new Date("2026-12-08T02:30:00Z"), "2026-12-08"); } finally { f.restore(); }
  assert.equal(f.calls.filter((c: any) => c.body?.chat_id).length, 0);
  const left = db.tables.settings.find((r: any) => r.key === "leaves")?.value;
  assert.equal(left.length, 1);
  assert.equal(left[0].told, true);
});

test("กด ✅ ซ้ำเร็วๆ บนข้อความเดียวกัน → บันทึกครั้งเดียว", async () => {
  const db = seed();
  await tap(db, 506, leaveCb("ok", "me", tomorrow, tomorrow, "pm"));
  assert.equal(db.tables.settings.find((r: any) => r.key === "leaves")?.value.length, 1);
  // even if the first save is not visible yet, the same confirm message cannot save again
  db.tables.settings.find((r: any) => r.key === "leaves").value = [];
  const c = await tap(db, 506, leaveCb("ok", "me", tomorrow, tomorrow, "pm"));
  assert.equal(db.tables.settings.find((r: any) => r.key === "leaves")?.value.length, 0);
  assert.match(JSON.stringify(c.map((x: any) => x.body)), /บันทึกไว้แล้ว/);
});

test("ลาวันนี้หลังเลิกงาน: งานเช้าที่จบไปแล้วไม่นับว่าชน · ไม่แจ้งใครนอกเวลา", async () => {
  const { tellLeave } = await import("@/lib/telegram/leave-flow");
  const db = seed();
  const done = { ...ev, id: "e0", event_date: "2026-12-09", start_time: "08:30:00", end_time: "16:00:00" };
  db.tables.assignments.push({ id: "a0", assignment_version: 1, person_id: KAE, assignment_status: "assigned", role_names: "ภาพนิ่ง", unavailable_at: null, person: people[0], acknowledgements: [], event: done });
  const f = captureFetch();
  let told: boolean;
  try { told = await tellLeave(db as any, L({ personId: KAE, from: "2026-12-09", to: "2026-12-09", by: EARTH }), new Date("2026-12-09T09:40:00Z")); } finally { f.restore(); }
  assert.equal(told, false); // รอเช้า
  assert.equal(f.calls.filter((c: any) => c.body?.chat_id).length, 0);
});

test("คำตอบไม่หาย: Telegram สะดุดครั้งแรก → ส่งซ้ำ · โค้ดพัง → บอกให้ลองใหม่", async () => {
  const db = seed();
  const f = captureFetch();
  const inner = globalThis.fetch;
  let failed = 0;
  globalThis.fetch = (async (url: any, init?: any) => {
    if (String(url).endsWith("/sendMessage") && failed++ === 0) return new Response(JSON.stringify({ ok: false, description: "Bad Gateway" }), { status: 502 });
    return inner(url, init);
  }) as any;
  try {
    const { handleTelegramUpdate } = await import("@/lib/telegram/webhook");
    await handleTelegramUpdate({ admin: db as any }, { update_id: 77001, message: { message_id: 1, chat: { id: 506, type: "private" }, text: "ใครลา" } } as any);
    // โค้ดพัง: ตาราง settings อ่านไม่ได้
    const broken: any = { ...db, from: (t: string) => (t === "people" ? db.from(t) : t === "notification_runs" ? db.from(t) : (() => { throw new Error("db down"); })()) };
    await handleTelegramUpdate({ admin: broken }, { update_id: 77002, message: { message_id: 2, chat: { id: 506, type: "private" }, text: "ใครลา" } } as any);
  } finally { f.restore(); }
  const sent = f.calls.filter((c: any) => c.url.endsWith("/sendMessage")).map((c: any) => String(c.body?.text));
  // the first try got a 502 (never reached Telegram); the retry delivered it
  assert.equal(sent.filter((x) => /ใครลา/.test(x)).length, 1, sent.join(" | "));
  assert.ok(sent.some((x) => /ระบบสะดุด/.test(x)), sent.join(" | "));
});

test("บันทึก/ยกเลิกลาของวันนี้หลังเลิกงาน: ไม่บอกว่าจะแจ้งพี่เอิร์ธ · ไม่ค้างไว้แจ้งพรุ่งนี้", async () => {
  const { leaveStep } = await import("@/lib/telegram/leave-flow");
  const { officeOpen } = await import("@/lib/notifications/office-hours");
  if (officeOpen()) return; // the after-hours path only (run time decides)
  const db = seed();
  const me = { id: KAE, displayName: "แข", telegramChatId: "506" } as any;
  const f = captureFetch();
  try {
    const r = await leaveStep(db as any, me, parseLeaveCb(leaveCb("ok", "me", today, today, "full"))!, today);
    assert.match(String(r.edit?.text), /วันนี้เลิกงานแล้ว/);
    const id = db.tables.settings.find((x: any) => x.key === "leaves").value[0].id;
    const d = await leaveStep(db as any, me, parseLeaveCb(`lv|del|${id}`)!, today);
    assert.doesNotMatch(String(d.edit?.text), /แจ้งพี่เอิร์ธ/);
  } finally { f.restore(); }
  assert.equal(db.tables.settings.find((x: any) => x.key === "leaves").value.length, 0);
});
