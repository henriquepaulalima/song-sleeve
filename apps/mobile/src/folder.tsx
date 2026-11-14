/**
 * Android's Song Sleeve folder (§9.5, §8.3 "Android folder setup"): a folder the
 * user creates or selects at the top of the phone's storage, granted once through
 * the system picker. Until it's chosen the app shows the setup screen; once chosen
 * (or changed) the folder check fills it with the synced songs.
 */
import { useEffect, useState } from 'react';
import { ApiError } from '@song-sleeve/core';
import { useI18n } from '@web/app/i18n';
import { useSession } from '@web/app/session';
import { useToasts } from '@web/app/toasts';
import { Icon } from '@web/components/Icon';
import { refreshShellState } from '@desktop/services';
import { Core, local } from './bridge';

type FolderState = { granted: boolean; path: string };

/** The picker; rejects with code unusable_folder or no_access, resolves on cancel too. */
async function choose(): Promise<FolderState> {
  const r = await Core.chooseFolder();
  // Fill (or refill) the folder; needs a connection, the next catch-up does it otherwise.
  void local('POST', '/check-folder')
    .catch((e) => console.warn('folder check after choosing the folder', e))
    .finally(() => void refreshShellState().catch(() => undefined));
  return r;
}

function problemText(e: unknown, t: ReturnType<typeof useI18n>['t']): string | null {
  const code = (e as { code?: string })?.code;
  if (code === 'unusable_folder') return t('folder.unusable');
  if (code === 'no_access') return t('folder.noAccess');
  return e instanceof ApiError ? null : t('error.generic');
}

/** Settings' Change folder: the same picker; the new folder is filled again. */
export const changeFolder = async (): Promise<FolderState | null> => {
  const before = await Core.folderStatus();
  const after = await choose();
  return after.path !== before.path ? after : null;
};

export function FolderGate() {
  const { t } = useI18n();
  const { status } = useSession();
  const toasts = useToasts();
  const [state, setState] = useState<FolderState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status !== 'signedIn') return;
    void Core.folderStatus().then(setState);
  }, [status]);

  if (status !== 'signedIn' || !state || state.granted) return null;

  const pick = async () => {
    setBusy(true);
    try {
      setState(await choose());
    } catch (e) {
      const text = problemText(e, t);
      if (text) toasts.show(text, { kind: 'alert' });
      else toasts.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="folder-gate" role="dialog" aria-modal="true" aria-labelledby="folder-gate-title">
      <span className="folder-gate-icon" aria-hidden="true">
        <Icon name="folderOpen" size={40} />
      </span>
      <h1 id="folder-gate-title" className="page-title">
        {t('folder.setupTitle')}
      </h1>
      <p className="folder-gate-body">{t('folder.setupBody')}</p>
      <p className="folder-gate-body">{t('folder.setupHow')}</p>
      <p className="alert" role="note">
        <Icon name="alert" />
        <span>{t('settings.folderWarn')}</span>
      </p>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void pick()}>
        <Icon name="folderOpen" size={18} />
        {t('folder.choose')}
      </button>
    </div>
  );
}
