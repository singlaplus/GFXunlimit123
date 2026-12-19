DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'images'
      AND column_name = 'is_featured'
  ) THEN
    ALTER TABLE images
      ADD COLUMN is_featured BOOLEAN NOT NULL DEFAULT FALSE;

    WITH top_assets AS (
      SELECT id
      FROM images
      WHERE LOWER(COALESCE(status, '')) IN ('approved', 'published', 'live')
      ORDER BY COALESCE(likes, 0) DESC, created_at DESC NULLS LAST, id DESC
      LIMIT 4
    )
    UPDATE images
    SET is_featured = TRUE
    WHERE id IN (SELECT id FROM top_assets);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS images_featured_created_at_idx
  ON images (created_at DESC, id DESC)
  WHERE is_featured = TRUE;
