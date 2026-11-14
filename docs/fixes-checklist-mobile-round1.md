# Fixes checklist (Android test round 1)

Source: the user's test of the phone UI on a Samsung SM-G990E (Android 16) on
2026-10-28. Screenshots are in `bug-evidences/`, named after the problem.
Status: **implemented, waiting for the phone test** (2026-10-28).

Size: **S** = CSS or a few lines, **M** = one component, **L** = new feature or several files.

Everything here is the phone (narrow, ≤ 760 px) layout, which the web app on a phone
shares; wide screens don't change unless an item says so. The phone designs are in
`designs/` (no `Web` prefix); where the user's request differs from them, the request wins.

## Order

1. Quick fixes: #10, #3, #6, #11, #5
2. Shared pieces: #1 (sync control), #13 (add button), #14 (detail-page header)
3. Pages: #4 Home, #12 Artists, #14 Playlist / Group / Artist, #7 and #8 Profile
4. Interactions: #9 drag the player down, #2 reorder mode

---

### [x] 1. One sync control on every page (S)
- **Evidence:** `the sync indicator on all pages that have should follow the same style as the one in the artist page with a toggle and a info btn that opens the details dialog.png`
- **Request:** Songs shows the tile ("Library syncs automatically · Sync details"); the
  other pages show the Auto sync pill with its switch and ⓘ. Use the pill everywhere.
- **Cause:** Songs uses `SyncTile`, added for the phone in this round; the other pages
  use `SyncControl`.
- **Fix:** Songs renders `SyncControl` on phones too, under the search field; delete
  `SyncTile`, its CSS and the `sync.tile*` and `songs.tileSummary` messages. **Retry failed
  syncs** stays, as a sand button beside the pill, only when something failed.
- **Files:** `screens/Songs.tsx`, `components/SyncControl.tsx`, `styles/app.css`, i18n.

### [x] 2. Reordering is a mode, with Cancel and Save, on every device (L)
- **Evidence:** `reorder the songs should be an options disabled by default, when we start the ordering drag indicator appear, and a cancel and save btn too.png`
- **Request:** no drag handles by default. A **Reorder** action shows the handles and a
  bar with **Cancel** and **Save**. The same on desktop, web and phones (user's decision,
  2026-10-28). The order itself stays the account's: it lives on the server and every device
  shows it (R-ORG), so a saved order appears everywhere.
- **Cause:** every list in a fixed order (Songs, Playlist, Group's playlists) always shows
  handles, and each drop is sent to the server at once.
- **Fix:**
  - `ReorderableList` gets a `mode` prop. Off: no handles, rows play on tap. On: handles,
    rows don't play, a sticky bar at the top shows **Cancel** and **Save**.
  - In the mode, drops only change a local draft order. **Save** sends the moves one by one
    (`actions.moveTrack` / move playlist), stopping at the first error, then reloads from the
    catalog, so a partial save shows what was really saved (R-MUT-2: nothing is shown as saved
    before the server accepts it). **Cancel** drops the draft.
  - The mode starts from **Reorder** in the page's **…** menu (#14) on Playlist and Group,
    and from a **Reorder** button next to the search on Songs (on wide screens, in the page
    actions). Search is disabled while reordering. Leaving the page asks nothing and
    discards the draft.
  - Keyboard reordering (the handle's arrow keys and its move-to-top/bottom) works only in
    the mode too, so wide screens behave the same as phones.
  - **Move to top** / **Move to bottom** in the song menu keep working at once, as now.
- **Files:** `components/ReorderableList.tsx`, `screens/Songs.tsx`, `screens/Playlist.tsx`,
  `screens/Group.tsx`, `styles/app.css`, i18n (`reorder.start`, `reorder.save`,
  `reorder.cancel`, `reorder.saving`, `reorder.partial`).

### [x] 3. Remove the Shuffle / Repeat pills under the player wheel (S)
- **Evidence:** `remove shuffle and repeat indicators at the bottom.png`
- **Cause:** added this round from designs/Playing; the wheel's buttons already show both
  states.
- **Fix:** remove `.player-pills` and the `playing.on`, `playing.off` and
  `playing.repeatShort` messages.
- **Files:** `screens/Playing.tsx`, `styles/app.css`, i18n.

### [x] 4. Home: icon-only add button beside the brand (S)
- **Evidence:** `add song btn can stay at the side of Song Sleeve title, and can be a single add icon without text.png`
- **Request:** the orange **+** from Songs, on the brand's line. On this phone the text
  button wrapped under the brand.
- **Fix:** on phones Home uses `AddSongsButton round` (#13) instead of the text button; the
  header stays on one line.
- **Files:** `screens/Home.tsx`, `styles/app.css`.

### [x] 5. Tapping the current tab scrolls to the top (S)
- **Evidence:** `clicking once in a menu btn should navigate there, clicking in the same option already been there should scroll to top.png`
- **Request (clarified by the user):** navigation works; coming back to a tab keeps where the
  page was scrolled, which is right. Tapping the tab of the page already open should scroll
  it to the top.
- **Fix:** in `TabBar`, a tap on the current tab (the exact tab page, e.g. `/home`, not a
  detail page under it) cancels the navigation and scrolls the window to the top, smoothly
  unless reduced motion is on. From a detail page (an artist, a playlist) the tab still goes
  back to the tab's page.
- **Check while there:** each tab keeps its own scroll position (Home scrolled down, then
  Songs, then Home again). If the window offset is simply carried from page to page, so a
  new page can open mid-scroll, keep a per-page position instead: save it when leaving,
  restore it when coming back, start other pages at the top.
- **Files:** `components/TabBar.tsx`, `screens/AppShell.tsx`.

### [x] 6. Scrolling closes an open menu (S)
- **Evidence:** `scrolling after openning the options menu should close the menu.png`
- **Cause:** `Menu` closes on outside `mousedown` and Escape only. A touch scroll fires
  neither, so the menu stays where it was while the page moves under it.
- **Fix:** `Menu` also closes on an outside `pointerdown` and on the user's scroll gestures
  (`touchmove`, `wheel`) outside the menu. Not on `scroll` itself: the page also scrolls by
  itself (scroll anchoring when rows above change as songs sync), which closed menus under
  the e2e test. The bottom-sheet song menu from designs/SongMenu comes
  with the dialogs step, after this round.
- **Files:** `components/Menu.tsx`.

### [x] 7. Signed-in devices: one line each (M)
- **Evidence:** `devices list needs better alignment, single line for each with logout btn at the end.png`
- **Fix (designs/Profile):** each device is one row: icon, name and last-active, then
  **This device** (badge) or **Log out** (small outlined button) at the end. **Log out all
  devices** moves below the list as a full-width orange-outlined button. The rows don't wrap
  on phones; long names end in "…".
- **Files:** `screens/Profile.tsx`, `styles/app.css`.

### [x] 8. Sign-in & account buttons: clearly tappable, no cut text (M)
- **Evidence:** `sing-in and account session needs better alignment, texts no cutting and the btns should have a better style to indicate is cliable, not like this that is too discreat.png`
- **Cause:** the actions are dark, low-contrast blocks with one-line text, so "Log out and
  remove from this device" is cut.
- **Fix (designs/Profile):** full-width rows on the card colour with a visible border, icon,
  wrapping label, and a chevron at the end; "Log out and remove from this device" gets its
  subtitle ("Also deletes this phone's songs and data for this account") and an orange icon.
  **Delete account** stays a red text button below. Also from the design: a **Settings**
  gear at the top right of Profile, since phones have no sidebar.
- **Files:** `screens/Profile.tsx`, `styles/app.css`, i18n (`profile.removeSub`).

### [x] 9. Drag the full player down to minimize it (M)
- **Evidence:** `the now playing fullscreen should allow to minimize dragging to the bottom.png`
- **Fix:** on phones, a pointer drag that starts on the top part of the player (header and
  cover, not the seek bar or the wheel) moves the page down with the finger. Released past
  25% of the screen height, or flicked down fast, it slides out and closes (`closeFull`);
  otherwise it springs back. Reduced motion: no animation, same threshold. The collapse
  arrow stays.
- **Files:** `screens/Playing.tsx`, `styles/app.css`.

### [x] 10. No blue square when tapping (S)
- **Evidence:** `blue square indicator when clicking in btn.png`
- **Cause:** the WebView's default tap highlight (`-webkit-tap-highlight-color`) paints a
  blue box over the button's bounding box.
- **Fix:** `-webkit-tap-highlight-color: transparent` on `html`; buttons keep their own
  pressed (`:active`) state and the `:focus-visible` ring for keyboards.
- **Files:** `styles/app.css`.

### [x] 11. Library: create buttons and filter chips aligned (S)
- **Evidence:** `unalignned create btns and filter btns.png`
- **Cause:** the two create buttons are wider than half the screen at this font size, so the
  second runs past the right edge, and they don't line up with the chips above.
- **Fix:** the chips and the create buttons share the content width: chips in one row
  (`flex: 1` each), create buttons in a two-column grid with `minmax(0, 1fr)`, smaller
  padding and 14 px text, and "Playlist" / "Group" as the labels when space is short
  (`library.createPlaylistShort`, `library.createGroupShort`).
- **Files:** `screens/Library.tsx`, `styles/app.css`, i18n.

### [x] 12. Artists: a list first, then a details page (M)
- **Evidence:** `the artist page should be a list at first that after clicking in on of the artist will open a details page with the songs of that artist but a back btn to the list, and the list should have a smart search input like the songs list.png`
- **Cause:** the page is the desktop master–detail layout stacked: list, then the selected
  artist, on one page.
- **Fix (designs/Artists, designs/Artist):** on phones `/artists` shows only the list
  (rows with initial, name, song count and a chevron) and `/artists/:id` shows only the
  artist (#14 header). The list has a search field using the smart artist search
  (`searchArtists`: "beatles" finds "The Beatles", "metalica" finds "Metallica"), and its
  title has the count and the add button (#13).
- **Files:** `screens/Artists.tsx`, `styles/app.css`, i18n (`artists.searchPlaceholder`).

### [x] 13. Every "Add songs" is the orange + beside the title (S)
- **Evidence:** `all add song btns should follow the same pattern as the one from  the page songs, with icon only and at the side of the title.png`
- **Fix:** on phones Home (#4), Artists (#12), Playlist and Group (#14) use
  `AddSongsButton round`, keeping their preset (playlist checked, artist filled in). The
  text buttons and Playlist's "Add songs ▾" menu stay on wide screens; on phones the
  menu's "Add from library" moves into the page's **…** menu.
- **Files:** `components/PageHeader.tsx`, `components/CollectionHeader.tsx`, the four screens.

### [x] 14. Playlist, Group and Artist share one details header (M–L)
- **Evidence:** `all the details page (playlist, group, artist) should have the same style, icon at center, title  and details below options to edit on menu at the top at side of option to add new song.png`
- **Request:** the same header on the three pages: art centred, then the title and the
  details under it; edit options in a menu at the top, next to the add button.
- **Fix:** the phone variant of `CollectionHeader` (no separate `DetailHeader`), used by the
  three pages:
  - Top bar: back (to where the user came from: Library, Group, Artists) on the left; the
    orange **+** (#13) and the **…** menu on the right. The breadcrumb hides on phones.
  - Centred: the art (playlist mosaic, group folder, artist record), the kicker (PLAYLIST,
    GROUP, ARTIST), the title, the details (song count and length, "only on this phone"),
    and for playlists the "In Moods · Travel" group chips.
  - Under it: **Play** and **Shuffle**, and the sync pill (#1) for playlists and groups.
  - The **…** menu holds what is now in the page's buttons and menus: Rename, Delete,
    Reorder (#2), Add from library (playlists), and for groups Add playlist.
  - "Delete is available once no song uses this artist" moves into the menu item's
    disabled state, with its explanation as the item's subtitle.
- **Files:** `components/CollectionHeader.tsx`,
  `screens/Playlist.tsx`, `screens/Group.tsx`, `screens/Artists.tsx`, `styles/app.css`.

---

## Testing

Each item is checked on the phone through `make mobile-phone` with screenshots, at 390 px
and 360 px wide (the smallest common Android width). Wide screens are checked in the
desktop app for regressions. Unit tests cover the reorder draft (#2: order after moves,
cancel, partial save) and the artist search on the list (#12).
