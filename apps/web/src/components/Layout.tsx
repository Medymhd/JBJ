import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  CalendarDays,
  ChevronRight,
  Folder,
  Gift,
  Heart,
  Home,
  LayoutGrid,
  LogOut,
  MessageCircle,
  Search,
  Shield,
  Users
} from 'lucide-react';
import { ROLE_LABELS, canManageMembers } from '@jbj/shared';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { NotificationList } from '../lib/types';
import { Avatar, Button, Emblem, IconButton, cn } from './ui';
import PageLoading from './PageLoading';

const mainNav = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/community', label: 'Community', icon: Users },
  { to: '/directory', label: 'Directory', icon: LayoutGrid },
  { to: '/projects', label: 'Projects', icon: Folder },
  { to: '/events', label: 'Events', icon: CalendarDays },
  { to: '/give', label: 'Give', icon: Heart }
];

const connectNav = [
  { to: '/messages', label: 'Messages', icon: MessageCircle },
  { to: '/notifications', label: 'Notifications', icon: Bell }
];

interface ConnectBadges {
  messages: number;
  notifications: number;
}

/** Live unread counts for the sidebar, dock and topbar. Polled gently; refreshed by screens after actions. */
function useConnectBadges(): ConnectBadges {
  const messages = useQuery({
    queryKey: ['messages', 'unread'] as const,
    queryFn: async (): Promise<{ unread: number }> => unwrap(await api.GET('/api/messages/unread')),
    refetchInterval: 15_000
  });
  const notifications = useQuery({
    queryKey: ['notifications'] as const,
    queryFn: async (): Promise<NotificationList> => unwrap(await api.GET('/api/notifications')),
    refetchInterval: 20_000
  });
  return {
    messages: messages.data?.unread ?? 0,
    notifications: notifications.data?.unreadCount ?? 0
  };
}

function NavItems({ items, badges = {} }: { items: typeof mainNav; badges?: Record<string, number> }) {
  return (
    <>
      {items.map((item) => {
        const Icon = item.icon;
        const badge = badges[item.to] ?? 0;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={'end' in item ? item.end : undefined}
            className={({ isActive }) =>
              cn(
                'relative flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-semibold transition',
                isActive
                  ? 'bg-jbj-ivory/10 text-jbj-ivory shadow-[inset_0_0_0_1px_rgba(217,189,145,0.16)]'
                  : 'text-jbj-ivory/70 hover:bg-jbj-ivory/5 hover:text-jbj-ivory'
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive ? <span aria-hidden className="absolute top-1/2 left-0 h-4 w-[2px] -translate-y-1/2 rounded-full bg-jbj-gold" /> : null}
                <Icon className={cn('h-[15px] w-[15px]', isActive && 'text-jbj-gold')} strokeWidth={1.7} />
                {item.label}
                {badge > 0 ? (
                  <span className="ml-auto rounded-full bg-jbj-gold px-1.5 py-px text-[11.5px] font-extrabold text-[#3a2613] tabular-nums">
                    {badge > 99 ? '99+' : badge}
                  </span>
                ) : null}
              </>
            )}
          </NavLink>
        );
      })}
    </>
  );
}

function Sidebar({ badges }: { badges: ConnectBadges }) {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <aside className="app-sidebar relative hidden w-[204px] shrink-0 flex-col bg-jbj-deep px-3.5 pt-[22px] pb-4 text-jbj-ivory min-[900px]:flex">
      {/* On shorter windows the menu scrolls here; the profile row below stays pinned and reachable. */}
      <div className="sidebar-scroll relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pr-0.5">
        <div className="sidebar-head relative z-10 flex items-center gap-2.5 px-1.5 pb-6">
          <Emblem className="h-[30px] w-[30px] shrink-0 text-jbj-gold" draw />
          <div>
            <div className="font-display text-[28px] leading-none font-bold tracking-wide">JBJ</div>
            <div className="mt-1 text-[10.5px] tracking-[0.16em] text-jbj-ivory/60 uppercase">Jamnagar Baloch Jammat</div>
          </div>
        </div>

        <nav className="sidebar-menu relative z-10 grid gap-1" aria-label="Main">
          <div className="px-2.5 pt-1 pb-1.5 text-[10.5px] font-bold tracking-[0.17em] text-jbj-ivory/45 uppercase">Your Jammat</div>
          <NavItems items={mainNav} />
          <div className="px-2.5 pt-4 pb-1.5 text-[10.5px] font-bold tracking-[0.17em] text-jbj-ivory/45 uppercase">Connect</div>
          <NavItems items={connectNav} badges={{ '/messages': badges.messages, '/notifications': badges.notifications }} />
          {canManageMembers(user.role) ? (
            <>
              <div className="px-2.5 pt-4 pb-1.5 text-[10.5px] font-bold tracking-[0.17em] text-jbj-ivory/45 uppercase">Committee</div>
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  cn(
                    'relative flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-semibold transition',
                    isActive
                      ? 'bg-jbj-ivory/10 text-jbj-ivory shadow-[inset_0_0_0_1px_rgba(217,189,145,0.16)]'
                      : 'text-jbj-ivory/70 hover:bg-jbj-ivory/5 hover:text-jbj-ivory'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? <span aria-hidden className="absolute top-1/2 left-0 h-4 w-[2px] -translate-y-1/2 rounded-full bg-jbj-gold" /> : null}
                    <Shield className={cn('h-[15px] w-[15px]', isActive && 'text-jbj-gold')} strokeWidth={1.7} />
                    Administration
                  </>
                )}
              </NavLink>
            </>
          ) : null}
        </nav>
      </div>

      <NavLink
        to="/profile"
        className="sidebar-profile relative z-10 mt-2 flex shrink-0 items-center gap-2.5 border-t border-jbj-ivory/12 pt-3 transition hover:opacity-90"
      >
        <Avatar initials={user.initials} src={user.avatarUrl} tone="bg-jbj-gold text-[#3a2613]" size="sm" />
        <span className="min-w-0">
          <span className="block truncate text-[14px] leading-tight font-bold">{user.fullName}</span>
          <span className="mt-0.5 block truncate text-[11.5px] text-jbj-ivory/55">
            {user.branch?.name ?? ROLE_LABELS[user.role]}
          </span>
        </span>
        <ChevronRight className="ml-auto h-3 w-3 shrink-0 text-jbj-ivory/50" />
      </NavLink>
    </aside>
  );
}

function Topbar({ badges }: { badges: ConnectBadges }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, signOut } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const [term, setTerm] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  // The field mirrors the query while on the search page and clears when you leave it.
  useEffect(() => {
    if (location.pathname === '/search') setTerm(new URLSearchParams(location.search).get('q') ?? '');
    else setTerm('');
  }, [location.pathname, location.search]);

  // ⌘K / Ctrl+K jumps to search from anywhere in the app.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!user) return null;

  const handleSignOut = async () => {
    setLeaving(true);
    try {
      await signOut();
    } finally {
      navigate('/signin', { replace: true });
    }
  };

  return (
    // iOS 26/27 home-screen web apps draw a "scroll pocket" blur over the top
    // of the page unless WebKit finds a full-width, opaque, fixed bar at the
    // top edge (without backdrop-filter). Below 900px this header is that bar:
    // fixed to the viewport, ivory, no blur. On desktop it returns to normal
    // flow beside the sidebar.
    <header className="app-topbar fixed top-0 right-0 left-0 z-30 shrink-0 border-b border-jbj-charcoal/10 bg-jbj-ivory">
      <div className="mx-auto flex h-full w-full max-w-[1180px] items-center gap-3 px-4 sm:px-6">
        <NavLink to="/" className="flex items-center gap-2 min-[900px]:hidden" aria-label="JBJ home">
          <Emblem className="h-6 w-6 text-jbj-emerald" draw />
          <span className="font-display text-[24px] leading-none font-bold tracking-wide text-jbj-charcoal">JBJ</span>
        </NavLink>
        <label className="hidden h-[34px] max-w-[330px] flex-1 items-center gap-2 rounded-full border border-jbj-charcoal/10 bg-jbj-surface px-3.5 text-jbj-muted sm:flex">
          <Search className="h-[13px] w-[13px] shrink-0 text-jbj-bronze" strokeWidth={1.7} />
          <input
            ref={searchRef}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const q = term.trim();
                navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setTerm('');
                e.currentTarget.blur();
              }
            }}
            className="w-full bg-transparent text-[14px] outline-none placeholder:text-jbj-muted"
            placeholder="Search people, projects, notices…"
            aria-label="Search people, projects, notices"
            onFocus={(e) => e.currentTarget.parentElement?.classList.add('ring-2', 'ring-jbj-gold/50')}
            onBlur={(e) => e.currentTarget.parentElement?.classList.remove('ring-2', 'ring-jbj-gold/50')}
          />
          <kbd className="shrink-0 rounded-[5px] border border-jbj-charcoal/10 px-1 text-[11.5px] text-jbj-bronze">⌘K</kbd>
        </label>
        <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
          <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={() => navigate('/give')}>
            <Gift className="h-3 w-3" strokeWidth={1.7} /> Give
          </Button>
          <IconButton
            label={badges.notifications > 0 ? `Notifications, ${badges.notifications} unread` : 'Notifications'}
            onClick={() => navigate('/notifications')}
          >
            <Bell className="h-[15px] w-[15px]" strokeWidth={1.7} />
            {badges.notifications > 0 ? (
              <span className="absolute -top-1 -right-1 grid h-[17px] min-w-[17px] place-items-center rounded-full border-2 border-jbj-ivory bg-jbj-terracotta px-0.5 text-[9px] leading-none font-extrabold text-white tabular-nums">
                {badges.notifications > 9 ? '9+' : badges.notifications}
              </span>
            ) : null}
          </IconButton>
          <button onClick={() => navigate('/profile')} aria-label={`Your profile, ${user.fullName}`} className="cursor-pointer rounded-full transition hover:scale-105">
            <Avatar initials={user.initials} src={user.avatarUrl} className="h-8 w-8 text-[13px]" />
          </button>
          <IconButton label="Sign out" onClick={() => void handleSignOut()} disabled={leaving}>
            <LogOut className="h-[15px] w-[15px]" strokeWidth={1.7} />
          </IconButton>
        </div>
      </div>
    </header>
  );
}

const bottomNav = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/community', label: 'Community', icon: Users },
  { to: '/give', label: 'Give', icon: Heart },
  { to: '/events', label: 'Events', icon: CalendarDays },
  { to: '/messages', label: 'Messages', icon: MessageCircle }
];

/**
 * The bottom dock is a real row of the app shell on small screens, not a
 * fixed layer: the page scrolls in the middle of the shell, so content can
 * never slide underneath the dock. Opaque, with the safe-area inset as its
 * only bottom padding.
 */
function BottomNav() {
  return (
    <nav
      aria-label="Main"
      data-dock
      className="app-dock relative z-30 flex shrink-0 items-center justify-around border-t border-jbj-bronze/25 bg-jbj-ivory px-2 pt-1 shadow-[0_-8px_26px_rgba(37,40,32,0.08)] min-[900px]:hidden"
    >
      {bottomNav.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'relative flex flex-1 flex-col items-center gap-1 py-1 text-[12.5px] font-bold transition',
                isActive ? 'text-jbj-emerald' : 'text-[#8b8a7c]'
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={cn('h-5 w-5 transition-transform', isActive && '-translate-y-px text-jbj-emerald')} strokeWidth={1.7} />
                {item.label}
                {isActive ? <span className="animate-nav-in absolute -bottom-0.5 h-[2px] w-4 rounded-full bg-jbj-gold" /> : null}
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );
}

// Showroom build only; dropped entirely from the normal production bundle.
const ShowcaseBanner = __SHOWCASE__ ? lazy(() => import('../showcase/ShowcaseBanner')) : null;

export default function Layout() {
  const { pathname } = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const badges = useConnectBadges();

  // Only <main> scrolls; start each new screen at the top of it.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="relative z-10 flex h-dvh overflow-hidden">
      <Sidebar badges={badges} />
      {/* The space the fixed top bar occupies below 900px, so the header never overlaps <main>. */}
      <div className="app-content-offset flex min-w-0 flex-1 flex-col">
        <Topbar badges={badges} />
        <main ref={mainRef} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
          {ShowcaseBanner ? (
            <Suspense fallback={null}>
              <ShowcaseBanner />
            </Suspense>
          ) : null}
          <div key={pathname} className="animate-page-in mx-auto w-full max-w-[1180px] p-4 pt-3 pb-6 sm:p-5 lg:px-6 lg:py-[22px]">
            <Suspense fallback={<PageLoading />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
        <BottomNav />
      </div>
    </div>
  );
}
