import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import {
  createApplicationFromThread,
  linkThreadToApplication,
} from "@/lib/actions/inbox";
import { ALL_STATUSES, STATUS_META } from "@/lib/status";
import { fmtDateTime } from "@/lib/utils";

export default async function ThreadDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const thread = await prisma.emailThread.findUnique({
    where: { id },
    include: {
      messages: { orderBy: { sentAt: "asc" } },
      application: { include: { company: true } },
    },
  });
  if (!thread) notFound();

  const apps = await prisma.application.findMany({
    include: { company: true },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <div>
      <div className="mb-4 text-sm text-muted">
        <Link href="/inbox" className="hover:underline">
          Inbox
        </Link>{" "}
        / thread
      </div>
      <PageHeader title={thread.subject ?? "(no subject)"} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {thread.messages.map((m) => (
            <Card key={m.id}>
              <CardBody>
                <div className="mb-2 flex items-center justify-between text-xs text-muted">
                  <span>
                    <strong className="text-foreground">
                      {m.fromName || m.fromEmail}
                    </strong>{" "}
                    {m.fromName && m.fromEmail ? `<${m.fromEmail}>` : ""}
                  </span>
                  <span>{fmtDateTime(m.sentAt)}</span>
                </div>
                <pre className="whitespace-pre-wrap break-words font-sans text-sm">
                  {m.bodyText || m.snippet}
                </pre>
              </CardBody>
            </Card>
          ))}
        </div>

        <div className="space-y-4">
          <Card>
            <CardBody>
              <h2 className="mb-2 text-sm font-semibold">Copilot summary</h2>
              {thread.summary ? (
                <>
                  <p className="text-sm text-muted">{thread.summary}</p>
                  {thread.category && (
                    <p className="mt-2 text-xs text-muted">
                      Category: {thread.category.replace("_", " ")}
                    </p>
                  )}
                  {thread.possiblePhishing ? (
                    <div className="mt-2 rounded-lg bg-rose-100 px-2 py-1.5 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                      <p className="flex items-center gap-1.5 font-medium">
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        Possible phishing
                      </p>
                      {thread.actionNote && (
                        <p className="mt-1">This email asks: {thread.actionNote}</p>
                      )}
                      {thread.phishingReason && (
                        <p className="mt-1 text-xs text-rose-700/80 dark:text-rose-400/80">
                          {thread.phishingReason} — verify independently
                          (e.g. log into the company&apos;s known site
                          directly) before clicking any link or sharing
                          personal info.
                        </p>
                      )}
                    </div>
                  ) : (
                    thread.actionNeeded &&
                    thread.actionNote && (
                      <p className="mt-2 rounded-lg bg-amber-100 px-2 py-1.5 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                        → {thread.actionNote}
                      </p>
                    )
                  )}
                </>
              ) : (
                <p className="text-sm text-muted">
                  Not summarized. Run a sync with OPENAI_API_KEY set.
                </p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <h2 className="mb-2 text-sm font-semibold">Linked application</h2>

              {thread.application ? (
                <>
                  <Link
                    href={`/applications/${thread.application.id}`}
                    className="text-sm font-medium text-primary hover:underline dark:text-indigo-300"
                  >
                    {thread.application.company.name} · {thread.application.role} →
                  </Link>
                  <form
                    key={thread.applicationId}
                    action={linkThreadToApplication}
                    className="mt-3 flex items-center gap-2"
                  >
                    <input type="hidden" name="threadId" value={thread.id} />
                    <select
                      name="applicationId"
                      defaultValue={thread.applicationId ?? ""}
                      className="h-8 flex-1 rounded-lg border border-border bg-surface px-2 text-xs"
                    >
                      <option value="">— unlink —</option>
                      {apps.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.company.name} · {a.role}
                        </option>
                      ))}
                    </select>
                    <SubmitButton size="sm" variant="ghost" pendingText="…">
                      Change
                    </SubmitButton>
                  </form>
                </>
              ) : (
                <>
                  {apps.length > 0 && (
                    <form
                      action={linkThreadToApplication}
                      className="mb-3 space-y-2"
                    >
                      <input type="hidden" name="threadId" value={thread.id} />
                      <select
                        name="applicationId"
                        defaultValue=""
                        className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm"
                      >
                        <option value="">Link to an existing one…</option>
                        {apps.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.company.name} · {a.role}
                          </option>
                        ))}
                      </select>
                      <SubmitButton size="sm" variant="secondary" pendingText="…">
                        Link
                      </SubmitButton>
                    </form>
                  )}

                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                    or create one from this email
                  </p>
                  <form
                    action={createApplicationFromThread}
                    className="space-y-2"
                  >
                    <input type="hidden" name="threadId" value={thread.id} />
                    <input
                      name="company"
                      required
                      defaultValue={thread.guessedCompany ?? ""}
                      placeholder="Company"
                      className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm"
                    />
                    <input
                      name="role"
                      required
                      defaultValue={thread.guessedRole ?? ""}
                      placeholder="Role"
                      className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm"
                    />
                    <select
                      name="status"
                      defaultValue="APPLIED"
                      className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm"
                    >
                      {ALL_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_META[s].label}
                        </option>
                      ))}
                    </select>
                    <SubmitButton size="sm" pendingText="Creating…">
                      Create &amp; link
                    </SubmitButton>
                  </form>
                </>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
