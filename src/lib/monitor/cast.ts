// ตัวการ์ตูนเต็มตัวบนทีวี (แบบ M, 4 Nov 2026): sprites made in Blender from each
// person's own avatar (head cut out) — public/cast/<personId>/<pose>.webp.
// Add a person: render their 8 poses with the same pipeline, then list them here.

import { festivalFor, isFestivalKey, type FestivalKey } from "./festivals";
import { bangkokNow } from "./thai-time";

export const CAST_POSES = ["stand", "walkA", "walkB", "runA", "runB", "wave", "up", "sit"] as const;
export type CastPose = (typeof CAST_POSES)[number];

export const CAST_IDS: string[] = [
  "00000000-0000-0000-0000-000000000501", // พี่ไป๋
  "00000000-0000-0000-0000-000000000502", // พี่เอิร์ธ
  "00000000-0000-0000-0000-000000000503", // กุ๊ก
  "00000000-0000-0000-0000-000000000504", // นัท
  "00000000-0000-0000-0000-000000000505", // แป้ง
  "00000000-0000-0000-0000-000000000506", // แข
  "dd5a7eb4-d62a-45bc-b11b-33dae93d6b49", // ภัส
  "1b378ad3-73a3-461c-985e-b1d52189dbee", // พี่เอ๋
  "774174ff-e0cc-4bc5-922e-13fd1b05750d", // คุณสมัชชา (หัวหน้าฝ่ายฯ) — ผู้กำกับกองถ่าย, 12 Nov 2026: team body + drawn head (scripts/looks/director.py)
];

/** Festivals the team dresses up for, and who has an outfit there. */
const OUTFITS: Partial<Record<FestivalKey, { dir: string; ids: Set<string> }>> = {
  // scripts/looks/xmas_team.py. แข is not here: the look she chose on 27 Nov (public/cast) is already a Christmas one.
  xmas: { dir: "/cast-xmas-v2", ids: new Set(CAST_IDS.filter((id) => id !== "00000000-0000-0000-0000-000000000506")) },
  // scripts/looks/newyear_team.py, 28 Dec 2026: all nine.
  newyear: { dir: "/cast-newyear", ids: new Set(CAST_IDS) },
};

/** Someone's own pick in place of the festival outfit. A new folder, because the TV keeps old art for days. */
const OWN_OUTFIT: Partial<Record<FestivalKey, Record<string, string>>> = {
  // scripts/looks/pat_red.py: ภัส asked for a red skirt and a red hair bow (23 Dec 2026).
  newyear: { "dd5a7eb4-d62a-45bc-b11b-33dae93d6b49": "/cast-newyear-v2" },
};

/** The folder with this person's frames today. Festival outfits go on and come off with the
 *  theme, so nobody's own look is overwritten. /tv?fest=xmas or ?fest=newyear previews them. */
export function castDir(id: string, search = typeof window === "undefined" ? "" : window.location.search): string {
  const asked = new URLSearchParams(search).get("fest") ?? undefined;
  const fest = isFestivalKey(asked) ? asked : festivalFor(bangkokNow().iso)?.key;
  const outfit = fest ? OUTFITS[fest] : undefined;
  const own = fest ? OWN_OUTFIT[fest]?.[id] : undefined;
  if (own) return `${own}/${id}`;
  return outfit?.ids.has(id) ? `${outfit.dir}/${id}` : `/cast/${id}`;
}

/** pose may carry a mood: "stand-shock", "runA-cry"… */
export const castUrl = (id: string, pose: CastPose | `${CastPose}-${string}`) => `${castDir(id)}/${pose}.webp`;

/** Slower leg swaps for someone who asked (แข, 12 Nov 2026: "วิ่งช้า ๆ หน่อยค่ะ"): × the cycle time. */
export const STEP_SLOW: Readonly<Record<string, number>> = { "00000000-0000-0000-0000-000000000506": 1.7 };
export const stepTime = (id: string | undefined, sec: number) => sec * ((id && STEP_SLOW[id]) || 1);
