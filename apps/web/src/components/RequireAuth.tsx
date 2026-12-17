import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Emblem } from './ui';

function OpeningSession() {
  return (
    <div className="grid min-h-dvh place-items-center bg-jbj-ivory px-6" role="status" aria-live="polite">
      <div className="animate-fade-in flex flex-col items-center text-center">
        <Emblem className="h-12 w-12 text-jbj-emerald" />
        <div className="mt-3 font-display text-[26px] leading-none font-semibold text-jbj-charcoal">JBJ</div>
        <p className="mt-2 text-[12.5px] text-jbj-muted">Opening your family desk…</p>
      </div>
    </div>
  );
}

/**
 * Every screen except /join and /signin needs an active session. The API is
 * still the authority: this only decides what to show while we find out.
 */
export default function RequireAuth() {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <OpeningSession />;
  if (!user) {
    return <Navigate to="/signin" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}
