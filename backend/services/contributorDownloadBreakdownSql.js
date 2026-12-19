const buildContributorDisplayNameSql = (identityAlias) => `COALESCE(
  NULLIF(BTRIM(contributor.full_name), ''),
  NULLIF(BTRIM(i.uploaded_by_name), ''),
  NULLIF(BTRIM(contributor.username), ''),
  NULLIF(BTRIM(${identityAlias}.contributor_username), ''),
  CASE WHEN i.uploaded_by IS NOT NULL THEN 'Former contributor #' || i.uploaded_by::text END,
  'Unknown'
)`;

const buildContributorOrderTotalsCte = (displayNameSql) => `
  , contributor_order_totals AS (
    SELECT ${displayNameSql} AS name,
      SUM(GREATEST(COALESCE(oi.quantity, 1), 0))::int AS orders
    FROM allocated_order_items ai
    JOIN order_items oi ON oi.id = ai.order_item_id
    LEFT JOIN images i ON i.id = ai.asset_id
    LEFT JOIN users contributor ON contributor.id = COALESCE(oi.contributor_id, i.uploaded_by)
    GROUP BY ${displayNameSql}
  )
`;

module.exports = {
  buildContributorDisplayNameSql,
  buildContributorOrderTotalsCte
};
