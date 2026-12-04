-- Browsers that asked for PhysLive notifications while the site is closed (Web Push), and which notices were pushed.
CREATE TABLE push_subscriptions (
 endpoint text PRIMARY KEY,
 user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 p256dh varchar(200) NOT NULL,
 auth varchar(100) NOT NULL,
 user_agent varchar(300),
 created_at timestamptz NOT NULL DEFAULT now(),
 last_sent_at timestamptz
);
CREATE INDEX idx_push_subscriptions_user ON push_subscriptions(user_id);
CREATE TABLE notification_pushes (
 user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 notification_key varchar(200) NOT NULL,
 pushed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id, notification_key)
);
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_pushes ENABLE ROW LEVEL SECURITY;
