-- +goose Up
-- A device's push token (FCM; APNs later with iOS), bound to the session that
-- registered it (§5.1): pushes go only to devices with a live session, and a
-- logout or revocation ends them. Two accounts on one phone share the token,
-- so it is unique per device row, not globally.
CREATE TABLE device_push_registrations (
    device_id   uuid PRIMARY KEY,
    user_id     uuid NOT NULL,
    session_id  uuid NOT NULL REFERENCES user_sessions (id) ON DELETE CASCADE,
    provider    text NOT NULL DEFAULT 'fcm' CHECK (provider IN ('fcm')),
    token       text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id, device_id) REFERENCES devices (user_id, id) ON DELETE CASCADE
);
CREATE INDEX device_push_registrations_user_idx ON device_push_registrations (user_id);

-- +goose Down
DROP TABLE device_push_registrations;
