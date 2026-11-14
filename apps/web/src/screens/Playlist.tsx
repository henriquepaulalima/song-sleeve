import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { asListSort, formatLength, groupsOfPlaylist, playlistSongs, totalDurationMs, type MessageKey, type Track } from '@song-sleeve/core';
import { useActions } from '../app/actions';
import { useDialogs } from '../app/dialogs';
import { useCatalog, useCatalogSelect, useCurrentTrackId, useNarrow, usePlayerValue } from '../app/hooks';
import { useI18n } from '../app/i18n';
import { player } from '../app/services';
import { tipFor } from '../app/shortcuts';
import { CollectionHeader, type Crumb } from '../components/CollectionHeader';
import { PlaylistMenu } from '../components/CollectionMenus';
import { EmptyState } from '../components/common';
import { Icon } from '../components/Icon';
import { Menu, MenuItem } from '../components/Menu';
import { ReorderBar, ReorderableList, useReorder } from '../components/ReorderableList';
import { SortMenu, SortMenuList } from '../components/SortMenu';
import { PlaylistHero } from '../components/Sleeves';
import { SongRow } from '../components/SongRow';
import { SyncControl } from '../components/SyncControl';
import { SongTableHead } from './Songs';

/**
 * designs/WebPlaylist (the shared details header on phones): songs in playlist
 * order, synced songs only on the web. Reorder is a mode, from the Sort menu
 * (in the ⋯ menu on phones).
 */
export default function PlaylistPage() {
  const { t, locale } = useI18n();
  const { id = '' } = useParams();
  const { state } = useLocation();
  const actions = useActions();
  const s = useCatalog();
  const nowPlaying = useCurrentTrackId();
  const shuffle = usePlayerValue((p) => p.shuffle);
  const playlist = s.playlists.get(id);
  // As shown: the playlist's order, or its sort (Reorder only in its order).
  const tracks = useCatalogSelect((st) => playlistSongs(st, id), [id]);
  const sort = asListSort(playlist?.sort);
  const groups = useCatalogSelect((st) => groupsOfPlaylist(st, id), [id]);
  const [menu, setMenu] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const dialogs = useDialogs();
  const narrow = useNarrow();
  const reorder = useReorder(tracks, (x) => x.id, (x, after, before) => actions.movePlaylistSong(playlist!, x.id, after, before));
  // Sorted on another device mid-reorder: the draft no longer matches the order shown.
  useEffect(() => {
    if (sort !== 'custom') reorder.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort]);

  if (!playlist) {
    return <EmptyState icon="playlist" title={t('playlist.notFound')} action={<Link to="/library" className="btn btn-secondary">{t('nav.library')}</Link>} />;
  }
  const ids = tracks.map((x) => x.id);
  // Play uses the player's shuffle mode; the shuffle button only toggles it.
  const play = (start: string | null) => void player.playList(ids, start, { kind: 'playlist', id: playlist.id, label: playlist.name });
  // Opened from a group, the breadcrumb goes back to that group.
  const fromGroup = s.groups.get((state as { fromGroup?: string } | null)?.fromGroup ?? '');
  const playBtn = (
    <button type="button" className="btn btn-primary" disabled={tracks.length === 0} onClick={() => play(null)}>
      <Icon name="play" size={18} />
      {t('common.play')}
    </button>
  );
  const shuffleBtn = (
    <button type="button" className={'round-btn' + (shuffle ? ' toggle-on' : '')} aria-label={t('player.shuffle')} aria-pressed={shuffle} data-tip={tipFor('shuffle', t)} onClick={() => player.setShuffle(!shuffle)}>
      <Icon name="shuffle" size={20} />
    </button>
  );
  const crumbs: Crumb[] = [
    { label: t('common.breadcrumbLibrary'), to: '/library' },
    fromGroup ? { label: fromGroup.name, to: `/groups/${fromGroup.id}` } : { label: t('library.chipPlaylists'), to: '/library?show=playlists' },
    { label: playlist.name },
  ];

  return (
    <>
      <CollectionHeader
        crumbs={crumbs}
        back={fromGroup ? `/groups/${fromGroup.id}` : '/library'}
        art={<PlaylistHero songs={tracks.length} />}
        kicker={t('playlist.kicker')}
        title={playlist.name}
        meta={
          <>
            <span>
              {t('count.songs', { n: tracks.length })}
              {tracks.length > 0 && ` · ${formatLength(locale, totalDurationMs(tracks))}`}
            </span>
            {/* Phones show only the count and length. */}
            {groups.length > 0 && !narrow && (
              <>
                <span aria-hidden="true">·</span>
                <span>{t('playlist.in')}</span>
                {groups.map((g) => (
                  <Link key={g.id} to={`/groups/${g.id}`} className="coll-pill">
                    {g.name}
                  </Link>
                ))}
              </>
            )}
          </>
        }
        sync={<SyncControl spec={{ scope: 'playlist', id: playlist.id }} />}
        menu={
          <>
            <button ref={menuBtn} type="button" className="round-btn" aria-haspopup="menu" aria-expanded={menu} aria-label={t('playlist.options')} onClick={() => setMenu((m) => !m)} style={menu ? { background: 'var(--well)' } : undefined}>
              <Icon name="more" />
            </button>
            {menu && (
              <PlaylistMenu
                playlist={playlist}
                anchor={menuBtn}
                onClose={() => setMenu(false)}
                extra={[
                  { icon: 'playlistAdd', label: t('playlist.addExisting'), sub: t('playlist.addExistingSub'), onSelect: () => dialogs.open({ kind: 'addSongsToPlaylist', playlistId: playlist.id }) },
                  // Phones: the sort choices live here, not above the list.
                  ...(narrow && tracks.length > 0 ? [{ icon: 'sort' as const, label: t('sort.label'), sub: t(`sort.${sort}` as MessageKey), disabled: !!reorder.draft, onSelect: () => setSortOpen(true) }] : []),
                ]}
              />
            )}
            {sortOpen && <SortMenuList anchor={menuBtn} value={sort} onChange={(v) => void actions.setPlaylistSort(playlist, v)} onReorder={tracks.length > 1 ? reorder.start : undefined} onClose={() => setSortOpen(false)} />}
          </>
        }
      />

      {narrow ? (
        // Phones: sync on the left; Shuffle and Play on the right.
        <div className="coll-ctrls">
          <SyncControl compact spec={{ scope: 'playlist', id: playlist.id }} />
          <span className="ctrls-end">
            {shuffleBtn}
            {playBtn}
          </span>
        </div>
      ) : (
        <div className="coll-ctrls">
          {playBtn}
          {shuffleBtn}
          <AddToPlaylistButton playlistId={playlist.id} name={playlist.name} />
        </div>
      )}
      {tracks.length > 0 && !narrow && (
        <div className="list-tools">
          <SortMenu value={sort} disabled={!!reorder.draft} onChange={(v) => void actions.setPlaylistSort(playlist, v)} onReorder={tracks.length > 1 ? reorder.start : undefined} />
        </div>
      )}
      <ReorderBar r={reorder} />

      {tracks.length === 0 ? (
        <EmptyState
          title={t('playlist.empty')}
          action={<AddToPlaylistButton playlistId={playlist.id} name={playlist.name} primary />}
        />
      ) : (
        <div className="table-scroll" style={{ marginTop: 22 }}>
          <div className="song-table">
            <SongTableHead grip={!!reorder.draft} artist />
            <ReorderableList<Track>
              items={tracks}
              getId={(x) => x.id}
              getName={(x) => x.name}
              draft={reorder.draft}
              onDraftChange={reorder.setDraft}
              label={t('playlist.listLabel', { name: playlist.name })}
              lead={narrow ? <AddToPlaylistButton playlistId={playlist.id} name={playlist.name} row /> : undefined}
              onMove={(x, after, before) => actions.movePlaylistSong(playlist, x.id, after, before)}
              renderRow={(x, h) => (
                <SongRow
                  track={x}
                  playing={x.id === nowPlaying}
                  onPlay={() => play(x.id)}
                  ctx={{ grip: h.grip, playlist, moveToTop: sort === 'custom' ? h.moveToTop : undefined, moveToBottom: sort === 'custom' ? h.moveToBottom : undefined, reordering: !!reorder.draft }}
                  dragging={h.dragging}
                />
              )}
            />
          </div>
        </div>
      )}
    </>
  );
}

/**
 * "Add songs" on a playlist: new files from this computer (the playlist already
 * checked in Add songs), or songs already in the library.
 */
function AddToPlaylistButton({ playlistId, name, primary, row }: { playlistId: string; name: string; primary?: boolean; row?: boolean }) {
  const { t } = useI18n();
  const dialogs = useDialogs();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const go = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <>
      {row ? (
        // Phones: the first row of the list.
        <button ref={btn} type="button" className="add-row" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span className="add-row-icon" aria-hidden="true">
            <Icon name="plus" size={22} strokeWidth={2.4} />
          </span>
          {t('playlist.addSongs')}
        </button>
      ) : (
      <button
        ref={btn}
        type="button"
        className={primary ? 'btn btn-primary' : 'btn btn-secondary btn-sm'}
        style={primary ? undefined : { minHeight: 44, ...(open ? { background: 'var(--hover)' } : null) }}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="plus" size={16} />
        {t('playlist.addSongs')}
        <Icon name="chevronDown" size={16} />
      </button>
      )}
      {open && (
        <Menu anchor={btn} onClose={() => setOpen(false)} label={t('playlist.addSongs')} width={300} align="start">
          <MenuItem icon="file" label={t('playlist.addFiles')} sub={t('playlist.addFilesSub', { name })} onSelect={go(() => dialogs.open({ kind: 'addSongs', playlistIds: [playlistId] }))} />
          <MenuItem icon="playlistAdd" label={t('playlist.addExisting')} sub={t('playlist.addExistingSub')} onSelect={go(() => dialogs.open({ kind: 'addSongsToPlaylist', playlistId }))} />
        </Menu>
      )}
    </>
  );
}
