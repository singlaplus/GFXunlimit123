const buildContributorPerformanceBreakdownSql = ({
  uploadDateClause = "TRUE",
  orderFilterSql = ""
} = {}) => `
  WITH contributor_uploads AS (
    SELECT
      contributor.id AS contributor_id,
      COALESCE(
        NULLIF(BTRIM(contributor.username), ''),
        NULLIF(BTRIM(i.uploaded_by_name), ''),
        'Unknown'
      ) AS name,
      COUNT(*)::int AS uploads
    FROM images i
    JOIN users contributor ON contributor.id = i.uploaded_by
    WHERE contributor.role ILIKE 'contributor'
      AND ${uploadDateClause}
    GROUP BY contributor.id,
      COALESCE(
        NULLIF(BTRIM(contributor.username), ''),
        NULLIF(BTRIM(i.uploaded_by_name), ''),
        'Unknown'
      )
  ),
  contributor_orders AS (
    SELECT
      COALESCE(oi.contributor_id, i.uploaded_by) AS contributor_id,
      COUNT(DISTINCT o.id)::int AS orders
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    LEFT JOIN images i ON i.id = oi.asset_id
    ${orderFilterSql}
    ${orderFilterSql ? "AND" : "WHERE"} LOWER(BTRIM(COALESCE(o.order_status, ''))) IN ('completed', 'paid')
      AND oi.asset_id IS NOT NULL
    GROUP BY COALESCE(oi.contributor_id, i.uploaded_by)
  )
  SELECT
    contributor_uploads.name,
    contributor_uploads.uploads,
    contributor_orders.orders
  FROM contributor_uploads
  JOIN contributor_orders
    ON contributor_orders.contributor_id = contributor_uploads.contributor_id
  WHERE contributor_orders.orders > 0
  ORDER BY contributor_orders.orders ASC, contributor_uploads.uploads DESC, contributor_uploads.name ASC
`;

module.exports = { buildContributorPerformanceBreakdownSql };
