type Threadish = {
  subject: string | null;
  messages: { from: { name: string; email: string } }[];
};

const JOB_SUBJECT =
  /\b(interviews?|assessment|coding challenge|take[- ]home|application|candidacy|next steps|phone screen|offer letter)\b/i;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The model can't get through every thread in one sync (time limit, daily
 * quota), so spend it where it counts: threads from or about a tracked company,
 * then ones whose subject reads like a job step, then the rest. Order within a
 * group is unchanged.
 */
export function byPriority<T extends Threadish>(threads: T[], companies: string[]): T[] {
  const tracked = companies
    .map((c) => c.trim().toLowerCase())
    .filter((c) => c.length > 1)
    .map((c) => ({
      domain: c.replace(/[^a-z0-9]/g, ""),
      word: new RegExp(`(^|[^a-z0-9])${escape(c)}($|[^a-z0-9])`, "i"),
    }));

  const rank = (t: T) => {
    const about = tracked.some(
      (c) =>
        c.word.test(t.subject ?? "") ||
        t.messages.some(
          (m) =>
            c.word.test(m.from.name) ||
            m.from.email.toLowerCase().split("@")[1]?.split(".").includes(c.domain),
        ),
    );
    if (about) return 0;
    return JOB_SUBJECT.test(t.subject ?? "") ? 1 : 2;
  };

  return threads
    .map((t) => ({ t, r: rank(t) }))
    .sort((a, b) => a.r - b.r)
    .map((x) => x.t);
}
