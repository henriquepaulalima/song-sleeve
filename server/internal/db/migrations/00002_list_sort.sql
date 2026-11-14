-- +goose Up
-- How Songs and each playlist are shown (a view setting synced to the account;
-- the custom order itself never changes). Older clients ignore both.
ALTER TABLE library_view_preferences ADD COLUMN songs_sort text NOT NULL DEFAULT 'custom'
    CHECK (songs_sort IN ('custom', 'name_asc', 'name_desc', 'artist_asc', 'artist_desc', 'duration_asc', 'duration_desc'));
ALTER TABLE playlists ADD COLUMN sort text NOT NULL DEFAULT 'custom'
    CHECK (sort IN ('custom', 'name_asc', 'name_desc', 'artist_asc', 'artist_desc', 'duration_asc', 'duration_desc'));

-- +goose Down
ALTER TABLE playlists DROP COLUMN sort;
ALTER TABLE library_view_preferences DROP COLUMN songs_sort;
