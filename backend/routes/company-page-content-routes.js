const express = require("express");

const PAGE_SLUGS = new Set(["about", "pricing", "careers", "contact"]);
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const SAFE_LINK_PATTERN = /^(?:\/|https?:\/\/|mailto:|tel:)/i;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateText(value, label, maxLength, required = false) {
  if (
    typeof value !== "string"
    || value.length > maxLength
    || (required && !value.trim())
  ) {
    return `${label} must be a ${required ? "non-empty " : ""}string with at most ${maxLength} characters.`;
  }
  return null;
}

function validateCompanyPageContent(value) {
  if (!isRecord(value)) return { error: "Company page content must be an object." };

  for (const [field, label, maxLength, required] of [
    [value.title, "Page title", 180, true],
    [value.eyebrow, "Page eyebrow", 180],
    [value.intro, "Page introduction", 3000, true],
    [value.footerTitle, "Footer title", 500],
  ]) {
    const error = validateText(field, label, maxLength, required);
    if (error) return { error };
  }

  if (!Array.isArray(value.highlights) || value.highlights.length > 20) {
    return { error: "Page highlights must be an array of at most 20 items." };
  }
  for (const [index, highlight] of value.highlights.entries()) {
    const error = validateText(highlight, `Highlight ${index + 1}`, 1000);
    if (error) return { error };
  }

  if (!Array.isArray(value.stats) || value.stats.length > 12) {
    return { error: "Page stats must be an array of at most 12 items." };
  }
  const stats = [];
  for (const [index, stat] of value.stats.entries()) {
    if (!isRecord(stat)) return { error: `Page stat ${index + 1} must be an object.` };
    const labelError = validateText(stat.label, `Page stat ${index + 1} label`, 120);
    if (labelError) return { error: labelError };
    const valueError = validateText(stat.value, `Page stat ${index + 1} value`, 120);
    if (valueError) return { error: valueError };
    stats.push({ label: stat.label, value: stat.value });
  }

  if (!Array.isArray(value.buttons) || value.buttons.length > 8) {
    return { error: "Page buttons must be an array of at most 8 items." };
  }
  const buttonIds = new Set();
  const buttons = [];
  for (const [index, button] of value.buttons.entries()) {
    if (!isRecord(button)) return { error: `Page button ${index + 1} must be an object.` };
    const id = button.id === undefined ? "" : button.id;
    const idError = validateText(id, `Page button ${index + 1} ID`, 100);
    if (idError) return { error: idError };
    if (id && buttonIds.has(id)) return { error: "Page button IDs must be unique." };
    if (id) buttonIds.add(id);

    const labelError = validateText(button.label, `Page button ${index + 1} label`, 120);
    if (labelError) return { error: labelError };
    const linkError = validateText(button.link, `Page button ${index + 1} link`, 2048);
    if (linkError) return { error: linkError };
    if (button.link && !SAFE_LINK_PATTERN.test(button.link)) {
      return { error: `Page button ${index + 1} link must use a relative path or a safe URL scheme.` };
    }

    for (const [field, label] of [["textColor", "text color"], ["backgroundColor", "background color"]]) {
      if (typeof button[field] !== "string" || !COLOR_PATTERN.test(button[field])) {
        return { error: `Page button ${index + 1} ${label} must be a six-digit hex color.` };
      }
    }
    buttons.push({
      ...(id ? { id } : {}),
      label: button.label,
      link: button.link,
      textColor: button.textColor,
      backgroundColor: button.backgroundColor,
    });
  }

  return {
    content: {
      title: value.title,
      eyebrow: value.eyebrow,
      intro: value.intro,
      highlights: [...value.highlights],
      stats,
      footerTitle: value.footerTitle,
      heroImage: null,
      buttons,
    },
  };
}

function createCompanyPageContentRouter({ pool, verifyAdmin }) {
  const router = express.Router();

  router.get("/company-pages/:slug/content", async (req, res) => {
    const { slug } = req.params;
    if (!PAGE_SLUGS.has(slug)) return res.status(404).json({ error: "Company page not found." });

    try {
      const result = await pool.query(
        "SELECT content FROM company_page_contents WHERE page_slug = $1",
        [slug]
      );
      return res.json({ content: result.rows[0]?.content || null });
    } catch (error) {
      console.error(`Failed to load ${slug} page content`, error);
      return res.status(500).json({ error: "Failed to load company page content." });
    }
  });

  router.put("/admin/company-pages/:slug/content", verifyAdmin, async (req, res) => {
    const { slug } = req.params;
    if (!PAGE_SLUGS.has(slug)) return res.status(404).json({ error: "Company page not found." });
    const validation = validateCompanyPageContent(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });

    try {
      const result = await pool.query(
        `INSERT INTO company_page_contents (page_slug, content, updated_at)
         VALUES ($1, $2::jsonb, now())
         ON CONFLICT (page_slug) DO UPDATE
         SET content = EXCLUDED.content, updated_at = now()
         RETURNING content`,
        [slug, JSON.stringify(validation.content)]
      );
      return res.json({ content: result.rows[0].content });
    } catch (error) {
      console.error(`Failed to save ${slug} page content`, error);
      return res.status(500).json({ error: "Failed to save company page content." });
    }
  });

  router.post("/admin/company-pages/:slug/content/migrate", verifyAdmin, async (req, res) => {
    const { slug } = req.params;
    if (!PAGE_SLUGS.has(slug)) return res.status(404).json({ error: "Company page not found." });
    const validation = validateCompanyPageContent(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });

    try {
      const inserted = await pool.query(
        `INSERT INTO company_page_contents (page_slug, content, updated_at)
         VALUES ($1, $2::jsonb, now())
         ON CONFLICT (page_slug) DO NOTHING
         RETURNING content`,
        [slug, JSON.stringify(validation.content)]
      );
      if (inserted.rows[0]) return res.json({ content: inserted.rows[0].content, migrated: true });

      const existing = await pool.query(
        "SELECT content FROM company_page_contents WHERE page_slug = $1",
        [slug]
      );
      return res.json({ content: existing.rows[0]?.content || null, migrated: false });
    } catch (error) {
      console.error(`Failed to migrate ${slug} page content`, error);
      return res.status(500).json({ error: "Failed to migrate company page content." });
    }
  });

  return router;
}

module.exports = { createCompanyPageContentRouter, validateCompanyPageContent };
