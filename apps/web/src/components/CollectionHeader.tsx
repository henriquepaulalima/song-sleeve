import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useNarrow } from '../app/hooks';
import { useT } from '../app/i18n';
import { Icon } from './Icon';

export interface Crumb {
  label: string;
  to?: string;
}

/**
 * The header of a playlist, group or artist page.
 *
 * Wide screens (designs/proposals/Round2 #collections): back button and
 * breadcrumb, big art with the name beside it, sync and ⋯ at the end.
 *
 * Phones (one style for the three pages): back on the left, ⋯ on the right
 * (the artist page also has the orange +); the art centred with the kind, the
 * name and the details under it. The playback controls go below in both, in
 * `.coll-ctrls`; on phones the page puts its sync switch there, so `sync` shows
 * on wide screens only. Once the header and the controls under it have scrolled
 * away, a compact bar (back, the title, ⋯) appears at the top, like Spotify's.
 */
export function CollectionHeader({
  crumbs,
  back,
  art,
  kicker,
  title,
  meta,
  sync,
  menu,
  add,
}: {
  crumbs: Crumb[];
  back: string;
  art: ReactNode;
  kicker: string;
  title: string;
  meta: ReactNode;
  sync?: ReactNode;
  /** The ⋯ button with its menu. */
  menu: ReactNode;
  /** Phones: the orange + (AddSongsButton round); the artist page only. */
  add?: ReactNode;
}) {
  const t = useT();
  const navigate = useNavigate();
  const narrow = useNarrow();
  // Back in history when the app has some, otherwise up to the parent page.
  const goBack = () => ((window.history.state as { idx?: number } | null)?.idx ? navigate(-1) : navigate(back));
  const headRef = useRef<HTMLElement>(null);
  const stuck = useScrolledPast(headRef, narrow);

  if (narrow) {
    const backBtn = (
      <button type="button" className="round-btn" aria-label={t('common.back')} onClick={goBack}>
        <Icon name="chevronLeft" size={22} />
      </button>
    );
    return (
      <>
        <div className="dh-bar">
          {backBtn}
          <span className="dh-acts">
            {add}
            {/* The ⋯ (and its menu) lives in one bar at a time. */}
            {stuck ? <span className="dh-slot" aria-hidden="true" /> : menu}
          </span>
        </div>
        <div className={'dh-sticky' + (stuck ? ' on' : '')} aria-hidden={!stuck} inert={!stuck}>
          {backBtn}
          <span className="dh-sticky-title ellipsis">{title}</span>
          {stuck ? menu : <span className="dh-slot" />}
        </div>
        <header className="dh" ref={headRef}>
          <div className="dh-art">{art}</div>
          <div className="kicker">{kicker}</div>
          <h1 className="page-title dh-title">{title}</h1>
          <div className="coll-meta dh-meta">{meta}</div>
        </header>
      </>
    );
  }
  return (
    <>
      <nav aria-label={t('common.breadcrumb')} className="crumbs">
        <button type="button" className="crumb-back" aria-label={t('common.back')} data-tip={t('common.back')} onClick={goBack}>
          <Icon name="chevronLeft" size={18} />
        </button>
        {crumbs.map((c, i) => (
          <span key={i} className="crumb">
            {i > 0 && (
              <span aria-hidden="true" className="crumb-sep">
                /
              </span>
            )}
            {c.to ? <Link to={c.to}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
          </span>
        ))}
      </nav>
      <header className="coll-head">
        {art}
        <div className="coll-info">
          <div className="kicker">{kicker}</div>
          <h1 className="page-title">{title}</h1>
          <div className="coll-meta">{meta}</div>
        </div>
        <div className="coll-end">
          {sync}
          {menu}
        </div>
      </header>
    </>
  );
}

/**
 * True once the header and the controls row after it (its next sibling) have
 * scrolled under the top of the screen, i.e. only the list is showing.
 */
function useScrolledPast(ref: React.RefObject<HTMLElement | null>, active: boolean): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!active) return setPast(false);
    let frame = 0;
    const check = () => {
      frame = 0;
      const head = ref.current;
      if (!head) return;
      const last = head.nextElementSibling ?? head;
      // What the bar covers (it keeps its box while hidden): status bar + bar.
      const covered = head.parentElement?.querySelector('.dh-sticky')?.getBoundingClientRect().bottom ?? 64;
      setPast(last.getBoundingClientRect().bottom <= covered);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onScroll);
    };
  }, [ref, active]);
  return past;
}
