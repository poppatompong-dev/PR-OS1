// Server-only: who is away soon, for the schedule page and the TV (9 Dec 2026).
import { addDays, todayInBangkok } from "@/lib/date";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";
import { nickname } from "@/lib/monitor/nicknames";
import { leavesBetween, loadLeaves, rangeLabel, type Leave } from "@/lib/leaves";

export type AwayItem = { personId: string; name: string; from: string; to: string; part: Leave["part"]; label: string };

export async function upcomingAway(days = 14, today = todayInBangkok()): Promise<AwayItem[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const admin = createAdminClient();
    const leaves = leavesBetween(await loadLeaves(admin), today, addDays(today, days - 1));
    if (!leaves.length) return [];
    const { data } = await admin.from("people").select("id, display_name").in("id", [...new Set(leaves.map((l) => l.personId))]);
    const names = new Map(((data ?? []) as Array<{ id: string; display_name: string }>).map((p) => [p.id, p.display_name]));
    return leaves.map((l) => ({ personId: l.personId, name: nickname(l.personId, names.get(l.personId) ?? ""), from: l.from, to: l.to, part: l.part, label: rangeLabel(l) }));
  } catch {
    return [];
  }
}
