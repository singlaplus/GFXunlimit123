const recordActualDownloadEvent = async (pool, {
  userId,
  imageId,
  orderId = null,
  subscriptionId = null,
  country = null,
  state = null,
  city = null,
}) => {
  await pool.query(
    `INSERT INTO actual_download_events (
      user_id,
      image_id,
      order_id,
      subscription_id,
      country,
      state,
      city
    )
    SELECT $1,
      $2,
      COALESCE($3, entitlement.order_id),
      COALESCE($4, entitlement.subscription_id, explicit_order.subscription_id),
      $5,
      $6,
      $7
    FROM (SELECT 1) AS event_source
    LEFT JOIN orders explicit_order ON explicit_order.id = $3
    LEFT JOIN LATERAL (
      SELECT customer_download.order_id,
        customer_order.subscription_id
      FROM customer_downloads customer_download
      LEFT JOIN orders customer_order ON customer_order.id = customer_download.order_id
      WHERE customer_download.user_id = $1
        AND customer_download.image_id = $2
        AND customer_download.is_active = TRUE
      ORDER BY customer_download.created_at DESC, customer_download.id DESC
      LIMIT 1
    ) entitlement ON TRUE`,
    [userId, imageId, orderId, subscriptionId, country, state, city]
  );
};

module.exports = { recordActualDownloadEvent };
