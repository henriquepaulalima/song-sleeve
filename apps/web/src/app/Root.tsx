import { StrictMode, useEffect, type ComponentType, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { setBaseBack } from './back';
import { backgroundOf, useShortcuts } from './shortcuts';
import '../styles/app.css';
import { DialogProvider } from './dialogs';
import { useSignal } from './hooks';
import { I18nProvider } from './i18n';
import { platform } from './platform';
import { updateRequired } from './services';
import { SessionProvider, useSession } from './session';
import { ToastProvider } from './toasts';
import { Spinner } from '../components/common';
import { SearchHost } from '../components/SearchPalette';
import AppShell from '../screens/AppShell';
import Artists from '../screens/Artists';
import Auth from '../screens/Auth';
import GroupPage from '../screens/Group';
import Home from '../screens/Home';
import Legal from '../screens/Legal';
import Library from '../screens/Library';
import { AcceptTerms, AccountDeleted, ComingSoon, NotFound, UpdateRequired } from '../screens/Misc';
import Playing from '../screens/Playing';
import PlaylistPage from '../screens/Playlist';
import Profile from '../screens/Profile';
import { ForgotPassword, ResetPassword } from '../screens/Recovery';
import Songs from '../screens/Songs';
import Start from '../screens/Start';

function Splash() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Spinner />
    </div>
  );
}

/** Signed-in routes. Nothing else is reachable until new terms are accepted (R-AUTH-10). */
function RequireAuth({ children }: { children: ReactNode }) {
  const { status, me } = useSession();
  const location = useLocation();
  if (status === 'loading') return <Splash />;
  if (status === 'deleted') return <AccountDeleted />;
  if (status !== 'signedIn' || !me) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (me.terms_outdated) return <AcceptTerms />;
  return (
    <>
      <ShortcutsHost />
      <SearchHost />
      {children}
    </>
  );
}

function ShortcutsHost() {
  useShortcuts();
  return null;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { status } = useSession();
  if (status === 'loading') return <Splash />;
  if (status === 'signedIn') return <Navigate to="/home" replace />;
  if (status === 'deleted') return <AccountDeleted />;
  return <>{children}</>;
}

const TABS = ['/home', '/library', '/songs', '/artists', '/profile'];

/** The parent of a page with a back button, for when there's no history to go back to. */
function parentOf(pathname: string): string | null {
  if (pathname.startsWith('/playlists/') || pathname.startsWith('/groups/')) return '/library';
  if (pathname.startsWith('/artists/')) return '/artists';
  if (pathname === '/settings') return '/profile';
  return null;
}

/**
 * Android back with nothing open (app/back.ts): a page with a back button does what
 * that button does; another tab goes to Home; Home (or a public page with no
 * history) lets the phone move the app to the background.
 */
function useBaseBack(pathname: string) {
  const navigate = useNavigate();
  useEffect(
    () =>
      setBaseBack(() => {
        const canGoBack = !!(window.history.state as { idx?: number } | null)?.idx;
        const parent = parentOf(pathname);
        if (parent) {
          if (canGoBack) navigate(-1);
          else navigate(parent, { replace: true });
          return true;
        }
        if (TABS.includes(pathname)) {
          if (pathname === '/home') return false;
          navigate('/home');
          return true;
        }
        if (canGoBack) {
          navigate(-1);
          return true;
        }
        return false;
      }),
    [navigate, pathname],
  );
}

/** The full player over the page; the page underneath handles sign-in (RequireAuth). */
function FullPlayerLayer() {
  const { status, me } = useSession();
  if (status !== 'signedIn' || !me || me.terms_outdated) return null;
  return (
    <div className="full-layer">
      <Playing />
    </div>
  );
}

function App({ extraRoutes, start }: { extraRoutes?: ReactNode; start?: ReactNode }) {
  const update = useSignal(updateRequired);
  const location = useLocation();
  // The full player is a layer over the page it was opened from (Home when opened
  // directly), so dragging it down shows that page, scrolled where it was.
  const full = location.pathname === '/playing';
  const under = full ? (backgroundOf(location) ?? { ...location, pathname: '/home', state: null }) : location;
  useBaseBack(under.pathname);
  useEffect(() => {
    if (!full) return;
    const root = document.documentElement;
    root.classList.add('full-open');
    return () => root.classList.remove('full-open');
  }, [full]);
  return (
    <>
      <div inert={full} style={{ display: 'contents' }}>
      <Routes location={under}>
        <Route path="/" element={<PublicOnly>{start ?? <Start />}</PublicOnly>} />
        <Route path="/login" element={<PublicOnly><Auth mode="login" /></PublicOnly>} />
        <Route path="/register" element={<PublicOnly><Auth mode="register" /></PublicOnly>} />
        <Route path="/forgot" element={<ForgotPassword />} />
        {/* Public for every account; never creates a web session (D-27). */}
        <Route path="/reset" element={<ResetPassword />} />
        <Route path="/coming-soon" element={<ComingSoon />} />
        <Route path="/legal/terms" element={<Legal doc="terms" />} />
        <Route path="/legal/privacy" element={<Legal doc="privacy" />} />
        <Route element={<RequireAuth><AppShell /></RequireAuth>}>
          <Route path="/home" element={<Home />} />
          <Route path="/library" element={<Library />} />
          <Route path="/songs" element={<Songs />} />
          <Route path="/artists" element={<Artists />} />
          <Route path="/artists/:id" element={<Artists />} />
          <Route path="/playlists/:id" element={<PlaylistPage />} />
          <Route path="/groups/:id" element={<GroupPage />} />
          <Route path="/profile" element={<Profile />} />
          {extraRoutes}
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      </div>
      {full && <FullPlayerLayer />}
      {update && (platform.UpdateRequired ? <platform.UpdateRequired /> : <UpdateRequired />)}
    </>
  );
}

/** The app with its providers; the web and the desktop pick the router and add their own pieces (extras). */
export function Root({ Router, extraRoutes, start, extras }: { Router: ComponentType<{ children: ReactNode }>; extraRoutes?: ReactNode; start?: ReactNode; extras?: ReactNode }) {
  return (
    <StrictMode>
      <Router>
        <I18nProvider>
          <ToastProvider>
            <SessionProvider>
              <DialogProvider>
                <App extraRoutes={extraRoutes} start={start} />
                {extras}
              </DialogProvider>
            </SessionProvider>
          </ToastProvider>
        </I18nProvider>
      </Router>
    </StrictMode>
  );
}
