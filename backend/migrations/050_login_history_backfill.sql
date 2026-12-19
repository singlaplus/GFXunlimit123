ALTER TABLE users
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

UPDATE users AS u
SET last_login_at = login_history.last_login_at
FROM (
  SELECT user_id, MAX(created_at) AS last_login_at
  FROM activity_events
  WHERE event_type = 'USER_LOGIN'
    AND success IS TRUE
    AND user_id IS NOT NULL
  GROUP BY user_id
) AS login_history
WHERE u.id = login_history.user_id
  AND (u.last_login_at IS NULL OR u.last_login_at < login_history.last_login_at);
