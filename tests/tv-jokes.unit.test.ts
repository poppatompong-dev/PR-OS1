import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanJoke, loadApprovedJokes, parseJokeCommand, splitJoke } from "../src/lib/tv-jokes";

test("มุก command: with text, alone, and not a command", () => {
  assert.equal(parseJokeCommand("มุก ประชุมสั้น ๆ | 2 ชั่วโมง"), "ประชุมสั้น ๆ | 2 ชั่วโมง");
  assert.equal(parseJokeCommand("มุก: ทดสอบ"), "ทดสอบ");
  assert.equal(parseJokeCommand("ส่งมุก"), "");
  assert.equal(parseJokeCommand("/joke"), "");
  assert.equal(parseJokeCommand("มุกดา ไปไหน"), null);
  assert.equal(parseJokeCommand("งานวันนี้"), null);
});

test("joke: tidy, length cap, no links, setup | punchline", () => {
  assert.equal(cleanJoke("a").ok, false);
  assert.equal(cleanJoke("x".repeat(200)).ok, false);
  assert.equal(cleanJoke("ดู https://x.co").ok, false);
  const c = cleanJoke("  ทำไม  Wi-Fi เร็ว \n เร็วที่จะหลุด ");
  assert.ok(c.ok);
  assert.deepEqual(splitJoke(c.ok ? c.text : ""), { setup: "ทำไม Wi-Fi เร็ว", punch: "เร็วที่จะหลุด" });
  assert.deepEqual(splitJoke("มุกเดียวจบ"), { setup: "", punch: "มุกเดียวจบ" });
  assert.deepEqual(
    splitJoke("ตัวละครยืนคุยกัน คำถาม : จุดแข็งของคุณคืออะไร คำตอบ : คอ บ่า ไหล่ คำถาม : แล้วจุดอ่อน คำตอบ : ปัญญา.. อิอิ"),
    { setup: "จุดแข็งของคุณคืออะไร → คอ บ่า ไหล่ แล้วจุดอ่อน", punch: "ปัญญา.. อิอิ" },
  );
});

test("question … answer without | splits at ? or dots (12 Nov 2026)", () => {
  assert.deepEqual(splitJoke("เงินสกุลอะไรน่ากลัวที่สุด...เงินบาด(แก๋ว)"), { setup: "เงินสกุลอะไรน่ากลัวที่สุด", punch: "เงินบาด(แก๋ว)" });
  assert.deepEqual(splitJoke("ทำไมลูกถึงปาบอลใส่แม่? .....เพราะแม่เป็นห่วง"), { setup: "ทำไมลูกถึงปาบอลใส่แม่?", punch: "เพราะแม่เป็นห่วง" });
  assert.deepEqual(splitJoke("ประชุมสั้นๆ 5 นาที"), { setup: "", punch: "ประชุมสั้นๆ 5 นาที" });
});

test("มุกหมดอายุ 30 วันนับจากวันที่ส่ง (28 Dec 2026): มุกเดือน พ.ย. ลงจอ มุกใหม่ยังขึ้น", async () => {
  type Row = Record<string, unknown>;
  const rows: Row[] = [
    { id: "old", entity_id: "p", action: "tv_joke", changed_at: "2026-11-17T06:56:26.000Z", new_values: { text: "เก่า | ลงจอ" } },
    { id: "new", entity_id: "p", action: "tv_joke", changed_at: "2026-12-20T03:00:00.000Z", new_values: { text: "ใหม่ | ขึ้นจอ" } },
    // approved late: age still counts from the day it was sent
    { id: "k1", entity_id: "old", action: "tv_joke_ok", changed_at: "2026-12-10T03:00:00.000Z" },
    { id: "k2", entity_id: "new", action: "tv_joke_ok", changed_at: "2026-12-20T04:00:00.000Z" },
  ];
  const from = (table: string) => {
    let out = table === "audit_logs" ? rows : [];
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q,
      eq: (c: string, v: unknown) => { out = out.filter((r) => r[c] === v); return q; },
      in: (c: string, v: unknown[]) => { out = out.filter((r) => v.includes(r[c])); return q; },
      gte: (c: string, v: string) => { out = out.filter((r) => String(r[c]) >= v); return q; },
      then: (ok: (x: unknown) => unknown) => Promise.resolve({ data: out, error: null }).then(ok),
    };
    return q;
  };
  const got = await loadApprovedJokes({ from } as never, new Date("2026-12-28T03:00:00Z"));
  assert.deepEqual(got.map((j) => j.id), ["new"]);
});
