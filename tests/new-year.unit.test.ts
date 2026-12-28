// จอ Happy New Year เต็มรูปแบบ (28 Dec 2026).

import { test } from "node:test";
import assert from "node:assert/strict";
import { countdownText, daysToNewYear, greetYear, nyCards, nyCrew, nyEveryMin, nyIndex, nyTicker, offJoined, offStage, offText } from "../src/lib/monitor/new-year";


test("greets the coming year in December and the new one in January", () => {
  assert.equal(greetYear("2026-12-28"), 2570);
  assert.equal(greetYear("2027-01-02"), 2570);
});

test("counts the days down and stops on 1 Jan", () => {
  assert.equal(daysToNewYear("2026-12-28"), 4);
  assert.equal(countdownText("2026-12-28"), "อีก 4 วัน");
  assert.equal(countdownText("2026-12-31"), "พรุ่งนี้");
  assert.equal(countdownText("2027-01-01"), "");
});

test("has no countdown left in the words after New Year's Eve", () => {
  for (const iso of ["2027-01-01", "2027-01-03"]) {
    const words = [...nyCards(iso).flatMap((c) => [c.kick, c.big, c.sub]), ...nyTicker(iso)].join(" ");
    assert.doesNotMatch(words, /อีก|พรุ่งนี้|นับถอยหลัง/);
  }
});

test("comes half as often once the wish wall is up", () => {
  assert.equal(nyEveryMin("2026-12-29"), 10);
  assert.equal(nyEveryMin("2026-12-30"), 20);
  assert.equal(nyEveryMin("2027-01-03"), 20);
});

test("goes through every card, and everyone gets the same number of turns", () => {
  assert.equal(new Set([0, 1, 2, 3].map((k) => nyIndex(k * 600_000, 10, 4))).size, 4);
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
  const seen = Array.from({ length: 9 }, (_, t) => nyCrew(ids, t, 4)).flat();
  for (const id of ids) assert.equal(seen.filter((x) => x === id).length, 4);
});

test("last working day: the header counts down to 16:30, other days it does not", () => {
  assert.equal(offText("2026-12-30", 13 * 60 + 18), "เลิกงานใน 3 ชม. 12 นาที");
  assert.equal(offText("2026-12-30", 14 * 60 + 30), "เลิกงานใน 2 ชม.");
  assert.equal(offText("2026-12-30", 16 * 60 + 29), "เลิกงานใน 1 นาที");
  assert.equal(offText("2026-12-30", 16 * 60 + 30), "หยุดปีใหม่แล้ว!");
  assert.equal(offText("2026-12-30", 7 * 60), null);
  assert.equal(offText("2026-12-29", 13 * 60), null);
  assert.equal(offText("2026-12-31", 13 * 60), null);
});

test("the last minute: holds the screen first, counts, then the party ends by itself", () => {
  const at = (s: number) => offStage(s * 1000);
  assert.deepEqual([121, 120, 61, 60, 1, 0, -44, -45].map(at), ["idle", "hold", "hold", "count", "count", "party", "party", "over"]);
});

test("the team joins one by one and is complete for the last ten seconds", () => {
  assert.equal(offJoined(60, 9), 1);
  assert.equal(offJoined(35, 9), 5);
  assert.equal(offJoined(10, 9), 9);
  assert.equal(offJoined(0, 9), 9);
});
