import { useState } from 'react';
import { useCatalog } from '../app/hooks';
import { useT } from '../app/i18n';
import { api, catalog, markDeletedHere } from '../app/services';
import { useErrorText, useToasts } from '../app/toasts';
import { Alert, Dialog } from '../components/common';
import { Icon } from '../components/Icon';

/**
 * Delete the songs selected on Songs (§7.8, as Delete song for each): synced and
 * syncing songs leave the cloud, every device and all playlists (they need a
 * connection); songs only on this device leave Song Sleeve here and their files
 * stay. Songs on this device go first, so they're gone even offline. A failure
 * stops there and leaves the rest selected to try again.
 */
export default function DeleteSongsDialog({ trackIds, onDone, onClose }: { trackIds: string[]; onDone?: () => void; onClose: () => void }) {
  const t = useT();
  const errorText = useErrorText();
  const toasts = useToasts();
  const cat = useCatalog();
  const tracks = trackIds.map((id) => cat.tracks.get(id)).filter((x) => x != null);
  const local = tracks.filter((x) => x.device?.local);
  const cloud = tracks.filter((x) => !x.device?.local);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string | null>(null);
  if (tracks.length === 0) return null;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    let waiting = 0;
    let n = 0;
    try {
      for (const track of [...local, ...cloud]) {
        const r = await api.mutate<{ deleted: boolean }>('DELETE', `/me/tracks/${track.id}?reason=delete`);
        if (r.deleted) {
          markDeletedHere(track.id);
          catalog.removeTrack(track.id);
        } else {
          waiting++;
        }
        setDone(++n);
      }
      if (waiting) toasts.show(t('select.deleteWaiting', { n: waiting }));
      onDone?.();
      onClose();
    } catch (e) {
      // What's deleted is gone from the catalog; the rest stays selected.
      setError(`${t('select.deleteStopped', { n: tracks.length - n })} ${errorText(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog role="alertdialog" onClose={onClose} hideClose width={540} labelledBy="del-songs-t" describedBy="del-songs-d">
      <span aria-hidden="true" className="danger-icon">
        <Icon name="trash" size={26} />
      </span>
      <h1 id="del-songs-t" className="dialog-title" style={{ marginTop: 16, fontSize: 26, fontStretch: '112%', padding: 0 }}>
        {t('select.deleteTitle', { n: tracks.length })}
      </h1>
      <div id="del-songs-d" style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 16, lineHeight: 1.5, color: 'var(--text-soft)' }}>
        {cloud.length > 0 && <p style={{ margin: 0 }}>{t('select.deleteCloud', { n: cloud.length })}</p>}
        {local.length > 0 && <p style={{ margin: 0 }}>{t('select.deleteLocal', { n: local.length })}</p>}
      </div>
      <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--muted-2)' }}>{cloud.length ? t('delete.footSynced') : t('delete.footLocal')}</p>
      {busy && (
        <p role="status" style={{ margin: '12px 0 0', fontSize: 14, color: 'var(--muted)' }}>
          {t('select.deleting', { done, n: tracks.length })}
        </p>
      )}
      {error && (
        <div style={{ marginTop: 12 }}>
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="dialog-actions" style={{ marginTop: 26 }}>
        <button type="button" className="btn btn-secondary btn-md" onClick={onClose} disabled={busy} data-autofocus>
          {t('common.cancel')}
        </button>
        <button type="button" className="btn btn-primary btn-md" disabled={busy} onClick={() => void confirm()}>
          {t('select.deleteN', { n: tracks.length })}
        </button>
      </div>
    </Dialog>
  );
}
