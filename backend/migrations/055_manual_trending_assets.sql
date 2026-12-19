ALTER TABLE images
  ADD COLUMN IF NOT EXISTS is_trending BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS trending_updated_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS application_migrations (
  migration_name TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  INSERT INTO application_migrations (migration_name)
  VALUES ('055_manual_trending_assets')
  ON CONFLICT (migration_name) DO NOTHING;

  IF FOUND THEN
    UPDATE images
    SET is_trending = TRUE,
        trending_updated_at = NOW()
    WHERE id IN (
      SELECT id
      FROM images
      WHERE LOWER(COALESCE(status, '')) = 'approved'
      ORDER BY downloads DESC NULLS LAST, id DESC
      LIMIT 5
    );
  END IF;
END;
$$;
