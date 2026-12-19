ALTER TABLE images
  ADD COLUMN IF NOT EXISTS uploaded_by_name TEXT;

ALTER TABLE images
  ADD COLUMN IF NOT EXISTS uploaded_by_role TEXT;
