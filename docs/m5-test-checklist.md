# M5 exit tests on the phone (Android)

The M5 list of §12.1: the M4 list on Android, plus push, background work, the
native player and the download rules. The Go core is shared with the desktop, so
its logic is covered by the integration tests (`make e2e`: `internal/device`,
`internal/shell`, the server's `internal/e2e`); this list is what only the phone
proves: Android documents, the folder without a watcher, the native player, push,
WorkManager, Doze and the purge.

Run with `make api` and `make mobile-phone` (debug build). Phone: SM-G990E.
Mark each item `[x]` when it passes, or note what failed.

## Already confirmed on the phone (2026-11-14)

- [x] Folder setup; synced songs download into `Song Sleeve/<account>`.
- [x] Add files / Add folder, playback of local and synced songs, Change folder,
      staying signed in after a force-close (step 1).
- [x] Native player: background, lock screen, notification, headset, interruptions (step 2).
- [x] A push with the app swiped away: the phone catches up in the background (step 3).
- [x] Add songs on phones, selection mode (add to playlists, delete).

## Local songs and mixed playlists

- [ ] Imported songs survive a restart; nothing is copied into `Song Sleeve` on import.
- [ ] Airplane mode: import, edit name and artist, add to a playlist, reorder and
      delete a local song all work; the song's file is still in its folder afterwards.
- [ ] A playlist with a synced and a local song shows both on the phone and only
      the synced one on the desktop; syncing the local song puts it there in the
      same position.

## Sync from the phone

- [ ] Sync a local song: it uploads (notification "Transferring 1 song…"), then
      plays from the `Song Sleeve` copy; the original file is untouched.
- [ ] Cancel a sync in progress: the song is local again and the copy is gone.
- [ ] Auto-sync on (library): a song imported later syncs by itself.
- [ ] Start a sync of several songs and switch apps: it finishes in the background.

## Files and the folder check (no watcher on Android: checks run on open and resume)

- [ ] With the Files app, delete a synced song's file in `Song Sleeve`, then reopen
      Song Sleeve: it's downloaded again.
- [ ] Copy any file into the account folder, reopen: it's deleted.
- [ ] Rename a mirror file, reopen: it's renamed back.
- [ ] Settings > Check Songs folder reports what it did.
- [ ] Move or delete the original of an imported song: it shows Needs attention ·
      Relink; Relink to the same file fixes it silently.
- [ ] Airplane mode, then delete a mirror by hand and reopen: nothing is deleted,
      the song shows Needs download until the connection returns.

## Network and storage (D-30)

- [ ] On mobile data, a song synced from the desktop shows Needs download ·
      Waiting for Wi-Fi; on Wi-Fi it downloads, also with the app swiped away.
- [ ] Settings > Download synced songs over mobile data on: it downloads on mobile data.
- [ ] Below 1 GB free, downloads pause with Not enough storage on this phone and
      resume when space returns. Simulated: push a large filler file with `adb` until
      free space is under 1 GB, then delete it.
- [ ] An interrupted download resumes by itself: airplane mode, or swipe the app
      away, in the middle of a download; it finishes once the network returns or
      the app opens again, with no duplicate or partial file left in `Song Sleeve`.

## Push and background (§7.10)

- [ ] App minimized but not playing: a rename on the desktop shows on the phone
      within seconds.
- [ ] App minimized while playing: same, and playback isn't interrupted.
- [ ] Doze: screen off, `adb shell dumpsys deviceidle force-idle`, then a change on
      the desktop; the phone has it when opened (it may arrive late; nothing is
      lost). `adb shell dumpsys deviceidle unforce` afterwards.
- [ ] Repeated pushes: three quick changes on the desktop with the app swiped away
      lead to one catch-up job, and with the app open the job never runs alongside
      the app's own reconciliation (`adb logcat`; §12.1).
- [ ] Force-stop Song Sleeve in Android settings, change something on the
      desktop, open the app: it catches up (Android delivers no push to a
      force-stopped app; this is expected).
- [ ] Battery saver on: changes still arrive when the app opens.

## Player

- [ ] Each format plays: MP3, AAC (.m4a), FLAC, WAV.
- [ ] A song that isn't downloaded yet streams and plays.
- [ ] Bluetooth: next and previous from the car or headphones go through the app's queue.
- [ ] Repeat one and shuffle behave the same from the lock screen as from the app.

## Accounts

- [ ] Log out (keep data), log back in: local songs and the folder are as before.
- [ ] Two accounts: log out, register or log in a second account; each sees only
      its songs, and each has its own subfolder in `Song Sleeve`.
- [ ] Log out and remove from this device: the warning shows; that account's
      subfolder and data are gone; imported files are untouched; the other
      account still works.
- [ ] Remove the last account: the app gives back its access to imported files,
      keeping only the folder's (Android doesn't show this; checked with
      `adb shell dumpsys activity permissions`).
- [ ] Delete the account from the desktop while the phone is closed: the phone
      erases that account (push), or on its next open.
