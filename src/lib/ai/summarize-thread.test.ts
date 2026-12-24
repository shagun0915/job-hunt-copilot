import { describe, expect, it } from "vitest";
import { schema } from "./summarize-thread";

const base = {
  summary: "Please confirm the schedule.",
  category: "interview_invite",
  actionNeeded: true,
  possiblePhishing: false,
};

describe("thread summary schema", () => {
  it("keeps the summary when a deadline has no date", () => {
    const out = schema.parse({
      ...base,
      deadline: { title: "Confirm", dueAt: null, type: "RESPOND_BY" },
    });
    expect(out.summary).toBe(base.summary);
    expect(out.deadline).toBeNull();
  });

  it("drops a round without a time and keeps the others", () => {
    const out = schema.parse({
      ...base,
      interviews: [
        { type: "TECHNICAL_PHONE", scheduledAt: null },
        { type: "Coding round", scheduledAt: "2027-01-25T10:00:00+05:30" },
      ],
    });
    expect(out.interviews.map((r) => r.type)).toEqual(["OTHER"]);
  });

  it("accepts an unknown category as other", () => {
    expect(schema.parse({ ...base, category: "reschedule" }).category).toBe("other");
  });
});
