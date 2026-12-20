const buildAssetOrderDownloadBreakdownSql = ({
  orderFilterSql = "",
  downloadFilterSql = ""
} = {}) => `
  WITH asset_orders AS (
    SELECT oi.asset_id,
      COUNT(DISTINCT o.id)::int AS orders
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    ${orderFilterSql}
    ${orderFilterSql ? "AND" : "WHERE"} LOWER(BTRIM(COALESCE(o.order_status, ''))) IN ('completed', 'paid')
      AND oi.asset_id IS NOT NULL
    GROUP BY oi.asset_id
  ),
  asset_downloads AS (
    SELECT d.image_id AS asset_id,
      COUNT(*)::int AS downloads
    FROM downloads d
    LEFT JOIN orders o ON o.id = d.order_id
    ${downloadFilterSql}
    GROUP BY d.image_id
  ),
  asset_ids AS (
    SELECT asset_id FROM asset_orders
    UNION
    SELECT asset_id FROM asset_downloads
  )
  SELECT COALESCE(i.id, asset_ids.asset_id)::text AS asset_id,
    COALESCE(
      NULLIF(BTRIM(i.title), ''),
      'Former asset #' || asset_ids.asset_id::text
    ) AS name,
    COALESCE(NULLIF(BTRIM(i.type), ''), 'Unclassified') AS type,
    COALESCE(asset_orders.orders, 0)::int AS orders,
    COALESCE(asset_downloads.downloads, 0)::int AS downloads
  FROM asset_ids
  LEFT JOIN images i ON i.id = asset_ids.asset_id
  LEFT JOIN asset_orders ON asset_orders.asset_id = asset_ids.asset_id
  LEFT JOIN asset_downloads ON asset_downloads.asset_id = asset_ids.asset_id
  ORDER BY orders DESC, downloads DESC, name ASC, asset_ids.asset_id ASC
`;

module.exports = { buildAssetOrderDownloadBreakdownSql };
