import type { ThreadSummary } from "@/lib/ai/summarize-thread";

type DeadlineType = NonNullable<ThreadSummary["deadline"]>["type"];
type InterviewType = ThreadSummary["interviews"][number]["type"];

/**
 * What a labelled thread should produce. Every field is optional: leave one
 * out and it isn't scored, so each case only asserts what its label is sure
 * about. `deadline` / `interview` use `null` for "must not be extracted".
 */
export type InboxExpect = {
  category?: ThreadSummary["category"][];
  possiblePhishing?: boolean;
  actionNeeded?: boolean;
  /** Case-insensitive substring of the extracted company. */
  company?: string;
  deadline?: null | { type?: DeadlineType[]; date?: string };
  /** type/date/time are checked against the earliest round; count, all. */
  interview?:
    | null
    | { type?: InterviewType[]; date?: string; hasTime?: boolean; count?: number };
};

export type FieldResult = {
  field: string;
  pass: boolean;
  expected: string;
  actual: string;
};

export type CaseResult = { id: string; fields: FieldResult[]; error?: string };

const day = (iso: string | undefined) => iso?.slice(0, 10) ?? "none";

export function scoreCase(
  expect: InboxExpect,
  actual: ThreadSummary,
): FieldResult[] {
  const out: FieldResult[] = [];
  const add = (field: string, pass: boolean, expected: string, got: string) =>
    out.push({ field, pass, expected, actual: got });

  if (expect.category) {
    add(
      "category",
      expect.category.includes(actual.category),
      expect.category.join("|"),
      actual.category,
    );
  }
  if (expect.possiblePhishing !== undefined) {
    add(
      "phishing",
      actual.possiblePhishing === expect.possiblePhishing,
      String(expect.possiblePhishing),
      String(actual.possiblePhishing),
    );
  }
  if (expect.actionNeeded !== undefined) {
    add(
      "actionNeeded",
      actual.actionNeeded === expect.actionNeeded,
      String(expect.actionNeeded),
      String(actual.actionNeeded),
    );
  }
  if (expect.company) {
    const got = actual.company ?? "none";
    add(
      "company",
      got.toLowerCase().includes(expect.company.toLowerCase()),
      expect.company,
      got,
    );
  }

  if (expect.deadline !== undefined) {
    const got = actual.deadline ?? null;
    const want = expect.deadline;
    add(
      "deadline.present",
      (want === null) === (got === null),
      want === null ? "none" : "extracted",
      got === null ? "none" : "extracted",
    );
    if (want?.type) {
      add(
        "deadline.type",
        got !== null && want.type.includes(got.type),
        want.type.join("|"),
        got?.type ?? "none",
      );
    }
    if (want?.date) {
      add("deadline.date", day(got?.dueAt) === want.date, want.date, day(got?.dueAt));
    }
  }

  if (expect.interview !== undefined) {
    const got =
      [...actual.interviews].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0] ??
      null;
    const want = expect.interview;
    add(
      "interview.present",
      (want === null) === (got === null),
      want === null ? "none" : "extracted",
      got === null ? "none" : "extracted",
    );
    if (want?.count) {
      add(
        "interview.count",
        actual.interviews.length === want.count,
        String(want.count),
        String(actual.interviews.length),
      );
    }
    if (want?.type) {
      add(
        "interview.type",
        got !== null && want.type.includes(got.type),
        want.type.join("|"),
        got?.type ?? "none",
      );
    }
    if (want?.date) {
      add(
        "interview.date",
        day(got?.scheduledAt) === want.date,
        want.date,
        day(got?.scheduledAt),
      );
    }
    if (want?.hasTime) {
      add(
        "interview.time",
        got !== null && /T\d{2}:\d{2}/.test(got.scheduledAt),
        "has a time",
        got?.scheduledAt ?? "none",
      );
    }
  }

  return out;
}

type Confusion = { tp: number; fp: number; fn: number; tn: number };

export type EvalSummary = {
  casesPassed: number;
  casesTotal: number;
  errors: number;
  byField: Record<string, { pass: number; total: number }>;
  /** "Positive" = the model flagged / extracted something. */
  confusion: { phishing: Confusion; deadline: Confusion; interview: Confusion };
};

const emptyConfusion = (): Confusion => ({ tp: 0, fp: 0, fn: 0, tn: 0 });

export function summarize(results: CaseResult[]): EvalSummary {
  const byField: EvalSummary["byField"] = {};
  const confusion = {
    phishing: emptyConfusion(),
    deadline: emptyConfusion(),
    interview: emptyConfusion(),
  };
  let casesPassed = 0;
  let errors = 0;

  for (const r of results) {
    if (r.error) {
      errors++;
      continue;
    }
    if (r.fields.every((f) => f.pass)) casesPassed++;
    for (const f of r.fields) {
      const slot = (byField[f.field] ??= { pass: 0, total: 0 });
      slot.total++;
      if (f.pass) slot.pass++;

      // Presence fields double as a confusion matrix: the expected side tells
      // us whether a positive was wanted, the pass flag whether we got it.
      const kind =
        f.field === "phishing"
          ? "phishing"
          : f.field === "deadline.present"
            ? "deadline"
            : f.field === "interview.present"
              ? "interview"
              : null;
      if (!kind) continue;
      const wantPositive =
        kind === "phishing" ? f.expected === "true" : f.expected !== "none";
      const c = confusion[kind];
      if (wantPositive) c[f.pass ? "tp" : "fn"]++;
      else c[f.pass ? "tn" : "fp"]++;
    }
  }

  return {
    casesPassed,
    casesTotal: results.length - errors,
    errors,
    byField,
    confusion,
  };
}
