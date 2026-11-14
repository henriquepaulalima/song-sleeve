import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { artistTracks, artistsByName, searchCatalog, songCountByArtist, type Artist } from '@song-sleeve/core';
import { useDialogs } from '../app/dialogs';
import { useCatalog, useCatalogSelect, useCurrentTrackId, useNarrow, usePlayerValue } from '../app/hooks';
import { useT } from '../app/i18n';
import { player } from '../app/services';
import { tipFor } from '../app/shortcuts';
import { CollectionHeader } from '../components/CollectionHeader';
import { EmptyState, SearchField } from '../components/common';
import { Icon } from '../components/Icon';
import { Menu, MenuDivider, MenuItem } from '../components/Menu';
import { AddSongsButton, PageHeader } from '../components/PageHeader';
import { SyncControl } from '../components/SyncControl';
import { IncrementalList } from '../components/ReorderableList';
import { SongRow, songColumns } from '../components/SongRow';

/**
 * designs/WebArtists: the account's artists; an artist page lists its songs in
 * library order. Phones (designs/Artists, Artist): the list on /artists, the
 * artist alone on /artists/:id.
 */
export default function Artists() {
  const narrow = useNarrow();
  const { id } = useParams();
  if (!narrow) return <WideArtists />;
  return id ? <PhoneArtist id={id} /> : <PhoneArtistList />;
}

function WideArtists() {
  const t = useT();
  const navigate = useNavigate();
  const dialogs = useDialogs();
  const { id } = useParams();
  const s = useCatalog();
  const nowPlaying = useCurrentTrackId();
  const artists = useCatalogSelect((st) => artistsByName(st));
  const counts = useCatalogSelect((st) => songCountByArtist(st));
  const selected = (id && s.artists.get(id)) || artists[0];
  const songs = useCatalogSelect((st) => (selected ? artistTracks(st, selected.id) : []), [selected?.id]);

  if (artists.length === 0) {
    return (
      <>
        <PageHeader title={t('artists.title')} sub={t('count.artists', { n: 0 })} actions={headerActions(undefined)} />
        <EmptyState icon="artist" title={t('artists.empty')} body={t('artists.emptyBody')} />
      </>
    );
  }
  const ids = songs.map((x) => x.id);
  const count = selected ? (counts.get(selected.id) ?? 0) : 0;
  const play = (start: string | null) => selected && void player.playList(ids, start, { kind: 'artist', id: selected.id, label: selected.name });

  return (
    <>
      {/* Add songs fills in the selected artist; the switch is the library's (no per-artist scope). */}
      <PageHeader title={t('artists.title')} sub={t('count.artists', { n: artists.length })} actions={headerActions(selected?.id)} />
      <div style={{ marginTop: 24, display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <ul aria-label={t('artists.title')} style={{ flex: '1 1 260px', maxWidth: '100%', listStyle: 'none', margin: 0, padding: 8, borderRadius: 20, background: 'var(--well)', display: 'flex', flexDirection: 'column', gap: 2, maxHeight: '70vh', overflowY: 'auto' }}>
          {artists.map((a) => {
            const on = a.id === selected?.id;
            return (
              <li key={a.id}>
                <button
                  type="button"
                  aria-current={on}
                  onClick={() => navigate(`/artists/${a.id}`, { replace: !!id })}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 60, padding: '6px 12px 6px 8px', border: 0, borderRadius: 14, color: 'var(--white)', background: on ? 'var(--charcoal)' : 'transparent', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
                >
                  <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: '50%', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)', fontStretch: '125%', fontWeight: 800, fontSize: 17, background: on ? 'var(--sand)' : 'var(--charcoal)', color: on ? 'var(--ink)' : 'var(--sand)' }}>
                    {a.name.charAt(0).toUpperCase()}
                  </span>
                  <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                    <span className="ellipsis" style={{ fontSize: 15, fontWeight: on ? 700 : 500 }}>
                      {a.name}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--muted-2)' }}>{t('count.songs', { n: counts.get(a.id) ?? 0 })}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {selected && (
          <section aria-labelledby="art-name" style={{ flex: '999 1 560px', minWidth: 0 }}>
            <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20 }}>
              <ArtistRecord name={selected.name} />
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                <div className="kicker">{t('artists.kicker')}</div>
                <h2 id="art-name" style={{ margin: '6px 0 0', fontFamily: 'var(--font-display)', fontStretch: '112%', fontWeight: 800, fontSize: 34, letterSpacing: '-0.02em', lineHeight: 1.1, overflowWrap: 'anywhere' }}>
                  {selected.name}
                </h2>
                <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--muted)' }}>{t('artists.order', { count: t('count.songs', { n: count }) })}</p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button type="button" className="btn btn-primary" disabled={songs.length === 0} onClick={() => play(null)}>
                  <Icon name="play" size={18} />
                  {t('common.play')}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" style={{ minHeight: 44 }} onClick={() => dialogs.open({ kind: 'renameArtist', id: selected.id })}>
                  <Icon name="pencil" size={16} />
                  {t('common.rename')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ minHeight: 44 }}
                  disabled={count > 0}
                  title={count > 0 ? t('artists.deleteHint') : undefined}
                  onClick={() => dialogs.open({ kind: 'deleteArtist', id: selected.id })}
                >
                  <Icon name="trash" size={16} />
                  {t('common.delete')}
                </button>
              </div>
            </header>
            {count > 0 && <p style={{ margin: '14px 0 0', fontSize: 13, color: 'var(--muted-2)' }}>{t('artists.deleteHint')}</p>}
            {songs.length === 0 ? (
              <EmptyState title={t('artists.noSongs')} action={<Link to="/songs" className="btn btn-secondary">{t('nav.songs')}</Link>} />
            ) : (
              <div className="table-scroll" style={{ marginTop: 18 }}>
                <div className="song-table" style={{ '--table-min': '560px' } as React.CSSProperties}>
                  <div aria-hidden="true" className="grid-head" style={{ gridTemplateColumns: songColumns(false, false) }}>
                    <span className="th">{t('songs.colTitle')}</span>
                    <span className="th">{t('songs.colStatus')}</span>
                    <span className="th" style={{ textAlign: 'right' }}>
                      {t('songs.colTime')}
                    </span>
                    <span />
                  </div>
                  <IncrementalList
                    items={songs}
                    getId={(x) => x.id}
                    label={t('artists.songsBy', { name: selected.name })}
                    render={(x) => <SongRow track={x} playing={x.id === nowPlaying} onPlay={() => play(x.id)} ctx={{ showArtist: false }} />}
                  />
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}

function headerActions(artistId: string | undefined) {
  return (
    <>
      <SyncControl spec={{ scope: 'library' }} />
      <AddSongsButton artistId={artistId} />
    </>
  );
}

/** The artist's record: a vinyl with the initial on the label. */
function ArtistRecord({ name, size = 116 }: { name: string; size?: number }) {
  return (
    <span aria-hidden="true" className="vinyl" style={{ position: 'relative', width: size, height: size, flex: 'none', boxShadow: '0 18px 30px -14px rgba(0,0,0,.85)' }}>
      <span style={{ position: 'absolute', width: size * 0.48, height: size * 0.48, borderRadius: '50%', background: 'var(--sand)', color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)', fontStretch: '125%', fontWeight: 800, fontSize: size * 0.2, zIndex: 1 }}>
        {name.charAt(0).toUpperCase()}
      </span>
    </span>
  );
}

/** designs/Artists: every artist, filtered by the smart search ("beatles" finds The Beatles). */
function PhoneArtistList() {
  const t = useT();
  const s = useCatalog();
  const artists = useCatalogSelect((st) => artistsByName(st));
  const counts = useCatalogSelect((st) => songCountByArtist(st));
  const [query, setQuery] = useState('');
  const shown = useMemo<Artist[]>(() => {
    if (!query.trim()) return artists;
    return searchCatalog(s, query, { perKind: artists.length }).artist.map((h) => s.artists.get(h.id)).filter((a): a is Artist => !!a);
  }, [s, query, artists]);

  return (
    <>
      <PageHeader className="songs-head" title={t('artists.title')} sub={t('count.artists', { n: artists.length })} actions={<AddSongsButton round />} />
      {artists.length === 0 ? (
        <EmptyState icon="artist" title={t('artists.empty')} body={t('artists.emptyBody')} />
      ) : (
        <>
          <div className="songs-tools">
            <SearchField label={t('common.search')} placeholder={t('artists.searchPlaceholder')} value={query} onChange={setQuery} maxWidth={9999} />
            <div className="songs-sync">
              <SyncControl spec={{ scope: 'library' }} />
            </div>
          </div>
          {shown.length === 0 ? (
            <EmptyState title={t('state.noResults', { query })} />
          ) : (
            <ul aria-label={t('artists.title')} className="artist-list">
              {shown.map((a) => (
                <li key={a.id}>
                  <Link to={`/artists/${a.id}`} className="artist-row">
                    <span aria-hidden="true" className="artist-initial">
                      {a.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="artist-text">
                      <span className="ellipsis artist-name">{a.name}</span>
                      <span className="artist-count">{t('count.songs', { n: counts.get(a.id) ?? 0 })}</span>
                    </span>
                    <Icon name="chevronRight" size={20} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

/** designs/Artist: the shared details header, Play and Shuffle, the songs. */
function PhoneArtist({ id }: { id: string }) {
  const t = useT();
  const dialogs = useDialogs();
  const s = useCatalog();
  const nowPlaying = useCurrentTrackId();
  const shuffle = usePlayerValue((p) => p.shuffle);
  const artist = s.artists.get(id);
  const songs = useCatalogSelect((st) => artistTracks(st, id), [id]);
  const [menu, setMenu] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);

  if (!artist) {
    return <EmptyState icon="artist" title={t('artists.empty')} action={<Link to="/artists" className="btn btn-secondary">{t('artists.title')}</Link>} />;
  }
  const ids = songs.map((x) => x.id);
  const play = (start: string | null) => void player.playList(ids, start, { kind: 'artist', id: artist.id, label: artist.name });
  const close = () => setMenu(false);

  return (
    <>
      <CollectionHeader
        crumbs={[]}
        back="/artists"
        art={<ArtistRecord name={artist.name} size={150} />}
        kicker={t('artists.kicker')}
        title={artist.name}
        meta={<span>{t('artists.order', { count: t('count.songs', { n: songs.length }) })}</span>}
        add={<AddSongsButton round artistId={artist.id} />}
        menu={
          <>
            <button ref={menuBtn} type="button" className="round-btn" aria-haspopup="menu" aria-expanded={menu} aria-label={t('artists.options')} onClick={() => setMenu((m) => !m)} style={menu ? { background: 'var(--well)' } : undefined}>
              <Icon name="more" />
            </button>
            {menu && (
              <Menu anchor={menuBtn} onClose={close} label={t('artists.options')} width={280}>
                <MenuItem icon="pencil" label={t('common.rename')} onSelect={() => (close(), dialogs.open({ kind: 'renameArtist', id: artist.id }))} />
                <MenuDivider />
                <MenuItem
                  icon="trash"
                  label={t('common.delete')}
                  sub={songs.length > 0 ? t('artists.deleteHint') : undefined}
                  danger
                  disabled={songs.length > 0}
                  onSelect={() => (close(), dialogs.open({ kind: 'deleteArtist', id: artist.id }))}
                />
              </Menu>
            )}
          </>
        }
      />
      <div className="coll-ctrls">
        <button type="button" className="btn btn-primary" disabled={songs.length === 0} onClick={() => play(null)}>
          <Icon name="play" size={18} />
          {t('common.play')}
        </button>
        <button type="button" className={'round-btn' + (shuffle ? ' toggle-on' : '')} aria-label={t('player.shuffle')} aria-pressed={shuffle} data-tip={tipFor('shuffle', t)} onClick={() => player.setShuffle(!shuffle)}>
          <Icon name="shuffle" size={20} />
        </button>
      </div>
      {songs.length === 0 ? (
        <EmptyState title={t('artists.noSongs')} action={<Link to="/songs" className="btn btn-secondary">{t('nav.songs')}</Link>} />
      ) : (
        <div className="song-table" style={{ marginTop: 22 }}>
          <IncrementalList
            items={songs}
            getId={(x) => x.id}
            label={t('artists.songsBy', { name: artist.name })}
            render={(x) => <SongRow track={x} playing={x.id === nowPlaying} onPlay={() => play(x.id)} ctx={{ showArtist: false }} />}
          />
        </div>
      )}
    </>
  );
}
