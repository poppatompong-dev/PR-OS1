// ตั้งค่าแจ้งเตือนเองใน Telegram (9 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPrefs, isPrefsCommand, kindsFor, offKinds, prefsMessage, toggled, wants } from "@/lib/notifications/prefs";

const HEAD = "774174ff-e0cc-4bc5-922e-13fd1b05750d";
const EARTH = "00000000-0000-0000-0000-000000000502";
const NAT = "00000000-0000-0000-0000-000000000504";

test("ค่าเริ่มต้น: หัวหน้าฝ่ายได้แค่สรุป 08:00 + ด่วน · พี่เอิร์ธไม่ได้เรื่องบันเทิง · คนอื่นได้ทุกอย่าง", () => {
  const p = {};
  assert.equal(wants(p, HEAD, "brief"), true);
  assert.equal(wants(p, HEAD, "urgent"), true);
  assert.equal(wants(p, HEAD, "report"), false);
  assert.equal(wants(p, HEAD, "fun"), false);
  assert.equal(wants(p, EARTH, "fun"), false);
  assert.equal(wants(p, EARTH, "report"), true);
  assert.equal(wants(p, NAT, "daily"), true);
});

test("กดปิด/เปิด: ค่าที่ตั้งเองชนะค่าเริ่มต้น", () => {
  let p = toggled({}, HEAD, "report", true);
  assert.deepEqual(offKinds(p, HEAD), ["fun"]);
  p = toggled(p, HEAD, "fun", true);
  assert.deepEqual(offKinds(p, HEAD), []);
  p = toggled(p, NAT, "daily", false);
  assert.equal(wants(p, NAT, "daily"), false);
  assert.equal(wants(p, HEAD, "report"), true);
});

test("ผู้ใหญ่ไม่ได้เรื่องบันเทิงเด็ดขาด แม้มีค่าเปิดไว้ในระบบ (28 Dec 2026)", () => {
  for (const id of [HEAD, EARTH, "00000000-0000-0000-0000-000000000501"]) {
    assert.equal(wants({ [id]: [] }, id, "fun"), false);
    assert.equal(wants({ [id]: [] }, id, "urgent"), true);
    assert.equal(wants({ [id]: [] }, id, "daily"), true);
    assert.ok(!prefsMessage({ [id]: [] }, id, true).text.includes("คำขอลุค"));
  }
  assert.equal(wants({}, NAT, "fun"), true);
});

test("cleanPrefs ทิ้งค่าแปลกๆ", () => {
  assert.deepEqual(cleanPrefs({ a: ["fun", "x", "fun"], b: "no" }), { a: ["fun"] });
  assert.deepEqual(cleanPrefs(null), {});
  assert.deepEqual(cleanPrefs([1]), {});
});

test("ปุ่ม: น้องเห็นแค่สรุปเช้าของตัวเอง · หัวหน้า/แอดมินเห็นครบ · callback สั้นกว่า 64 ไบต์", () => {
  assert.deepEqual(kindsFor(false), ["daily"]);
  const m = prefsMessage({}, HEAD, true);
  assert.equal(m.buttons?.length, 4); // no fun switch for the heads (28 Dec 2026)
  for (const row of m.buttons ?? []) for (const b of row) assert.ok(Buffer.byteLength(String((b as { callback_data?: string }).callback_data)) <= 64);
  assert.match(m.text, /🔕 🕓 รายงาน 16:00/);
  assert.match(m.text, /✅ 🌅 สรุปงานทีม 08:00/);
  // the button for an OFF item turns it ON
  assert.equal((m.buttons?.find((r) => r[0].text.includes("รายงาน"))?.[0] as { callback_data?: string } | undefined)?.callback_data, "np|report|1");
});

test("คำสั่ง", () => {
  for (const t of ["ตั้งค่าแจ้งเตือน", "🔔 ตั้งค่าแจ้งเตือน", "ปิดแจ้งเตือน", "/notify", "แจ้งเตือน"]) assert.equal(isPrefsCommand(t), true, t);
  for (const t of ["แจ้งเตือนเยอะจัง", "งานวันนี้"]) assert.equal(isPrefsCommand(t), false, t);
});
