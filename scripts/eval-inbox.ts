/**
 * Eval for the inbox summariser (src/lib/ai/summarize-thread.ts): runs the
 * hand-labelled threads in src/lib/ai/eval/inbox-cases.ts through the real
 * model and scores category, phishing flag, deadline and interview extraction.
 *
 *   npm run eval:inbox                         # all cases
 *   npm run eval:inbox -- --only=phish-national-id,rejection
 *   npm run eval:inbox -- --limit=10 --delay=15000 --out=eval-result.json
 *
 * Spends LLM quota (one request per case) and is deliberately not part of CI.
 * Free-tier Gemini allows only ~20 requests/day, so use --only/--limit.
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { aiConfigured, env } from "@/lib/env";
import { aiErrorMessage } from "@/lib/openai";
import { summarizeThread } from "@/lib/ai/summarize-thread";
import { INBOX_CASES } from "@/lib/ai/eval/inbox-cases";
import {
  scoreCase,
  summarize,
  type CaseResult,
} from "@/lib/ai/eval/inbox-score";

const { values } = parseArgs({
  options: {
    only: { type: "string" },
    limit: { type: "string" },
    delay: { type: "string", default: "13000" },
    out: { type: "string" },
  },
});

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "–");

async function main() {
  if (!aiConfigured) {
    console.error("OPENAI_API_KEY is not set — nothing to evaluate.");
    process.exit(1);
  }

  let cases = INBOX_CASES;
  if (values.only) {
    const want = new Set(values.only.split(",").map((s) => s.trim()));
    cases = cases.filter((c) => want.has(c.id));
    const missing = [...want].filter((id) => !cases.some((c) => c.id === id));
    if (missing.length) {
      console.error(`Unknown case id(s): ${missing.join(", ")}`);
      process.exit(1);
    }
  }
  if (values.limit) cases = cases.slice(0, Number(values.limit));
  const delay = Number(values.delay);

  console.log(`Model: ${env.openaiModel} · ${cases.length} case(s)\n`);

  const results: CaseResult[] = [];
  for (const [i, c] of cases.entries()) {
    if (i > 0 && delay > 0) await new Promise((r) => setTimeout(r, delay));
    try {
      const { data } = await summarizeThread({
        subject: c.subject,
        today: c.today ?? "2026-11-10",
        messages: c.messages,
      });
      const fields = scoreCase(c.expect, data);
      results.push({ id: c.id, fields });
      const bad = fields.filter((f) => !f.pass);
      console.log(`${bad.length ? "✗" : "✓"} ${c.id}`);
      for (const f of bad) {
        console.log(`    ${f.field}: expected ${f.expected}, got ${f.actual}`);
      }
      if (bad.length) console.log(`    (${c.note})`);
    } catch (e) {
      results.push({ id: c.id, fields: [], error: aiErrorMessage(e) });
      console.log(`! ${c.id} — ${aiErrorMessage(e)}`);
    }
  }

  const s = summarize(results);
  console.log(
    `\nCases fully correct: ${s.casesPassed}/${s.casesTotal}` +
      (s.errors ? ` (${s.errors} errored, not scored)` : ""),
  );
  console.log("\nPer field:");
  for (const [field, { pass, total }] of Object.entries(s.byField)) {
    console.log(`  ${field.padEnd(18)} ${pass}/${total}  ${pct(pass, total)}`);
  }
  console.log("\nMistakes that matter (positive = flagged / extracted):");
  for (const [name, c] of Object.entries(s.confusion)) {
    console.log(
      `  ${name.padEnd(10)} missed ${c.fn}, false alarms ${c.fp}  ` +
        `(caught ${c.tp}, correctly quiet ${c.tn})`,
    );
  }

  if (values.out) {
    writeFileSync(
      values.out,
      JSON.stringify({ model: env.openaiModel, summary: s, results }, null, 2),
    );
    console.log(`\nWrote ${values.out}`);
  }
}

main();
