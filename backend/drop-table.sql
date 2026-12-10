-- DESTRUCTIVE FULL RESET: permanently removes the current Secret Santa table,
-- including every participant account and saved assignment.
-- Run this only when intentionally starting a completely fresh draw.
-- After running this file, run schema.sql to recreate public.participants,
-- then run `npm run seed` from the backend directory.

DROP TABLE IF EXISTS public.participants;
