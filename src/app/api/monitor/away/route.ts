import { NextResponse } from "next/server";
import { todayInBangkok } from "@/lib/date";
import { createAdminClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { leaveOn, loadLeaves } from "@/lib/leaves";

// Public (the TV has no account): who is away today and which half — ids only (9 Dec 2026).
export const dynamic = "force-dynamic";

export async function GET() {
  const today = todayInBangkok();
  if (!isSupabaseConfigured()) return NextResponse.json({ today, away: [] });
  try {
    const leaves = await loadLeaves(createAdminClient());
    const ids = [...new Set(leaves.filter((l) => l.from <= today && today <= l.to).map((l) => l.personId))];
    const away = ids.map((id) => ({ id, part: leaveOn(leaves, id, today)!.part }));
    return NextResponse.json({ today, away }, { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300" } });
  } catch {
    return NextResponse.json({ today, away: [] }, { status: 503 });
  }
}
