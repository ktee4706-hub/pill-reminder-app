-- Idempotent schema alignment migration for Pill Reminder (Supabase / PostgREST)
-- Run this in the Supabase SQL Editor if you want all optional medication & dose_log columns stored in Postgres.

ALTER TABLE public.medications
  ADD COLUMN IF NOT EXISTS instructions TEXT,
  ADD COLUMN IF NOT EXISTS patient_label TEXT,
  ADD COLUMN IF NOT EXISTS schedule JSONB NOT NULL DEFAULT '{"type":"daily","timesOfDay":["08:00"]}'::jsonb,
  ADD COLUMN IF NOT EXISTS total_pills INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pills_per_dose INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS low_stock_threshold INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS dose_window_minutes INTEGER NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.dose_logs
  ADD COLUMN IF NOT EXISTS medication_name TEXT,
  ADD COLUMN IF NOT EXISTS dosage TEXT,
  ADD COLUMN IF NOT EXISTS patient_label TEXT,
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS snoozed_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS acted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- Reload PostgREST schema cache immediately so new columns are recognized without PGRST204
NOTIFY pgrst, 'reload schema';
