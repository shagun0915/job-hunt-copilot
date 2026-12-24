import { dayInAppZone } from "@/lib/utils";

export type Round = { scheduledAt: Date };
type Existing = { id: string; scheduledAt: Date | null; source: string | null };

const day = dayInAppZone;

/**
 * Match the rounds read from one email thread against what's already stored.
 * A round the thread created earlier is updated (a reschedule), new ones are
 * created, and nothing is ever deleted: a leftover may hold prep notes. Days
 * with a hand-added interview are skipped, so manual entries aren't doubled.
 */
export function planInterviews<T extends Round>(
  existing: Existing[],
  incoming: T[],
  source: string,
): { create: T[]; update: { id: string; round: T }[] } {
  const manualDays = new Set(
    existing
      .filter((e) => !e.source?.startsWith("email:") && e.scheduledAt)
      .map((e) => day(e.scheduledAt!)),
  );
  const mine = existing
    .filter((e) => e.source === source)
    .sort((a, b) => Number(a.scheduledAt) - Number(b.scheduledAt));
  const rounds = [...incoming].sort((a, b) => Number(a.scheduledAt) - Number(b.scheduledAt));

  // Rounds already stored at the same time need no change.
  const free = [...mine];
  const moved = rounds.filter((r) => {
    const i = free.findIndex((e) => e.scheduledAt?.getTime() === r.scheduledAt.getTime());
    if (i >= 0) free.splice(i, 1);
    return i < 0;
  });

  const create: T[] = [];
  const update: { id: string; round: T }[] = [];
  for (const round of moved) {
    if (manualDays.has(day(round.scheduledAt))) continue;
    const target = free.shift();
    if (target) update.push({ id: target.id, round });
    else create.push(round);
  }
  return { create, update };
}
