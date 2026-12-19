import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CalendarDays,
  CheckCheck,
  FolderOpen,
  Gift,
  Megaphone,
  MessageCircle,
  Users,
  X
} from 'lucide-react';
import { apiErrorMessage } from '@jbj/shared';
import { FormAlert, Spinner } from '@jbj/ui';
import { Button, Card, PageHead, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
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

const NOTIFICATIONS_KEY = ['notifications'] as const;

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

export default function Notifications() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: async (): Promise<NotificationList> => unwrap(await api.GET('/api/notifications'))
  });

  const markOne = useMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.POST('/api/notifications/{id}/read', { params: { path: { id } } })),
    onSuccess: (updated) => {
      queryClient.setQueryData<NotificationList>(NOTIFICATIONS_KEY, (old) => {
        if (!old) return old;
        const notifications = old.notifications.map((n) => (n.id === updated.id ? updated : n));
        return { notifications, unreadCount: notifications.filter((n) => n.unread).length };
      });
    },
    onError: () => {
      // The next screen or poll will show the true read state; nothing to undo.
    }
  });

  const markAll = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/notifications/read-all')),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
    }
  });

  const items = query.data?.notifications ?? [];
  const unread = query.data?.unreadCount ?? 0;

  const open = (n: NotificationItem) => {
    if (n.unread) markOne.mutate(n.id);
    if (n.link) navigate(n.link);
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
            disabled={unread === 0 || markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            {markAll.isPending ? <Spinner /> : <CheckCheck className="h-3 w-3" strokeWidth={1.8} />}
            Mark all read
          </Button>
        }
      />

      {markAll.isError ? (
        <div className="mb-3">
          <FormAlert>{apiErrorMessage(markAll.error, 'We could not mark those as read. Try again in a moment.')}</FormAlert>
        </div>
      ) : null}

      {query.isError && !query.data ? (
        <Card className="p-5">
          <FormAlert>{apiErrorMessage(query.error, 'We could not load your notifications. Try again in a moment.')}</FormAlert>
          <div className="mt-3">
            <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </div>
        </Card>
      ) : query.isPending ? (
        <Card className="divide-y divide-jbj-charcoal/8 p-0">
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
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
      ) : (
        <Card className="overflow-hidden p-0">
          {items.map((n, i) => {
            const meta = KIND_META[n.kind] ?? { icon: Bell, tone: 'bg-jbj-soft text-jbj-bronze', label: 'Notice' };
            const Icon = meta.icon;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => open(n)}
                className={cn(
                  'flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition hover:bg-jbj-soft focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none',
                  i < items.length - 1 && 'border-b border-jbj-charcoal/8',
                  n.unread && 'bg-jbj-emerald/[0.025]'
                )}
              >
                <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', meta.tone)}>
                  <Icon className="h-4 w-4" strokeWidth={1.7} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <b className={cn('truncate text-[14px]', n.unread ? 'text-jbj-charcoal' : 'text-jbj-charcoal/75')}>{n.title}</b>
                    {n.unread ? (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-jbj-terracotta" aria-label="Unread" />
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-relaxed text-jbj-muted">{n.body}</span>
                  <span className="mt-1 block text-[10.5px] text-jbj-muted/80">
                    {meta.label} · {timeAgo(n.createdAt)}
                  </span>
                </span>
                {n.link ? (
                  <span aria-hidden className="self-center text-[16px] text-jbj-bronze/70">
                    ›
                  </span>
                ) : null}
              </button>
            );
          })}
        </Card>
      )}

      {markOne.isError ? (
        <div className="mt-3">
          <FormAlert>
            <X className="h-3 w-3" strokeWidth={2} /> That notification is still unread — check your connection and try again.
          </FormAlert>
        </div>
      ) : null}

      <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-jbj-gold/30 bg-jbj-gold/8 px-4 py-3">
        <Bell className="mt-px h-4 w-4 shrink-0 text-jbj-bronze" strokeWidth={1.7} />
        <p className="text-[12px] leading-relaxed text-[#6b5a3f]">
          Notifications live inside the Jammat. Open one to go straight to the gift, event, project or message it is about.
        </p>
      </div>
    </div>
  );
}
