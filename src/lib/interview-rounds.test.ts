import { describe, expect, it } from "vitest";
import { planInterviews } from "./interview-rounds";

const at = (s: string) => ({ scheduledAt: new Date(s) });
const stored = (id: string, s: string, source: string | null) => ({ id, source, ...at(s) });
const SRC = "email:t1";

describe("planInterviews", () => {
  const r1 = at("2027-01-25T04:30:00Z");
  const r2 = at("2027-01-25T05:30:00Z");

  it("creates every round from a multi-round email", () => {
    expect(planInterviews([], [r2, r1], SRC)).toEqual({ create: [r1, r2], update: [] });
  });

  it("changes nothing on a second read", () => {
    const existing = [stored("a", "2027-01-25T04:30:00Z", SRC), stored("b", "2027-01-25T05:30:00Z", SRC)];
    expect(planInterviews(existing, [r1, r2], SRC)).toEqual({ create: [], update: [] });
  });

  it("moves rescheduled rounds in place", () => {
    const existing = [stored("a", "2027-01-18T04:30:00Z", SRC)];
    expect(planInterviews(existing, [r1, r2], SRC)).toEqual({
      create: [r2],
      update: [{ id: "a", round: r1 }],
    });
  });

  it("does not double a day the user filled in by hand", () => {
    const existing = [stored("m", "2027-01-25T10:00:00Z", null)];
    expect(planInterviews(existing, [r1, r2], SRC)).toEqual({ create: [], update: [] });
  });
});
