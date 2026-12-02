-- Preserve V131 checksum. Stable client keys prevent duplicate trips on retry.
ALTER TABLE trip ADD COLUMN IF NOT EXISTS client_key VARCHAR(120);
CREATE UNIQUE INDEX IF NOT EXISTS uk_trip_user_client_key
    ON trip(user_sqno, client_key) WHERE client_key IS NOT NULL;
-- A deletion can arrive before a delayed create. Remember the cancelled key.
CREATE TABLE IF NOT EXISTS travel_trip_tombstone (
    user_sqno BIGINT NOT NULL REFERENCES users(user_sqno) ON DELETE CASCADE,
    client_key VARCHAR(120) NOT NULL,
    deleted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_sqno, client_key)
);
