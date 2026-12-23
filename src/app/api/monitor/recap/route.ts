import { NextResponse } from "next/server";
import { todayInBangkok } from "@/lib/date";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";
import { buildRecap, recapFrom, SAMPLE_RECAP, type RecapJob } from "@/lib/monitor/year-recap";

// ย้อนดูปีนี้ for the TV. Public (the TV has no account): team totals only, no names or
// titles. The TV asks only on the recap day (or in a preview), so this costs almost nothing.
export const dynamic = "force-dynamic";

const PAGE = 1000;

/* eslint-disable @typescript-eslint/no-explicit-any */
async function all(q: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }>): Promise<any[]> {
  const out: any[] = [];
  for (let i = 0; ; i += PAGE) {
    const { data, error } = await q(i, i + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return out;
  }
}

export async function GET() {
  if (!isSupabaseConfigured()) return NextResponse.json(SAMPLE_RECAP);
  try {
    const admin = createAdminClient();
    const today = todayInBangkok();
    const from = recapFrom(Number(today.slice(0, 4)));
    const [events, slots] = await Promise.all([
      all((a, b) =>
        admin.from("events").select("id, title, screen_title, icon, event_date, start_time, location:locations(name)")
          .in("status", ["published", "completed"]).is("deleted_at", null).gte("event_date", from).lte("event_date", today).order("id").range(a, b)),
      all((a, b) =>
        admin.from("assignments").select("id, event_id, person:people(display_name), event:events!inner(event_date)")
          .eq("assignment_status", "assigned").is("unavailable_at", null).gte("event.event_date", from).lte("event.event_date", today).order("id").range(a, b)),
    ]);
    const jobs: RecapJob[] = events.map((e) => ({
      id: e.id, title: e.title ?? "", screenTitle: e.screen_title, icon: e.icon, date: e.event_date,
      start: String(e.start_time ?? "").slice(0, 5), place: (Array.isArray(e.location) ? e.location[0] : e.location)?.name ?? null,
    }));
    const real = slots.filter((s) => !String((Array.isArray(s.person) ? s.person[0] : s.person)?.display_name ?? "").startsWith("[ทดสอบ]"));
    return NextResponse.json(buildRecap(jobs, real.map((s) => s.event_id), today), {
      headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" },
    });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
