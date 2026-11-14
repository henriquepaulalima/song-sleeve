import { useEffect, useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useCatalog, useSignal } from '../app/hooks';
import { useT } from '../app/i18n';
import { online } from '../app/services';
import { useSession } from '../app/session';
import { EmptyState, SkeletonRows } from '../components/common';
import { Icon } from '../components/Icon';
import { MiniPlayer } from '../components/MiniPlayer';
import { PlayerBar } from '../components/PlayerBar';
import { Sidebar } from '../components/Sidebar';
import { TabBar } from '../components/TabBar';

/** Window scroll per page on phones; kept across the full player, which is outside the shell. */
const scrollPositions = new Map<string, number>();

/**
 * The app shell (§8.2): sidebar, page and player bar on wide screens; on phones
 * the page, the mini player and the bottom tab bar (designs/TabBar, MiniPlayer).
 */
export default function AppShell() {
  const t = useT();
  const isOnline = useSignal(online);
  const s = useCatalog();
  const { catalogError, retryCatalog } = useSession();
  // Wide screens scroll the page inside the shell, so a new page starts at the top.
  // Phones scroll the window: each page keeps its own position, so coming back to a
  // tab finds it where it was, and any other page starts at the top.
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    window.scrollTo({ top: scrollPositions.get(pathname) ?? 0 });
    // Recorded while scrolling: at the moment of leaving, the browser may already
    // have clamped the offset to the next page's height.
    const onScroll = () => scrollPositions.set(pathname, window.scrollY);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pathname]);
  useEffect(() => {
    main.current?.scrollTo({ top: 0 });
  }, [pathname]);
  return (
    <div className="shell">
      {!isOnline && (
        <div role="status" className="banner">
          <Icon name="wifiOff" />
          {t('state.offline')} · <span style={{ fontWeight: 500 }}>{t('state.offlineBody')}</span>
        </div>
      )}
      <div className="shell-body">
        <div className="shell-side">
          <Sidebar />
        </div>
        <main ref={main} className="shell-main">
          <div className="content">
            {catalogError && !s.loaded ? (
              <EmptyState
                icon="alert"
                title={t('state.loadError')}
                action={
                  <button type="button" className="btn btn-secondary" onClick={retryCatalog}>
                    {t('common.tryAgain')}
                  </button>
                }
              />
            ) : !s.loaded ? (
              <>
                <div className="skeleton" style={{ width: '40%', height: 34 }} />
                <div className="skeleton" style={{ width: '25%', height: 14, marginTop: 10 }} />
                <SkeletonRows rows={5} />
              </>
            ) : (
              <Outlet />
            )}
          </div>
        </main>
      </div>
      <div className="shell-player">
        <div className="only-wide">
          <PlayerBar />
        </div>
        <div className="only-narrow">
          <MiniPlayer />
          <TabBar />
        </div>
      </div>
    </div>
  );
}
