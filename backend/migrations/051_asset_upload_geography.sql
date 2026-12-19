ALTER TABLE images
  ADD COLUMN IF NOT EXISTS upload_location_country TEXT,
  ADD COLUMN IF NOT EXISTS upload_location_state TEXT,
  ADD COLUMN IF NOT EXISTS upload_location_city TEXT,
  ADD COLUMN IF NOT EXISTS upload_location_source TEXT,
  ADD COLUMN IF NOT EXISTS upload_location_latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS upload_location_longitude DOUBLE PRECISION;

UPDATE images AS image
SET upload_location_country = NULLIF(BTRIM(contributor.country), ''),
    upload_location_source = 'profile'
FROM users AS contributor
WHERE image.uploaded_by = contributor.id
  AND LOWER(COALESCE(contributor.role, '')) = 'contributor'
  AND NULLIF(BTRIM(contributor.country), '') IS NOT NULL
  AND image.upload_location_country IS NULL;
