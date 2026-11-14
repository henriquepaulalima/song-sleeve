import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { groupQueue, playlistSongs, type Group, type Playlist, type Track } from '@song-sleeve/core';
import { useDialogs } from '../app/dialogs';
import { useT } from '../app/i18n';
import { catalog, player } from '../app/services';
import { Menu, MenuDivider, MenuItem, useContextMenu, type MenuAnchor } from './Menu';
import type { IconName } from './Icon';
import { SongMenu } from './SongRow';

/** Plays a playlist from the top, in the player's shuffle mode. */
export function playPlaylist(p: Playlist): void {
  const ids = playlistSongs(catalog.getState(), p.id).map((x) => x.id);
  if (ids.length) void player.playList(ids, null, { kind: 'playlist', id: p.id, label: p.name });
}

/** Plays every song of a group's playlists, each once. */
export function playGroup(g: Group): void {
  const ids = groupQueue(catalog.getState(), g.id);
  if (ids.length) void player.playList(ids, null, { kind: 'group', id: g.id, label: g.name });
}

/**
 * A playlist's own menu: the page's ⋯ button and right-click on its card or
 * sidebar link. Right-click menus start with Play.
 */
/** Items a page adds to a collection's menu (its own page: Reorder, Add songs…). */
export interface ExtraItem {
  icon: IconName;
  label: string;
  sub?: string;
  disabled?: boolean;
  onSelect: () => void;
}

export function PlaylistMenu({ playlist, anchor, onClose, withPlay, align, extra = [] }: { playlist: Playlist; anchor: MenuAnchor; onClose: () => void; withPlay?: boolean; align?: 'start' | 'end'; extra?: ExtraItem[] }) {
  const t = useT();
  const dialogs = useDialogs();
  const go = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <Menu anchor={anchor} onClose={onClose} label={t('playlist.options')} width={260} align={align}>
      {withPlay && <MenuItem icon="play" label={t('common.play')} onSelect={go(() => playPlaylist(playlist))} />}
      <MenuItem icon="pencil" label={t('playlist.rename')} onSelect={go(() => dialogs.open({ kind: 'renamePlaylist', id: playlist.id }))} />
      <MenuItem icon="folderPlus" label={t('playlist.addToGroups')} onSelect={go(() => dialogs.open({ kind: 'addToGroups', playlistId: playlist.id }))} />
      {extra.map((x) => (
        <MenuItem key={x.label} icon={x.icon} label={x.label} sub={x.sub} disabled={x.disabled} onSelect={go(x.onSelect)} />
      ))}
      <MenuDivider />
      <MenuItem icon="trash" label={t('playlist.delete')} sub={t('playlist.deleteSub')} danger onSelect={go(() => dialogs.open({ kind: 'deletePlaylist', id: playlist.id }))} />
    </Menu>
  );
}

/** A group's own menu: the page's ⋯ button and right-click on its card or sidebar link. */
export function GroupMenu({ group, anchor, onClose, withPlay, extra = [] }: { group: Group; anchor: MenuAnchor; onClose: () => void; withPlay?: boolean; extra?: ExtraItem[] }) {
  const t = useT();
  const dialogs = useDialogs();
  const go = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <Menu anchor={anchor} onClose={onClose} label={t('group.options')} width={260}>
      {withPlay && <MenuItem icon="play" label={t('common.play')} onSelect={go(() => playGroup(group))} />}
      <MenuItem icon="pencil" label={t('group.rename')} onSelect={go(() => dialogs.open({ kind: 'renameGroup', id: group.id }))} />
      {extra.map((x) => (
        <MenuItem key={x.label} icon={x.icon} label={x.label} sub={x.sub} disabled={x.disabled} onSelect={go(x.onSelect)} />
      ))}
      <MenuDivider />
      <MenuItem icon="trash" label={t('group.delete')} sub={t('group.deleteSub')} danger onSelect={go(() => dialogs.open({ kind: 'deleteGroup', id: group.id }))} />
    </Menu>
  );
}

export type ContextItem = { kind: 'playlist'; playlist: Playlist } | { kind: 'group'; group: Group } | { kind: 'song'; track: Track; onPlay: () => void };

/**
 * Gives a card or link a right-click menu: its children receive the handler to
 * put on their root element. The menu opens at the pointer and starts with Play.
 */
export function WithContextMenu({ item, children }: { item: ContextItem; children: (onContextMenu: (e: ReactMouseEvent) => void) => ReactNode }) {
  const { at, onContextMenu, close } = useContextMenu();
  return (
    <>
      {children(onContextMenu)}
      {at && item.kind === 'playlist' && <PlaylistMenu playlist={item.playlist} anchor={at} onClose={close} withPlay />}
      {at && item.kind === 'group' && <GroupMenu group={item.group} anchor={at} onClose={close} withPlay />}
      {at && item.kind === 'song' && <SongMenu track={item.track} ctx={{}} anchor={at} onClose={close} onPlay={item.onPlay} />}
    </>
  );
}
