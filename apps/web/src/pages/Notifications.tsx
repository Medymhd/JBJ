import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import {
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  FolderOpen,
  Gift,
  Megaphone,
  MessageCircle,
  RotateCcw,
  Users,
  X
} from 'lucide-react';
import { apiErrorMessage } from '@jbj/shared';
import { Button, FormAlert, Spinner } from '@jbj/ui';
import { Card, PageHead, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { timeAgo } from '../lib/format';
import type { NotificationItem, NotificationList } from '../lib/types';

type Kind = NotificationItem['kind'];

const KIND_META: Record<Kind, { icon: typeof Bell; tone: string; label: string }> = {
  MEMBERSHIP: { icon: Users, tone: 'bg-jbj-emerald/10 text-jbj-emerald', label: 'Membership' },
  COMMUNITY: { icon: Megaphone, tone: 'bg-jbj-bronze/12 text-jbj-bronze', label: 'Community' },
  GIVING: { icon: Gift, tone: 'bg-jbj-terracotta/10 text-jbj-terracotta', label: 'Giving' },
  EVENTS: { icon: CalendarDays, tone: 'bg-jbj-gold/15 text-[#8a5318]', label: 'Events' },
  PROJECTS: { icon: FolderOpen, tone: 'bg-jbj-emerald/10 text-jbj-emerald', label: 'Projects' },
  MESSAGES: { icon: MessageCircle, tone: 'bg-jbj-forest/10 text-jbj-forest', label: 'Messages' }
};

const FILTERS: Array<{ id: 'ALL' | Kind; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'COMMUNITY', label: 'Community' },
  { id: 'GIVING', label: 'Giving' },
  { id: 'EVENTS', label: 'Events' },
  { id: 'PROJECTS', label: 'Projects' },
  { id: 'MESSAGES', label: 'Messages' },
  { id: 'MEMBERSHIP', label: 'Membership' }
];

const INBOX_KEY = ['notifications', 'inbox'] as const;
const BADGE_KEY = ['notifications'] as const;
type InboxData = InfiniteData<NotificationList, string | undefined>;
type Banner = { tone: 'success' | 'error' | 'info'; text: string; action?: { label: string; run: () => void } };

function dayKeyOf(value: string) {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayHeading(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((startOf(today) - startOf(date)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
}

function SkeletonRow() {
  return (
    <div className="flex animate-pulse items-start gap-3 px-4 py-3.5">
      <div className="h-9 w-9 shrink-0 rounded-full bg-jbj-soft" />
      <div className="flex-1 space-y-2">
        <div className="h-3 w-2/5 rounded-full bg-jbj-soft" />
        <div className="h-2.5 w-4/5 rounded-full bg-jbj-soft" />
        <div className="h-2 w-1/4 rounded-full bg-jbj-soft" />
      </div>
    </div>
  );
}

/** Project-update notifications for one project collapse into a quiet, expandable batch. */
function projectUpdateKey(item: NotificationItem): string | null {
  if (item.kind !== 'PROJECTS' || !item.link) return null;
  const match = /^\/projects\/([^?]+)\?update=/.exec(item.link);
  if (!match || !item.body.includes(' — ')) return null;
  return match[1] ?? null;
}

type Entry =
  | { type: 'single'; item: NotificationItem }
  | { type: 'batch'; key: string; projectName: string; items: NotificationItem[] };

function buildEntries(items: NotificationItem[]): Entry[] {
  const entries: Entry[] = [];
  let index = 0;
  while (index < items.length) {
    const item = items[index]!;
    const key = projectUpdateKey(item);
    if (!key) {
      entries.push({ type: 'single', item });
      index += 1;
      continue;
    }
    const group: NotificationItem[] = [item];
    let cursor = index + 1;
    while (cursor < items.length) {
      const next = items[cursor]!;
      if (projectUpdateKey(next) !== key || dayKeyOf(next.createdAt) !== dayKeyOf(item.createdAt)) break;
      group.push(next);
      cursor += 1;
    }
    if (group.length >= 2) {
      entries.push({ type: 'batch', key, projectName: item.body.split(' — ')[0] ?? 'Project', items: group });
    } else {
      entries.push({ type: 'single', item });
    }
    index = cursor;
  }
  return entries;
}

export default function Notifications() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [kindFilter, setKindFilter] = useState<'ALL' | Kind>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [expandedBatches, setExpandedBatches] = useState<Record<string, boolean>>({});
  const [banner, setBanner] = useState<Banner | null>(null);
  const undoTimer = useRef<number | null>(null);

  const clearUndo = () => {
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    undoTimer.current = null;
  };
  useEffect(
    () => () => {
      if (undoTimer.current) window.clearTimeout(undoTimer.current);
    },
    []
  );

  const query = useInfiniteQuery({
    queryKey: INBOX_KEY,
    queryFn: async ({ pageParam }): Promise<NotificationList> =>
      unwrap(
        await api.GET('/api/notifications', {
          params: { query: { limit: 25, cursor: pageParam || undefined } }
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: 60_000
  });

  const items = useMemo(() => {
    const seen = new Set<string>();
    const flat: NotificationItem[] = [];
    for (const page of query.data?.pages ?? []) {
      for (const item of page.notifications) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        flat.push(item);
      }
    }
    return flat;
  }, [query.data]);
  const unread = query.data?.pages[0]?.unreadCount ?? 0;

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (kindFilter !== 'ALL' && item.kind !== kindFilter) return false;
      if (unreadOnly && !item.unread) return false;
      return true;
    });
  }, [items, kindFilter, unreadOnly]);

  const groups = useMemo(() => {
    const result: Array<{ dayKey: string; heading: string; entries: Entry[] }> = [];
    let current: { dayKey: string; heading: string; items: NotificationItem[] } | null = null;
    for (const item of filtered) {
      const key = dayKeyOf(item.createdAt);
      if (!current || current.dayKey !== key) {
        if (current) result.push({ dayKey: current.dayKey, heading: current.heading, entries: buildEntries(current.items) });
        current = { dayKey: key, heading: dayHeading(item.createdAt), items: [item] };
      } else {
        current.items.push(item);
      }
    }
    if (current) result.push({ dayKey: current.dayKey, heading: current.heading, entries: buildEntries(current.items) });
    return result;
  }, [filtered]);

  /** Updates one notification in the inbox pages and the shell badge cache, adjusting unread counts. */
  const applyUpdated = (updated: NotificationItem) => {
    queryClient.setQueryData<InboxData>(INBOX_KEY, (data) => {
      if (!data) return data;
      const previous = data.pages.flatMap((page) => page.notifications).find((item) => item.id === updated.id);
      const delta = previous && previous.unread !== updated.unread ? (updated.unread ? 1 : -1) : 0;
      return {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          notifications: page.notifications.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
          unreadCount: Math.max(0, page.unreadCount + delta)
        }))
      };
    });
    queryClient.setQueryData<NotificationList>(BADGE_KEY, (old) => {
      if (!old) return old;
      const previous = old.notifications.find((item) => item.id === updated.id);
      const delta = previous && previous.unread !== updated.unread ? (updated.unread ? 1 : -1) : 0;
      return {
        ...old,
        notifications: old.notifications.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
        unreadCount: Math.max(0, old.unreadCount + delta)
      };
    });
  };

  const markOne = useMutation({
    mutationFn: async (input: { id: string; read: boolean }) =>
      unwrap(
        input.read
          ? await api.POST('/api/notifications/{id}/read', { params: { path: { id: input.id } } })
          : await api.POST('/api/notifications/{id}/unread', { params: { path: { id: input.id } } })
      ),
    scope: { id: 'notifications-mark' },
    onMutate: (input) => {
      const existing = items.find((item) => item.id === input.id);
      if (existing) {
        applyUpdated({
          ...existing,
          unread: !input.read,
          readAt: input.read ? new Date().toISOString() : null
        });
      }
    },
    onSuccess: (updated) => applyUpdated(updated),
    onError: (error, input) => {
      setBanner({ tone: 'error', text: apiErrorMessage(error, input.read ? 'That notification is still unread — try again.' : 'That notification could not be marked unread.') });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });

  const markAll = useMutation({
    mutationFn: async (_ids: string[]) => unwrap(await api.POST('/api/notifications/read-all')),
    onMutate: async () => {
      setBanner(null);
      const now = new Date().toISOString();
      queryClient.setQueryData<InboxData>(INBOX_KEY, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                notifications: page.notifications.map((item) => ({ ...item, unread: false, readAt: item.readAt ?? now })),
                unreadCount: 0
              }))
            }
          : data
      );
      queryClient.setQueryData<NotificationList>(BADGE_KEY, (old) =>
        old ? { ...old, notifications: old.notifications.map((item) => ({ ...item, unread: false, readAt: item.readAt ?? now })), unreadCount: 0 } : old
      );
    },
    onSuccess: (result, ids) => {
      if (result.updated === 0) return;
      clearUndo();
      setBanner({
        tone: 'success',
        text: `${result.updated} notification${result.updated === 1 ? '' : 's'} marked read.`,
        action: ids.length > 0 ? { label: 'Undo', run: () => restoreRead.mutate(ids) } : undefined
      });
      undoTimer.current = window.setTimeout(() => {
        setBanner((current) => (current?.action?.label === 'Undo' ? null : current));
      }, 9000);
    },
    onError: (error) => {
      setBanner({ tone: 'error', text: apiErrorMessage(error, 'We could not mark those as read. Try again in a moment.') });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });

  const restoreRead = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        unwrap(await api.POST('/api/notifications/{id}/unread', { params: { path: { id } } }));
      }
      return ids.length;
    },
    onSuccess: (count) => {
      clearUndo();
      setBanner({ tone: 'success', text: `${count} notification${count === 1 ? '' : 's'} marked unread again.` });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (error) => {
      setBanner({ tone: 'error', text: apiErrorMessage(error, 'Could not undo that. Try again.') });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });

  const open = (n: NotificationItem) => {
    if (n.unread) markOne.mutate({ id: n.id, read: true });
    if (n.link) navigate(n.link);
  };

  const toggleRead = (n: NotificationItem) => {
    markOne.mutate({ id: n.id, read: n.unread });
  };

  const renderRow = (n: NotificationItem, nested = false) => {
    const meta = KIND_META[n.kind] ?? { icon: Bell, tone: 'bg-jbj-soft text-jbj-bronze', label: 'Notice' };
    const Icon = meta.icon;
    return (
      <div
        key={n.id}
        className={cn(
          'flex items-start gap-1 pr-1 transition focus-within:bg-jbj-soft/70 hover:bg-jbj-soft/70',
          nested ? 'bg-jbj-soft/35 pl-8' : '',
          !n.unread && 'text-jbj-charcoal/80'
        )}
      >
        <button
          type="button"
          onClick={() => open(n)}
          className={cn(
            'flex min-w-0 flex-1 cursor-pointer items-start gap-3 py-3.5 pr-2 text-left focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none',
            nested ? 'pl-3' : 'pl-4'
          )}
        >
          <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', meta.tone)}>
            <Icon className="h-4 w-4" strokeWidth={1.7} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <b className={cn('min-w-0 text-[14px] leading-snug break-words', n.unread ? 'text-jbj-charcoal' : 'font-semibold text-jbj-charcoal/75')}>
                {n.title}
              </b>
              {n.unread ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-jbj-terracotta" aria-label="Unread" /> : null}
            </span>
            <span className="mt-0.5 block text-[12.5px] leading-relaxed break-words text-jbj-muted">{n.body}</span>
            <span className="mt-1 block text-[11.5px] text-jbj-muted/85">
              {meta.label} · {timeAgo(n.createdAt)}
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => toggleRead(n)}
          disabled={markOne.isPending && markOne.variables?.id === n.id}
          aria-label={n.unread ? `Mark ${n.title} as read` : `Mark ${n.title} as unread`}
          title={n.unread ? 'Mark read' : 'Mark unread'}
          className="mt-2.5 grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full text-jbj-muted transition hover:bg-jbj-surface hover:text-jbj-emerald focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none disabled:cursor-wait disabled:opacity-50"
        >
          {n.unread ? <Check className="h-4 w-4" strokeWidth={2} /> : <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />}
        </button>
      </div>
    );
  };

  const renderBatch = (batch: Extract<Entry, { type: 'batch' }>) => {
    const expanded = Boolean(expandedBatches[`${batch.key}:${dayKeyOf(batch.items[0]!.createdAt)}`]);
    const anyUnread = batch.items.some((item) => item.unread);
    return (
      <div key={`${batch.key}:${batch.items[0]!.id}`}>
        <button
          type="button"
          onClick={() =>
            setExpandedBatches((current) => ({
              ...current,
              [`${batch.key}:${dayKeyOf(batch.items[0]!.createdAt)}`]: !expanded
            }))
          }
          aria-expanded={expanded}
          className="flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition hover:bg-jbj-soft/70 focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-jbj-emerald/10 text-jbj-emerald">
            <FolderOpen className="h-4 w-4" strokeWidth={1.7} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <b className={cn('text-[14px] leading-snug', anyUnread ? 'text-jbj-charcoal' : 'font-semibold text-jbj-charcoal/75')}>
                {batch.items.length} updates on {batch.projectName}
              </b>
              {anyUnread ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-jbj-terracotta" aria-label="Unread" /> : null}
            </span>
            <span className="mt-0.5 block text-[12px] text-jbj-muted">
              {expanded ? 'Showing each update' : `Latest: ${batch.items[0]!.title}`}
            </span>
            <span className="mt-1 block text-[11.5px] text-jbj-muted/85">
              Projects · {timeAgo(batch.items[0]!.createdAt)}
            </span>
          </span>
          <ChevronDown
            className={cn('mt-2.5 h-4 w-4 shrink-0 text-jbj-bronze transition-transform duration-200', expanded && 'rotate-180')}
            strokeWidth={1.8}
          />
        </button>
        {expanded ? (
          <div className="divide-y divide-jbj-charcoal/5 border-t border-jbj-charcoal/5">{batch.items.map((item) => renderRow(item, true))}</div>
        ) : null}
      </div>
    );
  };

  const clearFilters = () => {
    setKindFilter('ALL');
    setUnreadOnly(false);
  };

  return (
    <div>
      <PageHead
        eyebrow={unread > 0 ? `${unread} unread` : 'All caught up'}
        title="Everything the Jammat"
        italic="shared with you"
        sub="Welcome to JBJ. Together, we strengthen our family, support our community and build a lasting legacy."
        actions={
          <Button
            variant="secondary"
            size="sm"
            className="min-h-11 px-4"
            disabled={unread === 0 || markAll.isPending}
            onClick={() => {
              const ids = items.filter((item) => item.unread).map((item) => item.id);
              markAll.mutate(ids);
            }}
          >
            {markAll.isPending ? <Spinner /> : <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.8} />}
            Mark all read
          </Button>
        }
      />

      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Filter notifications"
          className="-mx-1 flex max-w-full items-center gap-1.5 overflow-x-auto px-1 pt-0.5 pb-1"
        >
          {FILTERS.map((filter) => {
            const count = filter.id === 'ALL' ? items.length : items.filter((item) => item.kind === filter.id).length;
            if (filter.id !== 'ALL' && count === 0) return null;
            const active = kindFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                aria-pressed={active}
                onClick={() => setKindFilter(filter.id)}
                className={cn(
                  'inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-bold whitespace-nowrap transition',
                  active
                    ? 'border-jbj-emerald bg-jbj-emerald text-jbj-ivory shadow-[0_6px_16px_rgba(23,76,60,0.16)]'
                    : 'border-jbj-charcoal/10 bg-jbj-surface text-jbj-muted hover:border-jbj-bronze/40 hover:text-jbj-emerald'
                )}
              >
                {filter.label}
                {count > 0 && filter.id !== 'ALL' ? <span className={cn('text-[11px] tabular-nums', active ? 'text-jbj-ivory/70' : 'text-jbj-bronze')}>{count}</span> : null}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-pressed={unreadOnly}
          onClick={() => setUnreadOnly((value) => !value)}
          className={cn(
            'ml-auto inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-bold transition',
            unreadOnly
              ? 'border-jbj-gold/60 bg-jbj-gold/20 text-[#6b4a1a]'
              : 'border-jbj-charcoal/10 bg-jbj-surface text-jbj-muted hover:border-jbj-bronze/40 hover:text-jbj-charcoal'
          )}
        >
          {unreadOnly ? <Check className="h-3.5 w-3.5" strokeWidth={2.2} /> : <Bell className="h-3.5 w-3.5" strokeWidth={1.8} />}
          Unread only
        </button>
      </div>

      {banner ? (
        <div className="mb-3 flex items-start gap-2">
          <FormAlert tone={banner.tone} className="flex flex-1 flex-wrap items-center justify-between gap-2">
            <span>{banner.text}</span>
            {banner.action ? (
              <button
                type="button"
                onClick={banner.action.run}
                disabled={restoreRead.isPending}
                className="cursor-pointer rounded-full px-2 py-0.5 text-[12px] font-extrabold underline underline-offset-2 disabled:cursor-wait disabled:opacity-60"
              >
                {restoreRead.isPending ? 'Restoring…' : banner.action.label}
              </button>
            ) : null}
          </FormAlert>
          <button
            type="button"
            onClick={() => {
              clearUndo();
              setBanner(null);
            }}
            aria-label="Dismiss message"
            className="mt-0.5 grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/10 text-jbj-muted transition hover:bg-jbj-soft"
          >
            <X className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </div>
      ) : null}

      {query.isError && !query.data ? (
        <Card className="p-5">
          <FormAlert>{apiErrorMessage(query.error, 'We could not load your notifications. Try again in a moment.')}</FormAlert>
          <div className="mt-3">
            <Button variant="secondary" size="sm" className="h-10 px-4" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </div>
        </Card>
      ) : query.isPending ? (
        <Card className="divide-y divide-jbj-charcoal/8 overflow-hidden p-0">
          {[0, 1, 2, 3].map((index) => (
            <SkeletonRow key={index} />
          ))}
        </Card>
      ) : items.length === 0 ? (
        <Card className="border-dashed p-8 text-center sm:p-10">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
            <Bell className="h-5 w-5" strokeWidth={1.6} />
          </span>
          <div className="mt-3 font-display text-[24px] leading-none font-semibold">Nothing here yet</div>
          <p className="mx-auto mt-1.5 max-w-[340px] text-[12.5px] leading-relaxed text-jbj-muted">
            When a member is welcomed, the committee posts a notice, or your gift is confirmed, it will appear here.
          </p>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed p-8 text-center">
          <div className="font-display text-[22px] leading-none font-semibold">
            {unreadOnly ? 'You are all caught up' : `No ${kindFilter === 'ALL' ? '' : `${KIND_META[kindFilter as Kind].label.toLowerCase()} `}notifications yet`}
          </div>
          <p className="mx-auto mt-1.5 max-w-[320px] text-[12.5px] leading-relaxed text-jbj-muted">
            {unreadOnly ? 'Nothing unread is waiting for you.' : 'Try another filter or clear the filters to see everything.'}
          </p>
          <Button variant="secondary" size="sm" className="mt-3 h-10 px-4" onClick={clearFilters}>
            Clear filters
          </Button>
        </Card>
      ) : (
        <>
          <div className="grid gap-3">
            {groups.map((group) => (
              <section key={group.dayKey} aria-label={group.heading}>
                <h2 className="mb-1.5 px-1.5 text-[11px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">{group.heading}</h2>
                <Card className="divide-y divide-jbj-charcoal/8 overflow-hidden p-0">
                  {group.entries.map((entry) => (entry.type === 'batch' ? renderBatch(entry) : renderRow(entry.item)))}
                </Card>
              </section>
            ))}
          </div>

          {query.hasNextPage ? (
            <div className="mt-3 flex justify-center">
              <Button
                variant="secondary"
                size="sm"
                className="h-11 px-5"
                disabled={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {query.isFetchingNextPage ? (
                  <>
                    <Spinner /> Loading older…
                  </>
                ) : (
                  'Load older notifications'
                )}
              </Button>
            </div>
          ) : (
            <p className="mt-3 text-center text-[11.5px] text-jbj-muted">That’s everything for now.</p>
          )}
        </>
      )}

      <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-jbj-gold/30 bg-jbj-gold/8 px-4 py-3">
        <Bell className="mt-px h-4 w-4 shrink-0 text-jbj-bronze" strokeWidth={1.7} />
        <p className="text-[12px] leading-relaxed text-[#6b5a3f]">
          Notifications live inside the Jammat. Open one to go straight to the notice, gift, event, project update or message it is
          about{user ? `, ${user.fullName.split(' ')[0]}` : ''} — or use the ✓ button to mark it read without leaving this page.
        </p>
      </div>
    </div>
  );
}
