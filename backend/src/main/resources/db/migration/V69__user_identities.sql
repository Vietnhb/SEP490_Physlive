-- Outside sign-in accounts (Google) linked to a PhysLive account: one per provider per account,
-- and one PhysLive account per outside account.
CREATE TABLE user_identities (
 provider varchar(20) NOT NULL,
 subject varchar(255) NOT NULL,
 user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 email varchar(255),
 linked_at timestamptz NOT NULL DEFAULT now(),
 last_used_at timestamptz,
 PRIMARY KEY(provider,subject),
 UNIQUE(user_id,provider)
);
ALTER TABLE user_identities ENABLE ROW LEVEL SECURITY;
