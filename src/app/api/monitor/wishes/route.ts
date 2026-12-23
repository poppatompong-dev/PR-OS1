import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";
import { loadWishWall } from "@/lib/telegram/wishes";

// Public (the TV has no account): nicknames and the wishes, only while the wall is open (23 Dec 2026).
export const dynamic = "force-dynamic";

export async function GET() {
  if (!isSupabaseConfigured()) return NextResponse.json({ count: 0, wishes: [] });
  try {
    return NextResponse.json(await loadWishWall(createAdminClient()), { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300" } });
  } catch {
    return NextResponse.json({ count: 0, wishes: [] }, { status: 503 });
  }
}
