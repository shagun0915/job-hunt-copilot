-- Times typed into the app were read as UTC on the server, though they were
-- meant as IST (UTC+05:30): store the instant that was actually meant.
-- Email-derived interviews are left alone (the model was asked for offsets).
UPDATE "Interview"
SET "scheduledAt" = "scheduledAt" - INTERVAL '5 hours 30 minutes'
WHERE "scheduledAt" IS NOT NULL
  AND ("source" IS NULL OR "source" NOT LIKE 'email:%');

UPDATE "Deadline"
SET "dueAt" = "dueAt" - INTERVAL '5 hours 30 minutes'
WHERE "source" = 'manual';

-- Date-only deadlines from emails were stored as midnight UTC. They mean the
-- end of that day in IST (23:59 = 18:29 UTC).
UPDATE "Deadline"
SET "dueAt" = "dueAt" + INTERVAL '18 hours 29 minutes'
WHERE "source" LIKE 'email:%' AND "dueAt"::time = TIME '00:00';
