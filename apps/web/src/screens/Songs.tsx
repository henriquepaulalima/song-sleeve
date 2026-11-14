import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { asListSort, foldText, formatClock, librarySongs, type MessageKey, type Track } from '@song-sleeve/core';
import { useActions } from '../app/actions';
import { useBackLayer } from '../app/back';
import { useDialogs } from '../app/dialogs';
import { useCatalog, useCatalogSelect, useCurrentTrackId, useUploads } from '../app/hooks';
import { useT } from '../app/i18n';
import { platform } from '../app/platform';
import { player, uploads } from '../app/services';
import { EmptyState, SearchField } from '../components/common';
import { Icon } from '../components/Icon';
import { Menu, MenuDivider, MenuItem } from '../components/Menu';
import { AddSongsButton, PageHeader } from '../components/PageHeader';
import { SyncControl } from '../components/SyncControl';
import { ReorderBar, ReorderableList, useReorder } from '../components/ReorderableList';
import { SortMenu } from '../components/SortMenu';
import { SongRow, StatusBadge, songColumns } from '../components/SongRow';
import type { UploadItem } from '../upload/uploader';

export function SongTableHead({ grip, artist }: { grip: boolean; artist: boolean }) {
  const t = useT();
  return (
    <div aria-hidden="true" className="grid-head" style={{ gridTemplateColumns: songColumns(grip, artist) }}>
      {grip && <span />}
      <span className="th">{t('songs.colTitle')}</span>
      {artist && <span className="th">{t('songs.colArtist')}</span>}
      <span className="th">{t('songs.colStatus')}</span>
      <span className="th" style={{ textAlign: 'right' }}>
        {t('songs.colTime')}
      </span>
      <span />
    </div>
  );
}

/** A song this tab is uploading that has no track document yet, or whose sync failed (R-CLOUD-9). */
function UploadRow({ item }: { item: UploadItem }) {
  const t = useT();
  const reason = item.reason ? t(`reason.${item.reason}` as MessageKey) : '';
  const label = item.status === 'failed' ? t('sync.failed', { reason }) : item.status === 'queued' ? t('status.queued') : t('status.syncing', { pct: Math.floor((item.confirmed / item.facts.byteSize) * 100) });
  return (
    <div className="song-row" style={{ gridTemplateColumns: songColumns(false, true) }}>
      <span className="song-main" style={{ paddingLeft: 8, cursor: 'default' }}>
        <span aria-hidden="true" className="song-thumb">
          <Icon name={item.status === 'failed' ? 'alert' : 'cloudUp'} />
        </span>
        <span className="ellipsis">{item.name}</span>
      </span>
      <span className="ellipsis" style={{ color: 'var(--muted)' }}>
        {item.artist?.name ?? ''}
      </span>
      <span style={{ minWidth: 0 }}>
        <StatusBadge label={label} kind={item.status === 'failed' ? 'alert' : 'progress'} icon={item.status === 'failed' ? 'alert' : item.status === 'queued' ? 'clock' : 'cloudUp'} />
      </span>
      <span className="mono" style={{ textAlign: 'right', fontSize: 13, color: 'var(--muted)' }}>
        {formatClock(item.facts.durationMs / 1000)}
      </span>
      <span style={{ display: 'flex' }}>
        {item.status === 'failed' ? (
          <button type="button" className="icon-btn" aria-label={t('common.tryAgain')} title={t('common.tryAgain')} onClick={() => uploads.retry(item.id)}>
            <Icon name="retry" size={18} />
          </button>
        ) : item.status === 'queued' ? (
          <button type="button" className="icon-btn" aria-label={t('menu.cancelSync')} title={t('menu.cancelSync')} onClick={() => uploads.cancelQueued(item.id)}>
            <Icon name="close" size={18} />
          </button>
        ) : null}
      </span>
      {item.status === 'failed' && (
        <button type="button" className="sr-only" onClick={() => uploads.dismiss(item.id)}>
          {t('common.close')}
        </button>
      )}
    </div>
  );
}

/**
 * designs/WebSongs (designs/Songs on phones): every song in library order, synced
 * songs only on the web. Phones also filter by name and artist here.
 */
/**
 * Selection mode's bar (sticky like Reorder's): how many, select all or clear,
 * and a menu with what to do with them.
 */
function SelectBar({ count, allShown, onAll, onClear, onAdd, onDelete, onDone }: { count: number; allShown: boolean; onAll: () => void; onClear: () => void; onAdd: () => void; onDelete: () => void; onDone: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const go = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div className="select-bar" role="toolbar" aria-label={t('select.start')}>
      <span role="status" className="select-count">
        {t('select.count', { n: count })}
      </span>
      <button type="button" className="link-btn select-all" onClick={allShown ? onClear : onAll}>
        {allShown ? t('select.clear') : t('select.all')}
      </button>
      <button ref={btn} type="button" className="round-btn select-more" aria-haspopup="menu" aria-expanded={open} aria-label={t('select.actions')} onClick={() => setOpen((o) => !o)}>
        <Icon name="more" />
      </button>
      {open && (
        <Menu anchor={btn} onClose={() => setOpen(false)} label={t('select.actions')} width={260}>
          <MenuItem icon="playlistAdd" label={t('select.addToPlaylist')} disabled={!count} onSelect={go(onAdd)} />
          <MenuItem icon="trash" label={t('select.delete')} disabled={!count} danger onSelect={go(onDelete)} />
          <MenuDivider />
          <MenuItem icon="close" label={t('common.cancel')} onSelect={go(onDone)} />
        </Menu>
      )}
    </div>
  );
}

export default function Songs() {
  const t = useT();
  const dialogs = useDialogs();
  const actions = useActions();
  const s = useCatalog();
  const nowPlaying = useCurrentTrackId();
  // As shown: the library order, or the account's sort (Reorder only in the library order).
  const order = useCatalogSelect((st) => librarySongs(st));
  const sort = asListSort(s.preferences.songs_sort);
  const items = useUploads();
  const pendingUploads = items.filter((i) => i.status !== 'done' && !(i.trackId && s.tracks.has(i.trackId)));
  const webFailed = items.filter((i) => i.status === 'failed').length;
  const syncing = order.filter((x) => x.state === 'pending_upload').length;
  // Installed apps: songs only on this device, and their queued or failed syncs.
  const localOnly = order.filter((x) => x.device?.local);
  const failed = webFailed + localOnly.filter((x) => x.device?.sync_state === 'sync_failed' || x.device?.sync_state === 'needs_attention').length;
  const queued = items.filter((i) => i.status === 'queued').length + localOnly.filter((x) => x.device?.sync_state === 'queued').length;
  const failedLocal = localOnly.filter((x) => x.device?.sync_state === 'sync_failed' || x.device?.sync_state === 'needs_attention').map((x) => x.id);
  const retryAll = () => {
    uploads.retryAllFailed();
    if (failedLocal.length) void platform.local?.retry(failedLocal, t);
  };
  const [query, setQuery] = useState('');
  const reorder = useReorder(order, (x) => x.id, (x, after, before) => actions.moveTrack(x, after, before));
  // Reorder mode works on the whole library: the search is cleared and disabled.
  const q = reorder.draft ? '' : foldText(query);
  const shown = q ? order.filter((x) => foldText(x.name).includes(q) || (x.artist_id ? foldText(s.artists.get(x.artist_id)?.name ?? '').includes(q) : false)) : order;
  const ids = order.map((x) => x.id);
  const play = (id: string) => void player.playList(ids, id, { kind: 'songs', label: t('source.library') });

  // Selection mode: pick songs to add to playlists or delete together. Deleted
  // songs drop out of the selection; back or ✕ ends it.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const selectedIds = order.filter((x) => picked.has(x.id)).map((x) => x.id);
  const allShown = shown.length > 0 && shown.every((x) => picked.has(x.id));
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };
  useBackLayer(stopSelecting, selecting);
  // Unticking the last song ends the selection (it started with one ticked).
  const hadSome = useRef(false);
  useEffect(() => {
    if (!selecting) hadSome.current = false;
    else if (selectedIds.length > 0) hadSome.current = true;
    else if (hadSome.current) stopSelecting();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selecting, selectedIds.length]);
  const startSelecting = (id?: string) => {
    reorder.cancel();
    setSelecting(true);
    setPicked(new Set(id ? [id] : []));
  };
  const toggle = (id: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const selectBtn = (
    <button type="button" className={'round-btn select-mode-btn' + (selecting ? ' toggle-on' : '')} aria-label={t('select.start')} aria-pressed={selecting} data-tip={t('select.start')} disabled={!!reorder.draft || order.length === 0} onClick={() => (selecting ? stopSelecting() : startSelecting())}>
      <Icon name="select" size={20} />
    </button>
  );

  // Opened from search with ?focus=<id>: scroll to that song and flash it once.
  const [params, setParams] = useSearchParams();
  const focus = params.get('focus');
  useEffect(() => {
    if (!focus) return;
    // The list may render the row a frame or two later (it grows to include it).
    let frame = 0;
    let tries = 0;
    const tick = () => {
      const row = document.querySelector<HTMLElement>(`[data-track-id="${CSS.escape(focus)}"]`);
      if (!row) {
        if (tries++ < 30) frame = requestAnimationFrame(tick);
        return;
      }
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      row.classList.remove('flash');
      void row.offsetWidth;
      row.classList.add('flash');
      setParams({}, { replace: true });
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [focus, order.length, setParams]);

  const addBtn = <AddSongsButton />;
  // Sorted on another device mid-reorder: the draft no longer matches the order shown.
  useEffect(() => {
    if (sort !== 'custom') reorder.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort]);
  const sortMenu = (
    <SortMenu value={sort} disabled={!!reorder.draft} onChange={(v) => void actions.setSongsSort(v, s.preferences)} onReorder={order.length > 1 ? () => (setQuery(''), stopSelecting(), reorder.start()) : undefined} />
  );
  const sub = [t('count.songs', { n: order.length }), localOnly.length ? t('songs.localOnly', { n: localOnly.length }) : null, syncing + queued + failed > 0 ? t('songs.syncSummary', { syncing, queued, failed }) : null].filter(Boolean).join(' · ');

  return (
    <>
      <PageHeader
        className="songs-head"
        title={t('songs.title')}
        sub={sub}
        actions={
          <>
            <span className="wide-contents">
              {failed > 0 && (
                <button type="button" className="btn btn-sand" onClick={retryAll}>
                  <Icon name="retry" size={16} strokeWidth={2.4} />
                  {t('songs.retryFailed')}
                </button>
              )}
              <SyncControl spec={{ scope: 'library' }} />
              {selectBtn}
              {sortMenu}
              {!selecting && addBtn}
            </span>
            {!selecting && <AddSongsButton round />}
          </>
        }
      />
      <div className="only-narrow songs-tools">
        <div className="songs-search">
          <SearchField label={t('common.search')} placeholder={t('songs.searchPlaceholder')} value={reorder.draft ? '' : query} onChange={setQuery} maxWidth={9999} disabled={!!reorder.draft} />
          {sortMenu}
        </div>
        <div className="songs-sync">
          <SyncControl spec={{ scope: 'library' }} />
          {failed > 0 && (
            <button type="button" className="btn btn-sand btn-md" onClick={retryAll}>
              <Icon name="retry" size={16} strokeWidth={2.4} />
              {t('songs.retryFailedShort')}
            </button>
          )}
        </div>
      </div>

      <ReorderBar r={reorder} />
      {selecting && (
        <SelectBar
          count={selectedIds.length}
          allShown={allShown}
          onAll={() => setPicked((p) => new Set([...p, ...shown.map((x) => x.id)]))}
          onClear={() => setPicked(new Set())}
          onAdd={() => dialogs.open({ kind: 'addTracksToPlaylists', trackIds: selectedIds, onDone: stopSelecting })}
          onDelete={() => dialogs.open({ kind: 'deleteSongs', trackIds: selectedIds, onDone: stopSelecting })}
          onDone={stopSelecting}
        />
      )}

      {order.length === 0 && pendingUploads.length === 0 ? (
        <EmptyState icon="note" title={t('state.noSongs')} body={t('state.noSongsBody')} action={addBtn} />
      ) : (
        <div className="table-scroll" style={{ marginTop: 22 }}>
          <div className="song-table">
            <SongTableHead grip={!!reorder.draft} artist />
            {pendingUploads.length > 0 && (
              <ol aria-label={t('songs.uploading')} className="song-list">
                {pendingUploads.map((i) => (
                  <li key={i.id}>
                    <UploadRow item={i} />
                  </li>
                ))}
              </ol>
            )}
            <ReorderableList<Track>
              items={shown}
              revealId={focus}
              getId={(x) => x.id}
              getName={(x) => x.name}
              draft={reorder.draft}
              onDraftChange={reorder.setDraft}
              canMove={!q && sort === 'custom'}
              label={t('songs.listLabel')}
              onMove={(x, after, before) => actions.moveTrack(x, after, before)}
              renderRow={(x, h) => (
                <SongRow
                  track={x}
                  playing={x.id === nowPlaying}
                  onPlay={() => play(x.id)}
                  ctx={{
                    grip: h.grip,
                    moveToTop: h.moveToTop,
                    moveToBottom: h.moveToBottom,
                    reordering: !!reorder.draft,
                    selection: selecting ? { selected: picked.has(x.id), toggle: () => toggle(x.id) } : undefined,
                    onLongPress: () => startSelecting(x.id),
                  }}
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
