import { NavLink, useLocation } from 'react-router';
import type { MessageKey } from '@song-sleeve/core';
import { useT } from '../app/i18n';
import { Icon, type IconName } from './Icon';

/** Which tab a page belongs to: playlists and groups live in Library, Settings in Profile. */
const TABS: { to: string; icon: IconName; label: MessageKey; also: string[] }[] = [
  { to: '/home', icon: 'home', label: 'nav.home', also: [] },
  { to: '/library', icon: 'grid', label: 'nav.library', also: ['/playlists/', '/groups/'] },
  { to: '/songs', icon: 'songs', label: 'nav.songs', also: [] },
  { to: '/artists', icon: 'artist', label: 'nav.artists', also: [] },
  { to: '/profile', icon: 'profile', label: 'nav.profile', also: ['/settings'] },
];

/**
 * The bottom navigation on phones (designs/TabBar); the sidebar replaces it on wide
 * screens. Tapping the current tab scrolls its page to the top.
 */
export function TabBar() {
  const t = useT();
  const { pathname } = useLocation();
  return (
    <nav className="tabbar" aria-label={t('nav.main')}>
      {TABS.map((tab) => {
        const current = pathname.startsWith(tab.to) || tab.also.some((p) => pathname.startsWith(p));
        return (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={'tab' + (current ? ' current' : '')}
            aria-current={current ? 'page' : undefined}
            onClick={(e) => {
              // Tapping the tab of the page already open scrolls it to the top.
              if (pathname !== tab.to) return;
              e.preventDefault();
              const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
            }}
          >
            <span className="tab-bar" aria-hidden="true" />
            <Icon name={tab.icon} />
            <span>{t(tab.label)}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
