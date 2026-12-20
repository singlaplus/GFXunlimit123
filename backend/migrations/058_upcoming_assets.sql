ALTER TABLE images
  ADD COLUMN IF NOT EXISTS is_upcoming BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS upcoming_starts_at TIMESTAMPTZ;

UPDATE images
SET upcoming_starts_at = NULL
WHERE is_upcoming IS FALSE;

CREATE INDEX IF NOT EXISTS images_upcoming_starts_at_idx
  ON images (upcoming_starts_at)
  WHERE is_upcoming = TRUE;
