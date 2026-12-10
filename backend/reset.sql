-- DESTRUCTIVE RESET: this removes every existing participant account and assignment.
-- Run this only when intentionally replacing the current Secret Santa draw.
-- The existing table and its security settings remain intact.

truncate table public.participants;
