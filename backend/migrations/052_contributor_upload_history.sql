CREATE TABLE IF NOT EXISTS contributor_asset_upload_history (
  asset_id BIGINT PRIMARY KEY,
  contributor_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL,
  upload_location_country TEXT NOT NULL DEFAULT 'Unknown',
  upload_location_state TEXT,
  upload_location_city TEXT,
  upload_location_latitude DOUBLE PRECISION,
  upload_location_longitude DOUBLE PRECISION
);

CREATE INDEX IF NOT EXISTS contributor_asset_upload_history_created_idx
  ON contributor_asset_upload_history (created_at DESC);

INSERT INTO contributor_asset_upload_history (
  asset_id,
  contributor_id,
  created_at,
  upload_location_country,
  upload_location_state,
  upload_location_city,
  upload_location_latitude,
  upload_location_longitude
)
SELECT
  image.id,
  image.uploaded_by,
  COALESCE(image.created_at, NOW()),
  COALESCE(NULLIF(BTRIM(image.upload_location_country), ''), NULLIF(BTRIM(contributor.country), ''), 'Unknown'),
  NULLIF(BTRIM(image.upload_location_state), ''),
  NULLIF(BTRIM(image.upload_location_city), ''),
  image.upload_location_latitude,
  image.upload_location_longitude
FROM images AS image
LEFT JOIN users AS contributor ON contributor.id = image.uploaded_by
WHERE LOWER(COALESCE(
  NULLIF(BTRIM(image.uploaded_by_role), ''),
  NULLIF(BTRIM(contributor.role), ''),
  ''
)) = 'contributor'
  AND NOT (
    LOWER(COALESCE(image.status, '')) = 'upload_processing'
    AND NULLIF(BTRIM(image.upload_error), '') IS NOT NULL
  )
ON CONFLICT (asset_id) DO NOTHING;

INSERT INTO contributor_asset_upload_history (
  asset_id,
  contributor_id,
  created_at,
  upload_location_country,
  upload_location_state,
  upload_location_city,
  upload_location_latitude,
  upload_location_longitude
)
SELECT
  event.asset_id,
  event.user_id,
  event.created_at,
  COALESCE(
    NULLIF(BTRIM(event.metadata->>'upload_location_country'), ''),
    NULLIF(BTRIM(contributor.country), ''),
    'Unknown'
  ),
  NULLIF(BTRIM(event.metadata->>'upload_location_state'), ''),
  NULLIF(BTRIM(event.metadata->>'upload_location_city'), ''),
  NULLIF(event.metadata->>'upload_location_latitude', '')::double precision,
  NULLIF(event.metadata->>'upload_location_longitude', '')::double precision
FROM activity_events AS event
LEFT JOIN users AS contributor ON contributor.id = event.user_id
WHERE event.event_type = 'ASSET_UPLOADED'
  AND LOWER(COALESCE(event.user_role, '')) = 'contributor'
  AND event.asset_id IS NOT NULL
ON CONFLICT (asset_id) DO NOTHING;

CREATE OR REPLACE FUNCTION prevent_contributor_asset_upload_history_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Contributor asset upload history is append-only.';
END;
$$;

DROP TRIGGER IF EXISTS contributor_asset_upload_history_immutable
  ON contributor_asset_upload_history;

CREATE TRIGGER contributor_asset_upload_history_immutable
BEFORE UPDATE OR DELETE ON contributor_asset_upload_history
FOR EACH ROW
EXECUTE FUNCTION prevent_contributor_asset_upload_history_mutation();
