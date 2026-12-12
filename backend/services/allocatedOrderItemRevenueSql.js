const buildAllocatedOrderItemRevenueCte = (filterSql = "") => {
  const filters = filterSql.trim();
  return `
    WITH weighted_order_items AS (
      SELECT
        o.id AS order_id,
        COALESCE(o.total_amount, 0)::numeric AS order_total,
        COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR') AS currency,
        oi.id AS order_item_id,
        oi.asset_id,
        oi.category,
        oi.contributor_username,
        oi.title,
        oi.license,
        GREATEST(COALESCE(oi.total_price, 0), 0)::numeric AS item_weight,
        SUM(GREATEST(COALESCE(oi.total_price, 0), 0)) OVER (PARTITION BY o.id)::numeric AS order_item_weight,
        COUNT(*) OVER (PARTITION BY o.id)::numeric AS order_item_count,
        ROW_NUMBER() OVER (PARTITION BY o.id ORDER BY oi.id NULLS LAST) AS item_number
      FROM orders o
      LEFT JOIN order_items oi ON oi.order_id = o.id
      ${filters}
      ${filters ? "AND" : "WHERE"} o.order_status IN ('completed', 'paid')
    ),
    order_item_revenue_shares AS (
      SELECT *,
        CASE
          WHEN order_item_weight > 0 THEN order_total * item_weight / order_item_weight
          ELSE order_total / order_item_count
        END AS base_revenue
      FROM weighted_order_items
    ),
    allocated_order_items AS (
      SELECT *,
        CASE
          WHEN item_number = order_item_count THEN order_total - COALESCE(
            SUM(base_revenue) OVER (
              PARTITION BY order_id
              ORDER BY item_number
              ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
            ),
            0
          )
          ELSE base_revenue
        END AS revenue
      FROM order_item_revenue_shares
    )
  `;
};

module.exports = { buildAllocatedOrderItemRevenueCte };
