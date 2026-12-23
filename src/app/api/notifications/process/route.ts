// Endpoint for an external scheduler (pg_cron + pg_net, or any cron caller)
// to trigger notification delivery. Not session-gated — see
// src/lib/supabase/middleware.ts PUBLIC_PREFIXES — protected instead by a
// shared secret header so only the configured caller can invoke it.

import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { processDueNotifications } from "@/lib/notifications/queue";
import { announceBadges } from "@/lib/monitor/badge-awards";
import { createAdminClient } from "@/lib/supabase/server";
import { todayInBangkok } from "@/lib/date";
import { releaseHeldQuestions } from "@/lib/telegram/questions";
import { sendContestReport } from "@/lib/monitor/contest-report";
import { runHeadDuties } from "@/lib/notifications/head-brief";
import { runLeaveNotices } from "@/lib/telegram/leave-flow";
import { runFestiveNotes } from "@/lib/notifications/festive";
import { runWishInvites } from "@/lib/telegram/wishes";

// One run can push the 07:00 summaries one by one; give it room (Vercel Hobby allows up to 60 s).
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const provided = request.headers.get("x-notifications-secret");
  if (!env.notificationsCronSecret || provided !== env.notificationsCronSecret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const summary = await processDueNotifications();
    // Badge news rides along, once an hour; it never blocks the real notices.
    const badges = await announceBadges(createAdminClient(), todayInBangkok()).catch(() => 0);
    // Held team questions nobody answered in time go on to the admins (12 Nov 2026).
    const released = await releaseHeldQuestions(createAdminClient()).catch(() => 0);
    // ประกวดมุก: once the window closes, the judges get the numbered list (13 Nov 2026).
    const contest = await sendContestReport(createAdminClient()).catch(() => 0);
    // หัวหน้าฝ่าย: 07:30 สรุปภาพรวม + เตือนงานใกล้ถึงที่ยังไม่มีใครรับทราบ (17 Nov 2026).
    const head = await runHeadDuties(createAdminClient()).catch(() => ({ brief: 0, nobody: 0 }));
    // วันลา: แจ้งพี่เอิร์ธที่ค้างไว้นอกเวลาราชการ (9 Dec 2026).
    const leaves = await runLeaveNotices(createAdminClient()).catch(() => 0);
    // ข้อความเทศกาล: ขอบคุณตอนปิดงาน + ส่งท้ายปี, by date (22 Dec 2026).
    const festive = await runFestiveNotes(createAdminClient()).catch(() => 0);
    // กำแพงคำอวยพรปีใหม่: one invitation per person before it opens (23 Dec 2026).
    const wishes = await runWishInvites(createAdminClient()).catch(() => 0);
    return NextResponse.json({ ok: true, ...summary, badges, released, contest, head, leaves, festive, wishes });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "unknown error" },
      { status: 500 },
    );
  }
}
