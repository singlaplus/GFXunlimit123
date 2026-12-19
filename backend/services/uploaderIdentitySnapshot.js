async function snapshotUploaderIdentity(client, userId) {
  const result = await client.query(
    "SELECT full_name, username, role FROM users WHERE id = $1",
    [userId]
  );
  const user = result.rows[0];
  if (!user) return;

  const fullName = String(user.full_name || "").trim();
  const username = String(user.username || "").trim();
  const displayName = fullName || username || `Former contributor #${userId}`;
  const role = String(user.role || "").trim() || null;

  await client.query(
    `UPDATE images
     SET uploaded_by_name = COALESCE(NULLIF(BTRIM(uploaded_by_name), ''), $2),
         uploaded_by_role = COALESCE(NULLIF(BTRIM(uploaded_by_role), ''), $3)
     WHERE uploaded_by = $1`,
    [userId, displayName, role]
  );
}

module.exports = { snapshotUploaderIdentity };
