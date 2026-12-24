import { describe, expect, it } from "vitest";
import { buildTranscript } from "@/lib/ai/summarize-thread";
import { needsSummary } from "./thread-rules";

describe("needsSummary", () => {
  const monday = new Date("2026-11-09T10:00:00Z");
  const tuesday = new Date("2026-11-10T10:00:00Z");

  it("is true for a thread never summarised", () => {
    expect(needsSummary(null, monday)).toBe(true);
  });
  it("retries when a message arrived after the last summary", () => {
    expect(needsSummary(monday, tuesday)).toBe(true);
  });
  it("is false when the summary is newer than the last message", () => {
    expect(needsSummary(tuesday, monday)).toBe(false);
  });
});

describe("buildTranscript", () => {
  const msg = (body: string) => ({ from: "a@b.example", date: "2026-11-10", body });

  it("keeps the latest messages when a thread is too long", () => {
    const old = Array.from({ length: 5 }, (_, i) => msg(`old${i} ${"x".repeat(3900)}`));
    const out = buildTranscript([...old, msg("Interview confirmed for Friday")]);
    expect(out).toContain("Interview confirmed for Friday");
    expect(out).toContain("old4");
    expect(out).not.toContain("old0");
    expect(out.length).toBeLessThanOrEqual(14000);
  });

  it("keeps order and numbering for a short thread", () => {
    const out = buildTranscript([msg("first"), msg("second")]);
    expect(out.indexOf("Message 1")).toBeLessThan(out.indexOf("Message 2"));
  });
});
