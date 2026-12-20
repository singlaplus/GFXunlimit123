CREATE INDEX IF NOT EXISTS actual_download_events_user_image_downloaded_at_idx
  ON actual_download_events (user_id, image_id, downloaded_at);

CREATE INDEX IF NOT EXISTS actual_download_events_image_id_idx
  ON actual_download_events (image_id);
