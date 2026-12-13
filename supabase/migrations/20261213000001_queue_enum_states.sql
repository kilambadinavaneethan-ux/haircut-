-- Add 'called' and 'skipped' states to queue_status in a standalone migration
-- so subsequent functions and constraints can reference them safely.
ALTER TYPE public.queue_status ADD VALUE IF NOT EXISTS 'called';
ALTER TYPE public.queue_status ADD VALUE IF NOT EXISTS 'skipped';
