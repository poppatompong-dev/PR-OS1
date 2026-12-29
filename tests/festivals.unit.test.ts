// TV festival themes (owner, 3 Nov 2026).
//   npx -y tsx@4.19.2 --test tests/festivals.unit.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { castUrl, castDir, CAST_IDS, CAST_POSES } from "@/lib/monitor/cast";
import { existsSync } from "node:fs";
import { childrensDay, festivalFor, isFestivalKey, previewFestival } from "@/lib/monitor/festivals";

test("windows by date", () => {
  assert.equal(festivalFor("2026-11-01"), null);
  assert.equal(festivalFor("2026-11-17")?.key, "loy");
  assert.equal(festivalFor("2026-11-24")?.key, "loy");
  assert.equal(festivalFor("2026-11-25"), null);
  assert.equal(festivalFor("2026-12-05")?.key, "father");
  assert.equal(festivalFor("2026-12-31")?.chip, "🎆 สวัสดีปีใหม่ 2570");
  assert.equal(festivalFor("2027-01-02")?.chip, "🎆 สวัสดีปีใหม่ 2570");
  assert.equal(festivalFor("2027-01-09")?.key, "child");
  assert.equal(festivalFor("2027-01-04")?.key, "child");
  assert.equal(festivalFor("2027-02-08")?.key, "cny");
  assert.equal(festivalFor("2027-04-13")?.key, "songkran");
  assert.equal(festivalFor("2027-08-12")?.key, "mother");
  assert.equal(festivalFor("bad"), null);
});

test("children's day = second Saturday of January", () => {
  assert.equal(childrensDay(2027), "2027-01-09");
  assert.equal(childrensDay(2028), "2028-01-08");
});

test("preview keys", () => {
  assert.equal(isFestivalKey("loy"), true);
  assert.equal(isFestivalKey("x"), false);
  assert.equal(previewFestival("cny").key, "cny");
});

test("ลอยกระทง countdown: 3–16 Nov, moon grows", () => {
  assert.equal(festivalFor("2026-11-02"), null);
  const a = festivalFor("2026-11-03");
  assert.equal(a?.key, "loycd");
  assert.equal(a?.daysLeft, 21);
  assert.equal(a?.chip, "🌙 อีก 21 วัน ลอยกระทง (24 พ.ย.)");
  assert.equal(festivalFor("2026-11-16")?.daysLeft, 8);
  assert.equal(festivalFor("2026-11-17")?.key, "loy");
});

test("คริสต์มาส 19–25 Dec, then ปีใหม่", () => {
  assert.equal(festivalFor("2026-12-18"), null);
  assert.equal(festivalFor("2026-12-19")?.key, "xmas");
  assert.equal(festivalFor("2026-12-25")?.key, "xmas");
  assert.equal(festivalFor("2026-12-26")?.key, "newyear");
  assert.equal(previewFestival("xmas").key, "xmas");
  assert.equal(festivalFor("2027-01-03")?.key, "newyear");
  assert.equal(festivalFor("2027-01-04")?.key, "child");
});

test("festival outfits: every frame exists; other festivals keep each person's own look", () => {
  const MOODS = ["", "-angry", "-shout", "-sad", "-cry", "-shock"];
  for (const id of CAST_IDS) {
    assert.equal(castDir(id, "?fest=child"), `/cast/${id}`);
    assert.equal(castDir(id, "?fest=newyear"), `/cast-newyear${id.startsWith("dd5a7eb4") ? "-v2" : ""}/${id}`);
    for (const dir of [castDir(id, "?fest=xmas"), castDir(id, "?fest=newyear")]) for (const p of CAST_POSES) for (const m of p === "sit" ? [""] : MOODS) assert.ok(existsSync(`public${dir}/${p}${m}.webp`), `${dir}/${p}${m}`);
  }
  assert.match(castUrl(CAST_IDS[0], "sit"), /\/sit\.webp$/);
});
