CREATE TABLE IF NOT EXISTS company_page_contents (
  page_slug TEXT PRIMARY KEY CHECK (page_slug IN ('about', 'pricing', 'careers', 'contact')),
  content JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
