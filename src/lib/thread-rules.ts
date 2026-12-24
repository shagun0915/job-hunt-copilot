/**
 * A thread needs the model if it was never summarised, or a message arrived
 * after the last summary. Comparing dates (not "did this sync store a new
 * message") means a failed or skipped call is retried on the next sync.
 */
export function needsSummary(
  summarizedAt: Date | null,
  lastMessageAt: Date | null,
): boolean {
  if (!summarizedAt) return true;
  return lastMessageAt !== null && lastMessageAt > summarizedAt;
}
