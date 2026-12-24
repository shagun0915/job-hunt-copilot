import OpenAI from "openai";
import { aiErrorMessage } from "@/lib/openai";
import { prisma } from "@/lib/prisma";
import { dayInAppZone, parseModelDate } from "@/lib/utils";
import { aiConfigured } from "@/lib/env";
import { getThread, listJobThreadIds, type GmailThread } from "@/lib/gmail";
import { summarizeThread } from "@/lib/ai/summarize-thread";
import { disambiguateByRole } from "@/lib/application-match";
import { needsSummary } from "@/lib/thread-rules";
import { planInterviews } from "@/lib/interview-rounds";
import { byPriority } from "@/lib/thread-priority";

export type SyncResult = {
  error?: string;
  scanned?: number;
  created?: number;
  updated?: number;
  summarized?: number;
  deadlines?: number;
  interviews?: number;
  /** Threads still waiting for the model; the next sync retries them. */
  pending?: number;
  rateLimited?: boolean;
  /** Why the first failed summary failed, with its subject. */
  failure?: string;
};

/**
 * Try to attach a thread to an existing application by company-name match.
 * When a company has more than one tracked application (two Google roles,
 * say), pick the one whose role text actually matches the thread — never
 * just the most recently updated one. If the role text can't disambiguate
 * (tie, or no overlap), return null rather than guess: the thread stays
 * unlinked and the user resolves it from the dropdown on the thread page.
 */
async function guessApplication(
  companyGuess: string | null | undefined,
  roleGuess: string | null | undefined,
  subject: string | null,
  fromEmail: string | undefined,
): Promise<string | null> {
  const candidates: string[] = [];
  if (companyGuess) candidates.push(companyGuess.trim());
  const domain = fromEmail?.split("@")[1]?.split(".")[0];
  if (domain && domain.length > 2) candidates.push(domain);

  const signalText = [roleGuess, subject].filter(Boolean).join(" ");

  for (const c of candidates) {
    const apps = await prisma.application.findMany({
      where: { company: { name: { contains: c, mode: "insensitive" } } },
      orderBy: { updatedAt: "desc" },
      select: { id: true, role: true },
    });
    if (apps.length === 0) continue;
    return disambiguateByRole(apps, signalText);
  }
  return null;
}

// The function is killed at 60s. Everything, Gmail included, has to be done by
// SYNC_DEADLINE_MS, and one slow thread must not use up all of it.
const SYNC_DEADLINE_MS = 50_000;
const MAX_CALL_MS = 30_000;
const MIN_CALL_MS = 6_000;

async function persistThread(t: GmailThread) {
  const existing = await prisma.emailThread.findUnique({
    where: { gmailThreadId: t.id },
    include: { messages: { select: { gmailMsgId: true } } },
  });

  const thread = await prisma.emailThread.upsert({
    where: { gmailThreadId: t.id },
    create: {
      gmailThreadId: t.id,
      subject: t.subject,
      lastMessageAt: t.lastMessageAt,
    },
    update: { subject: t.subject, lastMessageAt: t.lastMessageAt },
  });

  const known = new Set(existing?.messages.map((m) => m.gmailMsgId) ?? []);
  const newMsgs = t.messages.filter((m) => !known.has(m.id));

  for (const m of newMsgs) {
    await prisma.emailMessage.create({
      data: {
        threadId: thread.id,
        gmailMsgId: m.id,
        direction: "INBOUND",
        fromEmail: m.from.email || null,
        fromName: m.from.name || null,
        toEmails: m.to,
        sentAt: m.date,
        snippet: m.snippet,
        bodyText: m.bodyText,
      },
    });
  }

  return {
    threadRowId: thread.id,
    isNew: !existing,
    hasNewMessages: newMsgs.length > 0,
    summarizedAt: existing?.summarizedAt ?? null,
    existingApplicationId: existing?.applicationId ?? null,
  };
}

/**
 * Pull recent job-search threads from Gmail, persist them, and (when AI is
 * configured) summarize new/changed threads, link them to applications, and
 * extract deadlines. Caller is responsible for auth and cache revalidation.
 */
export async function runInboxSync(maxThreads = 50): Promise<SyncResult> {
  const startedAt = Date.now();
  let ids: string[];
  try {
    ids = await listJobThreadIds(maxThreads);
  } catch (e) {
    return {
      error:
        e instanceof Error
          ? e.message
          : "Could not reach Gmail. Re-connect Google.",
    };
  }

  let created = 0;
  let updated = 0;
  let summarized = 0;
  let deadlines = 0;
  let interviews = 0;
  let pending = 0;
  let rateLimited = false;
  let failure: string | undefined;
  const today = dayInAppZone(new Date());

  // Fetch from Gmail a few at a time (it's I/O-bound); the DB writes and LLM
  // calls below stay sequential to respect rate limits.
  const FETCH_BATCH = 5;
  const threads: (GmailThread | null)[] = [];
  for (let i = 0; i < ids.length; i += FETCH_BATCH) {
    const batch = await Promise.all(
      ids.slice(i, i + FETCH_BATCH).map((id) => getThread(id).catch(() => null)),
    );
    threads.push(...batch);
  }

  // Store every thread before summarising any, so new mail shows up even when
  // the model is slow.
  const stored: (Awaited<ReturnType<typeof persistThread>> & { t: GmailThread })[] = [];
  for (const t of threads) {
    if (!t || t.messages.length === 0) continue;
    const row = await persistThread(t);
    if (row.isNew) created++;
    else if (row.hasNewMessages) updated++;
    stored.push({ ...row, t });
  }

  const tracked = await prisma.application.findMany({
    select: { company: { select: { name: true } } },
  });
  const queue = byPriority(
    stored.map((s) => ({ ...s, subject: s.t.subject, messages: s.t.messages })),
    tracked.map((a) => a.company.name),
  );

  for (const { t, threadRowId, summarizedAt, existingApplicationId } of queue) {
    if (!aiConfigured || !needsSummary(summarizedAt, t.lastMessageAt)) continue;
    // Anything skipped stays unsummarized, so the next sync picks it up. Once
    // the provider rate-limits, further calls only burn the time budget.
    const remaining = SYNC_DEADLINE_MS - (Date.now() - startedAt);
    if (rateLimited || remaining < MIN_CALL_MS) {
      pending++;
      continue;
    }
    const signal = AbortSignal.timeout(Math.min(remaining, MAX_CALL_MS));

    try {
      const { data } = await summarizeThread({
        subject: t.subject,
        today,
        signal,
        messages: t.messages.map((m) => ({
          // Name and address: the phishing check needs the sender's domain.
          from: m.from.name ? `${m.from.name} <${m.from.email}>` : m.from.email,
          date: m.date ? dayInAppZone(m.date) : "unknown",
          body: m.bodyText || m.snippet,
        })),
      });

      // A thread that's already linked keeps its link — whether that came
      // from a previous good guess or a manual correction — rather than
      // re-guessing (and possibly flipping) it on every new reply.
      const appId =
        existingApplicationId ??
        (await guessApplication(
          data.company,
          data.role,
          t.subject,
          t.messages[0]?.from.email,
        ));

      await prisma.emailThread.update({
        where: { id: threadRowId },
        data: {
          summary: data.summary,
          category: data.category,
          guessedCompany: data.company ?? null,
          guessedRole: data.role ?? null,
          actionNeeded: data.actionNeeded,
          actionNote: data.actionNote ?? null,
          possiblePhishing: data.possiblePhishing,
          phishingReason: data.phishingReason ?? null,
          summarizedAt: new Date(),
          applicationId: appId ?? undefined,
        },
      });
      summarized++;

      if (data.deadline) {
        const dueAt = parseModelDate(data.deadline.dueAt);
        if (dueAt) {
          // Not by title: the model can word it differently on a re-read.
          const dupe = await prisma.deadline.findFirst({
            where: {
              dueAt,
              source: `email:${t.id}`,
            },
          });
          if (!dupe) {
            await prisma.deadline.create({
              data: {
                applicationId: appId ?? undefined,
                title: data.deadline.title,
                type: data.deadline.type,
                dueAt,
                source: `email:${t.id}`,
                notes: `Auto-detected from email: ${t.subject ?? ""}`.trim(),
              },
            });
            deadlines++;
          }
        }
      }

      // Interview.applicationId is required, so only auto-create when the
      // thread actually resolved to one application (never guess here).
      const rounds = data.interviews.flatMap((r) => {
        const scheduledAt = parseModelDate(r.scheduledAt);
        if (!r.scheduledAt.includes("T") || !scheduledAt) {
          return [];
        }
        return [
          {
            type: r.type,
            scheduledAt,
            durationMin: r.durationMin ?? undefined,
            location: r.location ?? undefined,
            withNames: r.withNames ?? [],
          },
        ];
      });
      if (rounds.length && appId) {
        const source = `email:${t.id}`;
        const existing = await prisma.interview.findMany({
          where: { applicationId: appId },
          select: { id: true, scheduledAt: true, source: true },
        });
        const plan = planInterviews(existing, rounds, source);
        for (const round of plan.create) {
          await prisma.interview.create({
            data: { applicationId: appId, source, ...round },
          });
          interviews++;
        }
        for (const { id, round } of plan.update) {
          await prisma.interview.update({ where: { id }, data: round });
        }
      }
    } catch (e) {
      // The thread is already stored; needsSummary() retries it next time.
      pending++;
      if (e instanceof OpenAI.APIError && e.status === 429) rateLimited = true;
      const reason = signal.aborted ? "The AI did not answer in time." : aiErrorMessage(e);
      failure ??= `${t.subject ?? "(no subject)"}: ${reason}`;
      console.error("summarize failed", t.id, e);
    }
  }

  return {
    scanned: ids.length,
    created,
    updated,
    summarized,
    deadlines,
    interviews,
    pending,
    rateLimited,
    failure,
  };
}
