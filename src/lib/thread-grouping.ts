/** Text before a "Re:", e.g. "[End of Shift] Thank you! Re: <original>". */
const REWRITTEN = /^(.*?\S)\s+re:\s+(.+)$/i;
const MARKERS = /^(\s*(re|fwd?):)+\s*/i;

const bare = (subject: string) => subject.replace(MARKERS, "").trim().toLowerCase();

type Threadish = { subject: string | null; senderDomains: string[] };

/**
 * Auto-replies rewrite the subject, so Gmail files them as new conversations.
 * Nest each under the thread it answers, matched on the original subject and a
 * shared sender domain. Display only: the stored threads are untouched.
 */
export function nestAutoReplies<T extends Threadish>(
  threads: T[],
): { thread: T; replies: T[] }[] {
  const originalOf = (t: T) => {
    const m = bare(t.subject ?? "").match(REWRITTEN);
    return m ? bare(m[2]) : null;
  };

  const rows = threads.map((thread) => ({ thread, replies: [] as T[] }));
  const nested = new Set<T>();
  for (const { thread } of rows) {
    const original = originalOf(thread);
    if (!original) continue;
    const parent = rows.find(
      (r) =>
        r.thread !== thread &&
        !originalOf(r.thread) &&
        bare(r.thread.subject ?? "") === original &&
        r.thread.senderDomains.some((d) => thread.senderDomains.includes(d)),
    );
    if (!parent) continue;
    parent.replies.push(thread);
    nested.add(thread);
  }
  return rows.filter((r) => !nested.has(r.thread));
}
