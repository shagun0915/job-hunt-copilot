import { describe, expect, it } from "vitest";
import { nestAutoReplies } from "./thread-grouping";

const t = (subject: string, domain = "google.example") => ({
  subject,
  senderDomains: [domain],
});

const original = t("Rescheduled: Meet Interviews - Monday");
const auto = t("[End of Shift] Thank you! Re: Rescheduled: Meet Interviews - Monday");

describe("nestAutoReplies", () => {
  it("nests an auto-reply under the thread it answers", () => {
    expect(nestAutoReplies([original, auto])).toEqual([
      { thread: original, replies: [auto] },
    ]);
  });

  it("works when the auto-reply is listed first", () => {
    expect(nestAutoReplies([auto, original])).toEqual([
      { thread: original, replies: [auto] },
    ]);
  });

  it("leaves it alone when the sender is a different company", () => {
    const other = t(auto.subject, "elsewhere.example");
    expect(nestAutoReplies([original, other])).toHaveLength(2);
  });

  it("does not merge ordinary replies or forwards", () => {
    const rows = nestAutoReplies([original, t("Fwd: Re: Rescheduled: Meet Interviews - Monday")]);
    expect(rows).toHaveLength(2);
  });
});
