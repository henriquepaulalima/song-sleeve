import type { ReactNode } from 'react';
import { useDialogs } from '../app/dialogs';
import { useT } from '../app/i18n';
import { Icon } from './Icon';

/**
 * The header shared by Songs, Artists and Library (designs/proposals/Round2
 * #headers): title and subtitle, then the page's actions at the end.
 */
export function PageHeader({ title, sub, actions, className }: { title: string; sub: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={'page-head' + (className ? ' ' + className : '')}>
      <div style={{ minWidth: 0 }}>
        <h1 className="page-title">{title}</h1>
        <p className="page-sub">{sub}</p>
      </div>
      {actions && <div className="page-acts">{actions}</div>}
    </header>
  );
}

/**
 * "Add songs", optionally with a playlist checked or an artist filled in. round:
 * the orange + beside the title on phones (designs/Songs).
 */
export function AddSongsButton({ playlistIds, artistId, round }: { playlistIds?: string[]; artistId?: string; round?: boolean }) {
  const t = useT();
  const dialogs = useDialogs();
  if (round) {
    return (
      <button type="button" className="add-round only-narrow" aria-label={t('home.addSongs')} onClick={() => dialogs.open({ kind: 'addSongs', playlistIds, artistId })}>
        <Icon name="plus" size={24} strokeWidth={2.4} />
      </button>
    );
  }
  return (
    <button type="button" className="btn btn-primary" onClick={() => dialogs.open({ kind: 'addSongs', playlistIds, artistId })}>
      <Icon name="plus" size={18} strokeWidth={2.4} />
      {t('home.addSongs')}
    </button>
  );
}
