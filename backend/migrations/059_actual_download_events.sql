CREATE TABLE IF NOT EXISTS actual_download_events (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  image_id INTEGER REFERENCES images(id) ON DELETE SET NULL,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  subscription_id BIGINT REFERENCES custom_subscriptions(id) ON DELETE SET NULL,
  downloaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS actual_download_events_downloaded_at_idx
  ON actual_download_events (downloaded_at DESC);
