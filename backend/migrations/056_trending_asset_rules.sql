ALTER TABLE images
  ADD COLUMN IF NOT EXISTS manual_trending_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS auto_trending_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS auto_trending_downloads INTEGER;

UPDATE images
SET manual_trending_expires_at = NOW() + INTERVAL '30 days'
WHERE is_trending = TRUE
  AND manual_trending_expires_at IS NULL
  AND auto_trending_expires_at IS NULL;

CREATE TABLE IF NOT EXISTS trending_asset_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  download_window TEXT NOT NULL DEFAULT '30d'
    CHECK (download_window IN ('24h', '7d', '30d', '60d', '90d', '365d')),
  minimum_downloads INTEGER NOT NULL DEFAULT 1
    CHECK (minimum_downloads BETWEEN 1 AND 1000000),
  expiry_days INTEGER NOT NULL DEFAULT 30
    CHECK (expiry_days BETWEEN 1 AND 3650),
  last_auto_run_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO trending_asset_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS images_manual_trending_expiry_idx
  ON images (manual_trending_expires_at)
  WHERE manual_trending_expires_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS images_auto_trending_expiry_idx
  ON images (auto_trending_expires_at)
  WHERE auto_trending_expires_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS downloads_downloaded_at_image_id_idx
  ON downloads (downloaded_at, image_id);
