// ย้อนดูปีนี้ (23 Dec 2026).
//   npx -y tsx@4.19.2 --test tests/year-recap.unit.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { HEAD_THANKS, buildRecap, isRecapDay, recapDay, recapFrom, recapMoments, recapSlot, recapSpan, type RecapJob } from "@/lib/monitor/year-recap";

const job = (id: string, date: string, title = "ประชุมสภา", start = "09:00", place: string | null = "ห้องประชุม 1"): RecapJob => ({ id, date, title, start, place });

test("only the last working day of the year", () => {
  assert.equal(recapDay(2026), "2026-12-30"); // Wednesday
  assert.equal(recapDay(2028), "2028-12-29"); // 30 Dec is a Saturday
  assert.equal(isRecapDay("2026-12-29"), false);
  assert.equal(isRecapDay("2026-12-30"), true);
  assert.equal(isRecapDay("2026-12-31"), false);
});

test("slots", () => {
  assert.equal(recapSlot(9 * 60 + 14), null);
  assert.equal(recapSlot(9 * 60 + 15), 555);
  assert.equal(recapSlot(9 * 60 + 34), 555);
  assert.equal(recapSlot(9 * 60 + 35), null);
});

test("2026 starts when PR-OS did; later years on 1 Jan", () => {
  assert.equal(recapFrom(2026), "2026-10-11");
  assert.equal(recapFrom(2027), "2027-01-01");
  const r = buildRecap([job("a", "2026-10-10"), job("b", "2026-10-11"), job("c", "2026-12-30"), job("d", "2026-12-31")], ["a", "b", "b", "c", "d"], "2026-12-30");
  assert.equal(r.jobs, 2);
  assert.equal(r.slots, 3);
  assert.equal(r.partial, true);
  assert.equal(recapSpan(r), "11 ตุลาคม – 30 ธันวาคม 2569");
  assert.deepEqual(r.months, [{ label: "ต.ค.", jobs: 1 }, { label: "พ.ย.", jobs: 0 }, { label: "ธ.ค.", jobs: 1 }]);
  assert.equal(buildRecap([], [], "2027-12-30").partial, false);
});

test("tests, birthdays and welcomes are not work", () => {
  const r = buildRecap([job("a", "2026-11-02", "ทดสอบระบบ"), job("b", "2026-11-02", "วันเกิดทีม"), job("c", "2026-11-02", "ต้อนรับหัวหน้าย้ายมาใหม่"), job("d", "2026-11-02")], ["a", "b", "c", "d"], "2026-12-30");
  assert.equal(r.jobs, 1);
  assert.equal(r.slots, 1);
});

test("moments: counted right, zeros left out, no names", () => {
  const r = buildRecap(
    [job("a", "2026-11-07", "วิ่งมาราธอน", "05:30", "อุทยานสวรรค์"), job("b", "2026-11-07", "ลอยกระทง", "18:00", "อุทยาน สวรรค์"), job("c", "2026-11-09", "ถ่ายภาพ", "08:00", null)],
    [], "2026-12-30");
  assert.equal(r.weekend, 2);
  assert.equal(r.early, 1);
  assert.equal(r.evening, 1);
  assert.equal(r.places, 1);
  assert.equal(r.days, 2);
  assert.deepEqual(r.busiest, { date: "2026-11-07", jobs: 2 });
  assert.equal(r.kinds.length, 2); // "งานทั่วไป" is not a kind worth showing
  assert.equal(recapMoments(r).length, 4);
  assert.deepEqual(recapMoments(buildRecap([job("x", "2026-11-09")], [], "2026-12-30")), []);
});

test("the head's words are signed by a position, never a name", () => {
  assert.match(HEAD_THANKS.from, /^หัวหน้า/);
});
