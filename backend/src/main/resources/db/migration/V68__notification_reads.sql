-- What each account has read in its notification bell, kept on the server so the web and the mobile app agree.
-- A key names one event and its version (e.g. support:<id>:<respondedAt>): a newer event gets a new key and is unread again.
CREATE TABLE notification_reads (
 user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 notification_key varchar(200) NOT NULL,
 read_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,notification_key)
);
ALTER TABLE notification_reads ENABLE ROW LEVEL SECURITY;
