import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";
import { loadShownSlips } from "@/lib/telegram/fortune";
import { loadWishWall } from "@/lib/telegram/wishes";

// Public (the TV has no account): nicknames and the wishes, only while the wall is open (23 Dec 2026).
// The เซียมซี slips people chose to show ride along (29 Dec 2026), so the TV asks once for both.
export const dynamic = "force-dynamic";

export async function GET() {
  if (!isSupabaseConfigured()) return NextResponse.json({ count: 0, wishes: [] });
  try {
    const admin = createAdminClient();
    const [wall, slips] = await Promise.all([loadWishWall(admin), loadShownSlips(admin).catch(() => [])]);
    return NextResponse.json({ ...wall, slips }, { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300" } });
  } catch {
    return NextResponse.json({ count: 0, wishes: [] }, { status: 503 });
  }
}
