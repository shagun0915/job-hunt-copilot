import { describe, expect, it } from "vitest";
import type { ThreadSummary } from "@/lib/ai/summarize-thread";
import { INBOX_CASES } from "./inbox-cases";
import { scoreCase, summarize, type CaseResult } from "./inbox-score";

const base: ThreadSummary = {
  summary: "s",
  category: "other",
  actionNeeded: false,
  possiblePhishing: false,
  interviews: [],
};

const failed = (fields: ReturnType<typeof scoreCase>) =>
  fields.filter((f) => !f.pass).map((f) => f.field);

describe("scoreCase", () => {
  it("passes only the fields the label asserts", () => {
    const fields = scoreCase({ possiblePhishing: false }, base);
    expect(fields.map((f) => f.field)).toEqual(["phishing"]);
    expect(failed(fields)).toEqual([]);
  });

  it("fails a missed phishing flag", () => {
    expect(failed(scoreCase({ possiblePhishing: true }, base))).toEqual(["phishing"]);
  });

  it("scores deadline presence, type and date (date prefix only)", () => {
    const actual: ThreadSummary = {
      ...base,
      deadline: { title: "OA", type: "OA", dueAt: "2026-11-17T23:59:00Z" },
    };
    expect(
      failed(scoreCase({ deadline: { type: ["OA"], date: "2026-11-17" } }, actual)),
    ).toEqual([]);
    expect(
      failed(scoreCase({ deadline: { type: ["TAKE_HOME"], date: "2026-11-18" } }, actual)),
    ).toEqual(["deadline.type", "deadline.date"]);
  });

  it("flags an invented interview when none was expected", () => {
    const actual: ThreadSummary = {
      ...base,
      interviews: [{ type: "OTHER", scheduledAt: "2026-11-11T09:00:00" }],
    };
    expect(failed(scoreCase({ interview: null }, actual))).toEqual(["interview.present"]);
  });

  it("requires a time component when hasTime is set", () => {
    const dateOnly: ThreadSummary = {
      ...base,
      interviews: [{ type: "ONSITE", scheduledAt: "2026-12-03" }],
    };
    expect(
      failed(scoreCase({ interview: { date: "2026-12-03", hasTime: true } }, dateOnly)),
    ).toEqual(["interview.time"]);
  });

  it("matches company by case-insensitive substring", () => {
    const actual: ThreadSummary = { ...base, company: "Northwind Labs Inc." };
    expect(failed(scoreCase({ company: "northwind" }, actual))).toEqual([]);
    expect(failed(scoreCase({ company: "acme" }, actual))).toEqual(["company"]);
  });
});

describe("summarize", () => {
  it("builds a confusion matrix and per-field totals, skipping errored cases", () => {
    const results: CaseResult[] = [
      { id: "a", fields: scoreCase({ possiblePhishing: true }, { ...base, possiblePhishing: true }) },
      { id: "b", fields: scoreCase({ possiblePhishing: true }, base) },
      { id: "c", fields: scoreCase({ possiblePhishing: false }, { ...base, possiblePhishing: true }) },
      { id: "d", fields: scoreCase({ possiblePhishing: false }, base) },
      { id: "e", fields: [], error: "429" },
    ];
    const s = summarize(results);
    expect(s.confusion.phishing).toEqual({ tp: 1, fn: 1, fp: 1, tn: 1 });
    expect(s.byField.phishing).toEqual({ pass: 2, total: 4 });
    expect(s.casesPassed).toBe(2);
    expect(s.casesTotal).toBe(4);
    expect(s.errors).toBe(1);
  });
});

describe("INBOX_CASES fixtures", () => {
  it("have unique ids and valid ISO dates in labels", () => {
    const ids = INBOX_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of INBOX_CASES) {
      for (const d of [
        c.expect.deadline?.date,
        c.expect.interview?.date,
      ]) {
        if (d) expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
      expect(c.messages.length).toBeGreaterThan(0);
    }
  });

  it("cover scams, legit lookalikes, and non-extractions", () => {
    const phishing = INBOX_CASES.filter((c) => c.expect.possiblePhishing === true);
    const legit = INBOX_CASES.filter((c) => c.expect.possiblePhishing === false);
    expect(phishing.length).toBeGreaterThanOrEqual(3);
    expect(legit.length).toBeGreaterThanOrEqual(10);
    expect(INBOX_CASES.some((c) => c.expect.interview === null)).toBe(true);
    expect(INBOX_CASES.some((c) => c.expect.interview && c.expect.interview.date)).toBe(true);
  });
});
