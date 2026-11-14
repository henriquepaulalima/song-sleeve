# Fixes checklist (Android test round 2)

Source: the user's test of round 1 on the phone, 2026-10-29. Screenshots are in
`bug-evidences/`, named after the request. Status: **done, tested on the phone** (2026-11-14).

Size: **S** = CSS or a few lines, **M** = one component, **L** = new feature or several files.

As in round 1, this is the phone (narrow, ≤ 760 px) layout unless an item says otherwise;
where the user's request differs from the phone designs, the request wins.

## Order

1. Quick changes: #5, #6, #3, #1
2. Pages: #2 Playlist / Group controls, #4 Group grid
3. Navigation: #8 Android back button, #7 full player over the page
4. Feature: #9 sorting (server, core, web)

---

### [x] 1. Library: one outlined + for Create playlist / Create group (S)
- **Evidence:** `move the create playlist and group to a top plus button at the top like the add song, but instead of the main range style use a similiar outlined version.png`
- **Request:** the two create buttons under the chips go; a **+** beside the Library title,
  shaped like the orange add button but outlined.
- **Fix:** `.add-round.outlined` (transparent, 1.5 px sand border, sand icon). It opens a
  menu with **New playlist** and **New group** (the same dialogs as today). The Library
  header becomes one line like Songs (`songs-head`). Wide screens keep the Create menu.
- **Files:** `screens/Library.tsx`, `components/PageHeader.tsx` (round button variant),
  `styles/app.css`. Drop `library.createPlaylistShort` / `createGroupShort` if unused.

### [x] 2. Playlist and Group: Play, Shuffle and sync on one line, sync without text (M)
- **Evidence:** `update the style of playlist and groups details page to have the play, shuffle and sync btn on the same line, and the sync toogle can be a the cloud icon, toogle and detials btn, without the text.png`
- **Fix:**
  - The sync switch moves out of the centred header into `.coll-ctrls`: **Play**, **Shuffle**,
    then the sync control pushed to the end of the row.
  - `SyncControl` gets a `compact` prop: cloud icon, switch, ⓘ; no "Auto sync" text. The
    switch keeps its accessible name ("Auto sync"), so only the visible text goes.
  - Songs and Artists keep the full pill.
  - **Redesign after the review (user, 2026-11-03):** the top bar has only back and ⋯.
    The controls row is the compact sync on the left and Shuffle, Play on the right.
    The orange + goes: a playlist's songs start with an **Add songs** row (the From this
    device / From your library menu), a group's grid with an **Add playlists** card;
    both hide during Reorder. Wide screens are unchanged.
- **Files:** `components/SyncControl.tsx`, `components/CollectionHeader.tsx` (drop the
  `sync` slot on phones), `screens/Playlist.tsx`, `screens/Group.tsx`, `styles/app.css`.

### [x] 3. "New group" in Add to groups opens the New group dialog (S)
- **Evidence:** `the create group and create playlist option inside add to playlist menu should have the input on the first line and btns of save or cancel below it instead of all in a single line.png`
- **Cause:** `NewGroupRow` turns into an inline field with Cancel and Create in one row; at
  phone width the field is squeezed to a few characters.
- **Request (user, 2026-10-29):** the same flow as creating a playlist from a song's
  "Add to playlist": a dialog.
- **Fix:** remove the inline `NewGroupRow`. **New group…** in Add to groups opens the
  existing New group dialog (`NameDialog`, `createGroup`) with a `returnTo` holding the
  picker's spec and the groups ticked so far.
  - **Create** makes the group and goes back to Add to groups with the earlier ticks kept
    and **the new group already ticked**; **Add** then saves them together, as today.
  - **Cancel** (or Escape / back) also goes back to the picker with the earlier ticks.
  - Created from anywhere else (Library), it still opens the new group as today.
  - `PickerDialog` takes an optional `initialPicked` for this.
- **Files:** `dialogs/PickerDialog.tsx`, `dialogs/NameDialog.tsx`, `app/dialogs.tsx`
  (`createGroup` spec).

### [x] 4. Group: playlists as a two-column grid (M)
- **Evidence:** `the list of playlist on the group should be a 2 columns grid list not a single column row list like is today.png`
- **Also seen in the screenshot:** the playlist rows are broken on phones: the table head
  ("PLAYLIST", "SONGS") overlaps itself and the names are missing, because the rows use the
  wide 5-column table grid.
- **Fix (phones):** the playlists show as Library-style cards in two columns (mosaic, name,
  song count and length, ⋯ for Rename / Remove from group / Delete). The table head is
  hidden. In Reorder mode the cards get a grip and drag in the grid (dnd-kit's
  `rectSortingStrategy` instead of the vertical one). Wide screens keep the table.
- **Files:** `screens/Group.tsx`, `components/ReorderableList.tsx` (a `layout: 'grid'`
  option), `styles/app.css`.

### [x] 5. Playlist: no group chips in the header (S)
- **Evidence:** `no need to show in the details of the playlist the groups that it belongs.png`
- **Fix:** on phones the details line shows only the song count and length. Wide screens
  keep "In Moods · Travel" next to the breadcrumb.
- **Files:** `screens/Playlist.tsx`.

### [x] 6. Full player: a drag handle at the top (S)
- **Evidence:** `the now playing fullscreen should have a drag indicator at the top.png`
- **Fix:** a short rounded bar (36 × 5 px, muted) centred above the header on phones, the
  usual bottom-sheet grabber. It is part of the drag area (#9 of round 1) and is hidden
  from screen readers; the collapse button stays.
- **Files:** `screens/Playing.tsx`, `styles/app.css`.

### [x] 7. Full player over the page it was opened from (M–L)
- **Evidence:** `the now playing fullscreen should stay at top of the app, so draging down already shows the last page we were.png`
- **Cause:** `/playing` is its own route outside `AppShell`; while it is open the previous
  page isn't rendered, so dragging down shows an empty background.
- **Fix:** the "background location" pattern. Opening the full player navigates to
  `/playing` with `state.background` = the current location; `App` renders the routes for
  the background location and the player as a fixed full-screen layer above them (phones
  and wide screens alike, so the behaviour is the same everywhere). Dragging down reveals
  the real page, scrolled where it was. Closing goes back in history. Opening `/playing`
  directly (reload, deep link) has no background: Home is rendered under it. While open,
  the page underneath is `inert` and doesn't scroll.
- **Files:** `app/Root.tsx`, `app/shortcuts.ts` (`closeFull`), `components/MiniPlayer.tsx`
  and `PlayerBar` (pass the background), `screens/Playing.tsx`, `styles/app.css`.

### [x] 8. Android back button behaves like the app's back (M)
- **Evidence:** `the back btn at the top works but now the native back btn from the phone, that today closes the app, and should have the same behaviour as the app's back btn.png`
- **Cause:** nothing handles the hardware/gesture back, so Android finishes the activity.
- **Fix:** add `@capacitor/app` (8.x) to `apps/mobile` and listen to `backButton`. In order:
  1. an open menu, dialog or the full player closes (the same as Escape / collapse);
  2. Reorder mode is cancelled;
  3. on a page with an app back button (playlist, group, artist, settings) it does what
     that button does (history, else the parent page);
  4. on a tab page other than Home it goes to Home;
  5. on Home it moves the app to the background (`App.minimizeApp()`), not exit, so
     playback can go on once the Media3 player lands.
  The steps are a small registry in the web app (`app/back.ts`: components that can
  consume back register while mounted), so the web build is unaffected.
- **Files:** `apps/mobile/package.json`, `apps/mobile/src/main.ts`, new `apps/web/src/app/back.ts`,
  `components/Menu.tsx`, the dialog host, `components/CollectionHeader.tsx`,
  `components/ReorderableList.tsx`, `screens/Playing.tsx`; `npx cap sync`.

### [x] 9. Sorting: a sort menu on Songs and Playlist, synced to the account (L)
- **Evidence:** `the order feature needs a complete refactor, first this option should exits for both songs page and playlist songs list, and should be a menu, were we can order automaticy by name, artist or duration, ASC and DESC, or a custom order that exist today.png`
- **Decision (user, 2026-10-29):** the sort is a view setting saved on the account, so
  every device shows the same sort. It never rewrites the custom order.
- **Request:** one **Sort** menu on Songs and on each playlist: **Custom order** (today's),
  **Name**, **Artist**, **Duration**, each A→Z / Z→A (shortest / longest first).
- **Server:**
  - Library sort: a new `songs_sort` field in `Preferences` (default `custom`), saved by
    the existing `PUT /me/preferences` with its revision and `preferences_changed` event.
  - Playlist sort: a `sort` column on `playlists` (default `custom`), set by the playlist
    update endpoint; the change is a playlist revision, so it syncs like a rename.
  - Values: `custom`, `name_asc`, `name_desc`, `artist_asc`, `artist_desc`,
    `duration_asc`, `duration_desc`; anything else is `invalid_input`. A migration adds
    both with defaults; older clients ignore the new fields.
- **Core:** `sortTracks(tracks, sort, artistName, locale)`: accent and case-blind
  collation (`Intl.Collator`), songs without an artist last, ties keep the custom order.
  `libraryOrder` / `playlistTracks` callers that show or play a list use it; the group
  queue follows each playlist's sort. Unit tests for every value and the tie rule.
- **Web:**
  - A **Sort** button (sort icon + the current choice, e.g. "Name A→Z") at the start of
    the list, beside the search on Songs and in the list toolbar on Playlist, on every
    device. It opens a menu with the seven choices, the current one checked.
  - **Reorder** moves into the same menu, under Custom order, and is only offered when
    the sort is Custom (dragging a sorted list would mean nothing). The separate Reorder
    button on Songs and the ⋯ menu item on Playlist go; Group keeps Reorder in its ⋯
    menu (groups have no sort).
  - Playing follows the shown order; Move to top / bottom in the song menu appear only
    in Custom order.
  - Changing the sort is a normal mutation (R-MUT-2): shown once the server accepts it,
    an error toast otherwise.
- **Files:** server `internal/catalog` (docs, handlers, playlist update, migration, tests);
  `packages/core` (`api/types.ts`, a new `sort.ts` + test, selectors, i18n `sort.*`);
  web `screens/Songs.tsx`, `screens/Playlist.tsx`, new `components/SortMenu.tsx`,
  `components/ReorderableList.tsx`, `components/SongRow.tsx`, `styles/app.css`; the
  desktop/Android shell only proxies, so no Go change there beyond the shared types.

---

## Testing

On the phone through `make mobile-phone`, at 390 px and 360 px. Wide screens are checked
in the desktop app for regressions (#2, #3, #7, #9 change them too). Unit tests: the sort
(#9, core) and the server's sort validation and sync events (Go). E2E (`make e2e-web`):
pick a sort on Songs, see it on a second device; open and close the full player.

## Follow-ups from the phone test (2026-11-14)

- [x] **Add playlists → New playlist:** the group's picker gets a **New playlist…** entry; the
  New playlist dialog goes back to the picker with the new playlist ticked and the earlier
  ticks kept (`createPlaylist.returnTo`, as New group does for Add to groups).
- [x] **Sort in the playlist's ⋯ menu (phones):** the Sort button above the list goes; ⋯ gets
  **Sort** (showing the current choice), which opens the same sort menu, Reorder included
  under Custom order. Wide screens and Songs keep the Sort button.
- [x] **Full player drag:** on phones the layer no longer scrolls, so dragging down no longer
  shows a scrollbar that narrows the player.
- [x] **Reorder save sent stale revisions:** a save needing several moves got a 409 after the
  first one (only part of the order saved). Each move now uses the current revision
  (playlists and groups).
- [x] **Full player title:** one line on phones, a longer name ends in "…" (was two lines);
  the cover's bottom shadow is lighter (0.9 → 0.6 opacity, every screen size).
