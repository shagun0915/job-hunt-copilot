import { describe, expect, it } from "vitest";
import { byPriority } from "./thread-priority";

const t = (subject: string, email = "a@news.example", name = "") => ({
  subject,
  messages: [{ from: { name, email } }],
});

describe("byPriority", () => {
  const newsletter = t("Does your company allow donating PTO?");
  const jobStep = t("Your interview is confirmed");
  const bySender = t("Quick update", "someone@careers.acmepay.example");
  const bySubject = t("Hello from Acme Pay");

  it("puts tracked companies first, then job-like subjects, then the rest", () => {
    expect(byPriority([newsletter, jobStep, bySender, bySubject], ["Acme Pay"])).toEqual([
      bySender,
      bySubject,
      jobStep,
      newsletter,
    ]);
  });

  it("does not match a company name inside another word", () => {
    const other = t("Rampant growth tips");
    expect(byPriority([other, jobStep], ["Ramp"])).toEqual([jobStep, other]);
  });
});
