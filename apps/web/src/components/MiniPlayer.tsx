import { Link } from 'react-router';
import { usePlayer } from '../app/hooks';
import { useT } from '../app/i18n';
import { player } from '../app/services';
import { useFullPlayerState } from '../app/shortcuts';
import { Icon } from './Icon';

/**
 * The persistent player on phones (designs/MiniPlayer): progress along the top,
 * the song (opens the full player) and play/pause. Hidden while nothing is
 * loaded. The wide player bar replaces it on wide screens.
 */
export function MiniPlayer() {
  const t = useT();
  const s = usePlayer();
  const full = useFullPlayerState();
  const cur = s.current;
  const playing = s.status === 'playing';
  const loading = s.status === 'loading';
  const lp = s.loadProgress;
  const pct = loading ? (lp && lp.total ? (lp.loaded / lp.total) * 100 : 0) : s.durationSec > 0 ? (s.positionSec / s.durationSec) * 100 : 0;
  // Like most music apps, the bar appears once something is loaded.
  if (!cur) return null;
  const notice = s.notice === 'updated' ? t('player.noticeUpdatedShort') : s.notice === 'removed' ? t('player.noticeRemovedShort') : null;
  return (
    <div className="mini">
      <span className="mini-progress" aria-hidden="true" style={{ width: `${Math.min(100, pct)}%` }} />
      <Link to="/playing" state={full} className="mini-song" aria-label={t('player.open', { name: cur.name })}>
        <span className="mini-sleeve" aria-hidden="true">
          <Icon name="note" />
        </span>
        <span className="mini-text">
          <span className="mini-title ellipsis">{cur.name}</span>
          <span className={'mini-sub ellipsis' + (notice ? ' notice' : '')}>
            {notice && <Icon name="clock" size={14} />}
            {notice ?? cur.artist ?? t('common.noArtist')}
          </span>
        </span>
      </Link>
      <button type="button" className="pp" disabled={loading} aria-label={playing ? t('player.pause') : t('player.play')} onClick={() => void player.toggle()}>
        {playing ? <Icon name="pause" /> : <Icon name="play" />}
      </button>
    </div>
  );
}
