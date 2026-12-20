const express = require("express");

const createAnalyticsHourlyDownloadsRouter = ({ pool, verifyAdmin }) => {
  const router = express.Router();

  const createDownloadsHandler = (timeFilter, periodLabel) => async (_req, res) => {
    try {
      const result = await pool.query(`
        SELECT d.id AS "downloadId",
          d.image_id AS "assetId",
          COALESCE(NULLIF(BTRIM(i.title), ''), NULLIF(BTRIM(i.filename), ''), 'Untitled') AS "assetName",
          i.collection AS "assetType",
          COALESCE(NULLIF(BTRIM(i.type), ''), 'Unclassified') AS "type",
          i.filename AS "filename",
          d.user_id AS "customerId",
          COALESCE(NULLIF(BTRIM(customer.full_name), ''), NULLIF(BTRIM(customer.username), ''), 'Unknown customer') AS "customerName",
          customer.email AS "customerEmail",
          d.order_id AS "orderId",
          d.subscription_id AS "subscriptionId",
          d.downloaded_at AS "downloadedAt",
          sale_order.created_at AS "saleAt",
          COALESCE(order_item.amount, sale_order.total_amount) AS "orderAmount",
          COALESCE(order_item.currency, sale_order.currency) AS "currency",
          COALESCE(
            NULLIF(BTRIM(sale_order.payment_method), ''),
            NULLIF(BTRIM(latest_payment.payment_mode), ''),
            NULLIF(BTRIM(sale_order.payment_gateway), ''),
            'Unknown'
          ) AS "paymentMode",
          subscription.base_plan AS "subscriptionPlan",
          subscription.created_at AS "subscribedAt",
          first_download.downloaded_at AS "firstDownloadedAt",
          COALESCE(customer_order_stats.total_orders, 0)::int AS "customerTotalOrders",
          COALESCE(customer_asset_stats.download_count, 0)::int AS "customerAssetDownloadCount",
          COALESCE(asset_stats.download_count, 0)::int AS "assetTotalDownloadCount"
        FROM actual_download_events d
        LEFT JOIN images i ON i.id = d.image_id
        LEFT JOIN users customer ON customer.id = d.user_id
        LEFT JOIN orders sale_order ON sale_order.id = d.order_id
        LEFT JOIN LATERAL (
          SELECT SUM(item.total_price) AS amount,
            MAX(item.currency) AS currency
          FROM order_items item
          WHERE item.order_id = d.order_id
            AND item.asset_id = d.image_id
        ) order_item ON TRUE
        LEFT JOIN LATERAL (
          SELECT COALESCE(
            NULLIF(BTRIM(payment.response->>'payment_method'), ''),
            NULLIF(BTRIM(payment.response->>'paymentMethod'), ''),
            NULLIF(BTRIM(payment.response->>'mode'), ''),
            NULLIF(BTRIM(payment.gateway), '')
          ) AS payment_mode
          FROM payments payment
          WHERE payment.order_id = d.order_id
          ORDER BY payment.created_at DESC, payment.id DESC
          LIMIT 1
        ) latest_payment ON TRUE
        LEFT JOIN custom_subscriptions subscription
          ON subscription.id = COALESCE(d.subscription_id, sale_order.subscription_id)
        LEFT JOIN LATERAL (
          SELECT MIN(event.downloaded_at) AS downloaded_at
          FROM actual_download_events event
          WHERE event.user_id = d.user_id
            AND event.image_id = d.image_id
        ) first_download ON TRUE
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS total_orders
          FROM orders customer_order
          WHERE customer_order.customer_id = d.user_id
            AND LOWER(COALESCE(customer_order.payment_status, '')) IN ('paid', 'completed')
        ) customer_order_stats ON TRUE
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS download_count
          FROM actual_download_events event
          WHERE event.user_id = d.user_id
            AND event.image_id = d.image_id
        ) customer_asset_stats ON TRUE
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS download_count
          FROM actual_download_events event
          WHERE event.image_id = d.image_id
        ) asset_stats ON TRUE
        WHERE ${timeFilter}
        ORDER BY d.downloaded_at DESC, d.id DESC
      `);
      return res.json({ downloads: result.rows });
    } catch (error) {
      console.error(`Failed to load ${periodLabel} download details`, error.message || error);
      return res.status(500).json({ error: `Failed to load ${periodLabel} download details` });
    }
  };

  router.get(
    "/hourly",
    verifyAdmin,
    createDownloadsHandler(
      `d.downloaded_at >= GREATEST(
        CURRENT_DATE::timestamptz,
        CURRENT_TIMESTAMP - INTERVAL '1 hour'
      )
        AND d.downloaded_at < CURRENT_TIMESTAMP`,
      "hourly"
    )
  );
  router.get(
    "/today",
    verifyAdmin,
    createDownloadsHandler(
      `d.downloaded_at >= CURRENT_DATE::timestamptz
        AND d.downloaded_at < CURRENT_TIMESTAMP`,
      "daily"
    )
  );
  router.get(
    "/week",
    verifyAdmin,
    createDownloadsHandler(
      `d.downloaded_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'
        AND d.downloaded_at < CURRENT_TIMESTAMP`,
      "weekly"
    )
  );
  router.get(
    "/month",
    verifyAdmin,
    createDownloadsHandler(
      `d.downloaded_at >= date_trunc('month', CURRENT_DATE)
        AND d.downloaded_at < CURRENT_TIMESTAMP`,
      "monthly"
    )
  );

  return router;
};

module.exports = { createAnalyticsHourlyDownloadsRouter };
