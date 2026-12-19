import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, MessageCircle, PenLine, Search, Send } from 'lucide-react';
import { ROLE_LABELS, apiErrorMessage } from '@jbj/shared';
import { Dialog, DialogContent, FormAlert, Spinner } from '@jbj/ui';
import { Avatar, Button, IconButton, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatClock, timeAgo } from '../lib/format';
import type {
  Conversation,
  ConversationDetail,
  DirectoryMember,
  DirectoryPage,
  MemberMini,
  Message,
  Role
} from '../lib/types';

const DESKTOP_QUERY = '(min-width: 640px)';

function useDebouncedValue<T>(value: T, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Committee roles wear deep emerald; members wear warm gold, matching the directory. */
function roleTone(role: Role) {
  return role === 'MEMBER' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-emerald text-jbj-ivory';
}

const listKey = ['messages', 'conversations'] as const;
const unreadKey = ['messages', 'unread'] as const;
const detailKey = (id: string) => ['messages', 'conversation', id] as const;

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

const DRAFTS_KEY = 'jbj.messages.drafts.v1';
function readDrafts(): Record<string, string> {
  try {
    const raw = window.sessionStorage.getItem(DRAFTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === 'string' && value !== ''));
  } catch {
    return {};
  }
}
function persistDrafts(drafts: Record<string, string>) {
  try {
    if (Object.keys(drafts).length === 0) window.sessionStorage.removeItem(DRAFTS_KEY);
    else window.sessionStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    // Drafts are a convenience; private mode must never block messaging.
  }
}

function Bubble({ message, grouped }: { message: Message; grouped?: boolean }) {
  const pending = message.id.startsWith('temp-');
  return (
    <div
      dir="auto"
      aria-busy={pending || undefined}
      className={cn(
        'max-w-[82%] px-3 py-2 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap shadow-sm',
        message.mine
          ? 'self-end bg-jbj-emerald text-jbj-ivory'
          : 'self-start border border-jbj-charcoal/10 bg-jbj-soft text-jbj-charcoal',
        !grouped && (message.mine ? 'rounded-2xl rounded-br-md' : 'rounded-2xl rounded-bl-md'),
        grouped && (message.mine ? 'rounded-2xl rounded-tr-md rounded-br-md' : 'rounded-2xl rounded-tl-md rounded-bl-md'),
        grouped && '-mt-[3px]',
        pending && 'opacity-75'
      )}
    >
      {message.body}
      <span className={cn('mt-1 block text-[11px]', message.mine ? 'text-right text-jbj-ivory/65' : 'text-jbj-muted')}>
        {pending ? 'Sending…' : formatClock(message.createdAt)}
      </span>
    </div>
  );
}

function EmptyChat({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
        <MessageCircle className="h-5 w-5" strokeWidth={1.6} />
      </span>
      <div className="mt-2.5 font-display text-[24px] leading-none font-semibold">Your private conversations</div>
      <p className="mt-1.5 max-w-[300px] text-[12.5px] leading-relaxed text-jbj-muted">
        Choose a conversation on the left, or start a new message to a family member.
      </p>
      <Button variant="secondary" size="sm" className="mt-3 sm:hidden" onClick={onNew}>
        <PenLine className="h-3 w-3" strokeWidth={1.7} /> New message
      </Button>
    </div>
  );
}

function PartnerHeader({
  partner,
  onBack
}: {
  partner: MemberMini | null;
  onBack?: () => void;
}) {
  return (
    <div className="flex h-[54px] shrink-0 items-center gap-2 border-b border-jbj-charcoal/10 px-3 sm:px-3.5">
      {onBack ? (
        <IconButton label="Back to messages" className="sm:hidden" onClick={onBack}>
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.8} />
        </IconButton>
      ) : null}
      {partner ? (
        <>
          <Avatar initials={partner.initials} src={partner.avatarUrl} tone={roleTone(partner.role)} size="sm" />
          <div className="min-w-0 flex-1">
            <b className="block truncate text-[14px]">{partner.fullName}</b>
            <span className="block truncate text-[11px] text-jbj-muted">
              {ROLE_LABELS[partner.role]}
              {partner.branch ? ` · ${partner.branch}` : ''}
            </span>
          </div>
        </>
      ) : (
        <div className="min-w-0 flex-1">
          <b className="block truncate text-[14px]">Conversation</b>
          <span className="block truncate text-[11px] text-jbj-muted">Direct message</span>
        </div>
      )}
    </div>
  );
}

export default function Messages() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const paramC = params.get('c');
  const [activeId, setActiveId] = useState<string | null>(paramC);
  const [drafts, setDrafts] = useState<Record<string, string>>(readDrafts);
  const [query, setQuery] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [newDivider, setNewDivider] = useState<{ conversationId: string; messageId: string } | null>(null);
  const dividerCapturedFor = useRef<string | null>(null);
  const activeIdRef = useRef<string | null>(activeId);
  activeIdRef.current = activeId;
  const scrollRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLInputElement>(null);
  const debouncedPeople = useDebouncedValue(peopleQuery.trim());

  const updateDraft = (conversationId: string, value: string | ((current: string) => string)) => {
    setDrafts((old) => {
      const current = old[conversationId] ?? '';
      const next = typeof value === 'function' ? value(current) : value;
      if (next === current) return old;
      const updated = { ...old };
      if (next) updated[conversationId] = next;
      else delete updated[conversationId];
      return updated;
    });
  };
  const draft = activeId ? (drafts[activeId] ?? '') : '';
  const setDraft = (value: string | ((current: string) => string)) => {
    if (activeId) updateDraft(activeId, value);
  };

  useEffect(() => {
    persistDrafts(drafts);
  }, [drafts]);

  // A notification link such as /messages?c=<id> opens that conversation directly.
  useEffect(() => {
    setActiveId(paramC);
    dividerCapturedFor.current = null;
    setNewDivider(null);
    setAtBottom(true);
  }, [paramC]);

  const conversationsQuery = useQuery({
    queryKey: listKey,
    queryFn: async (): Promise<Conversation[]> => (await unwrap(await api.GET('/api/messages/conversations'))).conversations,
    refetchInterval: 12_000
  });

  const conversations = useMemo(() => conversationsQuery.data ?? [], [conversationsQuery.data]);

  const switchTo = (id: string | null) => {
    setSendError(null);
    dividerCapturedFor.current = null;
    setNewDivider(null);
    setAtBottom(true);
    setActiveId(id);
    setParams(id ? { c: id } : {}, { replace: true });
  };
  const openConversation = (id: string) => switchTo(id);
  const clearActive = () => switchTo(null);

  // On wider screens open the most recent conversation automatically, like a mail client.
  useEffect(() => {
    if (activeId) return;
    if (typeof window === 'undefined' || !window.matchMedia(DESKTOP_QUERY).matches) return;
    const first = conversations[0];
    if (first) {
      setActiveId(first.id);
      setParams({ c: first.id }, { replace: true });
    }
  }, [activeId, conversations, setParams]);

  const detailQuery = useQuery({
    queryKey: detailKey(activeId ?? ''),
    queryFn: async (): Promise<ConversationDetail> =>
      unwrap(await api.GET('/api/messages/conversations/{id}', { params: { path: { id: activeId ?? '' } } })),
    enabled: Boolean(activeId),
    refetchInterval: activeId ? 8_000 : false
  });

  const markRead = useMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.POST('/api/messages/conversations/{id}/read', { params: { path: { id } } })),
    onSuccess: (_, id) => {
      queryClient.setQueryData<ConversationDetail>(detailKey(id), (old) =>
        old ? { ...old, conversation: { ...old.conversation, unread: 0 } } : old
      );
      void queryClient.invalidateQueries({ queryKey: listKey });
      void queryClient.invalidateQueries({ queryKey: unreadKey });
    }
  });

  const activeUnread = detailQuery.data?.conversation.unread ?? 0;
  useEffect(() => {
    if (!activeId || activeUnread <= 0) return;
    markRead.mutate(activeId);
    // markRead is a stable mutation object; reading it here keeps the effect tied
    // only to the conversation and its unread count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, activeUnread]);

  const sendMutation = useMutation({
    mutationFn: async ({ conversationId, body }: { conversationId: string; body: string; tempId: string }) =>
      unwrap(
        await api.POST('/api/messages/conversations/{id}/messages', {
          params: { path: { id: conversationId } },
          body: { body }
        })
      ),
    // Sends in one conversation run in order; the pending bubble appears at once.
    scope: { id: 'messages-send' },
    onMutate: async ({ conversationId, body, tempId }) => {
      setSendError(null);
      updateDraft(conversationId, '');
      await queryClient.cancelQueries({ queryKey: detailKey(conversationId) });
      const temp: Message = {
        id: tempId,
        conversationId,
        body,
        senderId: user?.id ?? '',
        mine: true,
        createdAt: new Date().toISOString()
      };
      queryClient.setQueryData<ConversationDetail>(detailKey(conversationId), (old) =>
        old
          ? {
              ...old,
              messages: [...old.messages, temp],
              conversation: { ...old.conversation, lastMessage: temp, lastMessageAt: temp.createdAt }
            }
          : old
      );
      if (activeIdRef.current === conversationId) setAtBottom(true);
    },
    onSuccess: (message, vars) => {
      queryClient.setQueryData<ConversationDetail>(detailKey(message.conversationId), (old) =>
        old
          ? {
              ...old,
              messages: [...old.messages.filter((m) => m.id !== vars.tempId && m.id !== message.id), message],
              conversation: { ...old.conversation, lastMessage: message, lastMessageAt: message.createdAt }
            }
          : old
      );
      void queryClient.invalidateQueries({ queryKey: listKey });
      void queryClient.invalidateQueries({ queryKey: unreadKey });
      if (activeIdRef.current === message.conversationId) draftRef.current?.focus();
    },
    onError: (error, vars) => {
      // Roll the pending bubble back and put the words back in the composer so Send retries.
      queryClient.setQueryData<ConversationDetail>(detailKey(vars.conversationId), (old) =>
        old ? { ...old, messages: old.messages.filter((m) => m.id !== vars.tempId) } : old
      );
      if (activeIdRef.current === vars.conversationId) {
        updateDraft(vars.conversationId, (current) => (current ? current : vars.body));
        setSendError(apiErrorMessage(error, 'Your message could not be sent. Tap send to try again.'));
      }
      void queryClient.invalidateQueries({ queryKey: listKey });
    }
  });

  const send = () => {
    const body = draft.trim();
    if (!body || !activeId) return;
    sendMutation.mutate({
      conversationId: activeId,
      body,
      tempId: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    });
  };

  const activeSummary = conversations.find((c) => c.id === activeId) ?? null;
  const partner = detailQuery.data?.conversation.partner ?? activeSummary?.partner ?? null;
  const messages = detailQuery.data?.messages ?? [];
  const listOpen = activeId === null;

  // Capture where the unread messages begin before markRead clears the count.
  useEffect(() => {
    if (!activeId || !detailQuery.data) return;
    if (dividerCapturedFor.current === activeId) return;
    const unreadNow = detailQuery.data.conversation.unread;
    if (unreadNow > 0) {
      const incoming = detailQuery.data.messages.filter((m) => !m.mine);
      const firstUnread = incoming[incoming.length - Math.min(unreadNow, incoming.length)];
      if (firstUnread) setNewDivider({ conversationId: activeId, messageId: firstUnread.id });
    }
    dividerCapturedFor.current = activeId;
  }, [activeId, detailQuery.data]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && atBottom) el.scrollTop = el.scrollHeight;
  }, [activeId, messages.length, atBottom]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 90);
  };

  const jumpToLatest = () => {
    setAtBottom(true);
    const el = scrollRef.current;
    el?.scrollTo({
      top: el.scrollHeight,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
  };

  const visibleConversations = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) =>
      `${c.partner.fullName} ${c.partner.branch ?? ''} ${c.lastMessage?.body ?? ''}`.toLowerCase().includes(q)
    );
  }, [conversations, query]);

  /* ---------- New message picker ---------- */

  const people = useQuery({
    queryKey: ['messages', 'people', debouncedPeople] as const,
    queryFn: async (): Promise<DirectoryPage> =>
      unwrap(
        await api.GET('/api/members', {
          params: { query: { q: debouncedPeople || undefined, limit: 30 } }
        })
      ),
    enabled: pickerOpen,
    placeholderData: keepPreviousData
  });

  const startMutation = useMutation({
    mutationFn: async (memberId: string) =>
      unwrap(await api.POST('/api/messages/conversations', { body: { memberId } })),
    onSuccess: (conversation) => {
      setPickerOpen(false);
      setPeopleQuery('');
      setPickerError(null);
      void queryClient.invalidateQueries({ queryKey: listKey });
      openConversation(conversation.id);
    },
    onError: (error) => {
      setPickerError(apiErrorMessage(error, 'We could not open that conversation. Try again in a moment.'));
    }
  });

  const pickerOpenChange = (next: boolean) => {
    if (startMutation.isPending && !next) return;
    setPickerOpen(next);
    if (!next) {
      setPeopleQuery('');
      setPickerError(null);
    }
  };

  const chooseMember = (member: DirectoryMember) => {
    if (startMutation.isPending) return;
    setPickerError(null);
    startMutation.mutate(member.id);
  };

  const otherMembers = (people.data?.members ?? []).filter((m) => m.id !== user?.id);

  return (
    <div>
      <div className="flex h-[calc(100dvh-174px)] min-h-[430px] overflow-hidden rounded-[18px] border border-jbj-charcoal/12 bg-jbj-surface shadow-card sm:h-[calc(100dvh-198px)] min-[900px]:h-[calc(100dvh-134px)]">
        <aside
          className={cn(
            'w-full flex-col border-jbj-charcoal/10 bg-jbj-soft sm:flex sm:w-[252px] sm:shrink-0 sm:border-r',
            listOpen ? 'flex' : 'hidden'
          )}
          aria-label="Conversations"
        >
          <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2">
            <b className="text-[13px]">Messages</b>
            <IconButton label="New message" className="h-[28px] w-[28px]" onClick={() => setPickerOpen(true)}>
              <PenLine className="h-3 w-3" strokeWidth={1.7} />
            </IconButton>
          </div>
          <div className="px-3 pb-2">
            <label className="flex items-center gap-2 rounded-full border border-jbj-charcoal/10 bg-jbj-surface px-3 py-1.5 text-jbj-muted focus-within:ring-2 focus-within:ring-jbj-gold/50">
              <Search className="h-3 w-3 shrink-0" strokeWidth={1.7} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search messages"
                aria-label="Search messages"
                className="w-full bg-transparent text-[12px] outline-none placeholder:text-jbj-muted"
              />
            </label>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {conversationsQuery.isPending ? (
              <div className="space-y-2 px-3 py-2" aria-label="Loading conversations">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex animate-pulse items-center gap-2.5 rounded-xl bg-jbj-surface/60 px-2 py-2.5">
                    <div className="h-[26px] w-[26px] shrink-0 rounded-full bg-jbj-soft" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-2.5 w-1/2 rounded-full bg-jbj-soft" />
                      <div className="h-2 w-4/5 rounded-full bg-jbj-soft" />
                    </div>
                  </div>
                ))}
              </div>
            ) : conversationsQuery.isError && !conversationsQuery.data ? (
              <div className="px-3 py-3">
                <FormAlert>{apiErrorMessage(conversationsQuery.error, 'We could not load your messages.')}</FormAlert>
                <Button variant="secondary" size="sm" className="mt-2" onClick={() => void conversationsQuery.refetch()}>
                  Try again
                </Button>
              </div>
            ) : conversations.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-[12.5px] font-semibold text-jbj-charcoal">No conversations yet</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-jbj-muted">
                  Start a private message with someone in the Jammat.
                </p>
                <Button variant="secondary" size="sm" className="mt-3" onClick={() => setPickerOpen(true)}>
                  <PenLine className="h-3 w-3" strokeWidth={1.7} /> New message
                </Button>
              </div>
            ) : visibleConversations.length === 0 ? (
              <p className="px-3.5 py-6 text-center text-[12px] text-jbj-muted">No conversations match “{query.trim()}”.</p>
            ) : (
              visibleConversations.map((c) => {
                const selected = activeId === c.id;
                const last = c.lastMessage;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openConversation(c.id)}
                    aria-pressed={selected}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2 border-b border-jbj-charcoal/5 px-3 py-2.5 text-left transition focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none',
                      selected ? 'bg-jbj-emerald/7' : 'hover:bg-jbj-surface/60'
                    )}
                  >
                    <Avatar initials={c.partner.initials} src={c.partner.avatarUrl} tone={roleTone(c.partner.role)} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <b className={cn('truncate text-[12.5px]', c.unread > 0 && 'text-jbj-charcoal')}>{c.partner.fullName}</b>
                        {c.unread > 0 ? (
                          <span
                            className="ml-auto grid h-[17px] min-w-[17px] shrink-0 place-items-center rounded-full bg-jbj-emerald px-1 text-[10px] leading-none font-extrabold text-jbj-ivory tabular-nums"
                            aria-label={`${c.unread} unread`}
                          >
                            {c.unread > 99 ? '99+' : c.unread}
                          </span>
                        ) : null}
                      </span>
                      <span className={cn('mt-0.5 block truncate text-[11px]', c.unread > 0 ? 'text-jbj-charcoal/80' : 'text-jbj-muted')}>
                        {last ? (
                          <>
                            {last.mine ? <span className="text-jbj-muted">You: </span> : null}
                            {last.body}
                          </>
                        ) : (
                          'Say Assalamu Alaikum'
                        )}
                      </span>
                    </span>
                    <span className="shrink-0 self-start pt-0.5 text-[10.5px] text-jbj-muted">
                      {timeAgo(last?.createdAt ?? c.lastMessageAt)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          <p className="hidden px-3.5 pt-2 pb-3 text-[10.5px] leading-relaxed text-jbj-muted sm:block">
            Messages are private to the two people in the conversation. No one else can read them.
          </p>
        </aside>

        <section
          className={cn('min-w-0 flex-1 flex-col sm:flex', listOpen ? 'hidden' : 'flex')}
          aria-label={partner ? `Conversation with ${partner.fullName}` : 'Conversation'}
        >
          {activeId === null ? (
            <EmptyChat onNew={() => setPickerOpen(true)} />
          ) : (
            <>
              <PartnerHeader partner={partner} onBack={clearActive} />

              {detailQuery.isPending ? (
                <div className="flex flex-1 items-center justify-center gap-2 text-[12.5px] font-semibold text-jbj-muted">
                  <Spinner className="text-jbj-emerald" /> Loading conversation…
                </div>
              ) : detailQuery.isError ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-jbj-terracotta/10 text-jbj-terracotta">
                    <MessageCircle className="h-5 w-5" strokeWidth={1.6} />
                  </span>
                  <p className="mt-2.5 text-[13px] font-semibold text-jbj-charcoal">This conversation could not be opened</p>
                  <p className="mt-1 max-w-[300px] text-[12px] leading-relaxed text-jbj-muted">
                    {apiErrorMessage(detailQuery.error, 'It may belong to another member or no longer be available.')}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => void detailQuery.refetch()}>
                      Try again
                    </Button>
                    <Button variant="primary" size="sm" onClick={clearActive}>
                      My conversations
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="relative flex min-h-0 flex-1">
                    <div
                      ref={scrollRef}
                      onScroll={handleScroll}
                      className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain bg-gradient-to-b from-jbj-ivory/35 to-transparent p-3.5"
                      aria-live="polite"
                    >
                    {messages.length === 0 ? (
                      <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
                        <span className="grid h-12 w-12 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
                          <MessageCircle className="h-5 w-5" strokeWidth={1.6} />
                        </span>
                        <div className="mt-2.5 font-display text-[23px] leading-none font-semibold">
                          Say Assalamu Alaikum{partner ? ` to ${partner.fullName.split(' ')[0]}` : ''}
                        </div>
                        <p className="mt-1.5 max-w-[268px] text-[12.5px] leading-relaxed text-jbj-muted">
                          This is the start of your private conversation{partner ? ` with ${partner.fullName}` : ''}. Only the two of you can
                          read it.
                        </p>
                      </div>
                    ) : (
                      messages.map((m, i) => {
                        const prev = i > 0 ? messages[i - 1]! : null;
                        const showDay = !prev || dayKeyOf(prev.createdAt) !== dayKeyOf(m.createdAt);
                        const sameSender = Boolean(
                          prev &&
                            !showDay &&
                            prev.mine === m.mine &&
                            new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000
                        );
                        const showNewDivider =
                          newDivider !== null && newDivider.conversationId === activeId && newDivider.messageId === m.id;
                        return (
                          <Fragment key={m.id}>
                            {showDay ? (
                              <div className="my-0.5 text-center">
                                <span className="rounded-full border border-jbj-charcoal/10 bg-jbj-soft px-2.5 py-0.5 text-[11px] text-jbj-muted">
                                  {dayHeading(m.createdAt)}
                                </span>
                              </div>
                            ) : null}
                            {showNewDivider ? (
                              <div
                                role="separator"
                                aria-label="New messages"
                                className="my-1 flex items-center gap-2 px-2 text-[10.5px] font-extrabold tracking-[0.12em] text-jbj-terracotta uppercase"
                              >
                                <span className="h-px flex-1 bg-jbj-terracotta/25" />
                                New messages
                                <span className="h-px flex-1 bg-jbj-terracotta/25" />
                              </div>
                            ) : null}
                            <Bubble message={m} grouped={sameSender} />
                          </Fragment>
                        );
                      })
                    )}
                    </div>
                    {!atBottom ? (
                      <button
                        type="button"
                        onClick={jumpToLatest}
                        className="community-pop absolute right-4 bottom-3 z-10 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-jbj-charcoal/10 bg-jbj-surface px-4 text-[11.5px] font-bold text-jbj-emerald shadow-pop transition hover:bg-jbj-soft"
                      >
                        <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} /> Latest
                      </button>
                    ) : null}
                  </div>

                  {sendError ? (
                    <div className="shrink-0 px-3 pt-2">
                      <FormAlert>{sendError}</FormAlert>
                    </div>
                  ) : null}

                  <div className="flex shrink-0 items-center gap-2 border-t border-jbj-charcoal/10 bg-jbj-surface px-3 py-2.5">
                    <button
                      type="button"
                      aria-label="New message"
                      onClick={() => setPickerOpen(true)}
                      className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full text-jbj-emerald transition hover:bg-jbj-soft focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
                    >
                      <PenLine className="h-4 w-4" strokeWidth={1.7} />
                    </button>
                    <input
                      ref={draftRef}
                      value={draft}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        if (sendError) setSendError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          send();
                        }
                      }}
                      maxLength={2000}
                      dir="auto"
                      placeholder={partner ? `Message ${partner.fullName.split(' ')[0]}…` : 'Write a message…'}
                      aria-label={partner ? `Write a message to ${partner.fullName}` : 'Write a message'}
                      className="h-11 min-w-0 flex-1 rounded-full border border-jbj-charcoal/10 bg-jbj-soft px-4 text-[15px] text-jbj-charcoal outline-none placeholder:text-jbj-muted focus:bg-jbj-surface focus:ring-2 focus:ring-jbj-gold/50"
                    />
                    <button
                      type="button"
                      onClick={send}
                      disabled={!draft.trim()}
                      aria-label="Send message"
                      className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full bg-jbj-emerald text-jbj-ivory transition hover:bg-jbj-deep disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Send className="h-4 w-4" strokeWidth={1.9} />
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>

      <p className="mt-2 text-center text-[11px] text-jbj-muted">
        Signed in as {user?.fullName ?? 'a member'} · Only you and the person you write to can read these messages.
      </p>

      <Dialog open={pickerOpen} onOpenChange={pickerOpenChange}>
        <DialogContent title="New message" description="Choose a family member to start a private conversation.">
          <label className="flex items-center gap-2 rounded-full border border-jbj-charcoal/12 bg-jbj-soft px-3.5 py-2 text-jbj-muted focus-within:ring-2 focus-within:ring-jbj-gold/50">
            <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
            <input
              value={peopleQuery}
              onChange={(e) => setPeopleQuery(e.target.value)}
              placeholder="Search by name, branch or town"
              aria-label="Search family members"
              className="w-full bg-transparent text-[13px] outline-none placeholder:text-jbj-muted"
            />
          </label>

          {pickerError ? (
            <div className="mt-3">
              <FormAlert>{pickerError}</FormAlert>
            </div>
          ) : null}

          <div className="mt-3 max-h-[min(360px,50dvh)] overflow-y-auto overscroll-contain pr-0.5">
            {people.isPending ? (
              <div className="flex items-center justify-center gap-2 py-8 text-[12.5px] font-semibold text-jbj-muted">
                <Spinner className="text-jbj-emerald" /> Loading family members…
              </div>
            ) : people.isError && !people.data ? (
              <div className="px-1 py-4">
                <FormAlert>{apiErrorMessage(people.error, 'We could not load the directory. Try again in a moment.')}</FormAlert>
                <Button variant="secondary" size="sm" className="mt-2" onClick={() => void people.refetch()}>
                  Try again
                </Button>
              </div>
            ) : otherMembers.length === 0 ? (
              <p className="px-2 py-8 text-center text-[12.5px] text-jbj-muted">
                {debouncedPeople ? `No family member matches “${debouncedPeople}”.` : 'No other active members to message yet.'}
              </p>
            ) : (
              otherMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={startMutation.isPending}
                  onClick={() => chooseMember(m)}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-jbj-soft focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Avatar initials={m.initials} src={m.avatarUrl} tone={roleTone(m.role)} size="sm" />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13px]">{m.fullName}</b>
                    <span className="mt-0.5 block truncate text-[11px] text-jbj-muted">
                      {ROLE_LABELS[m.role]}
                      {m.branch?.name ? ` · ${m.branch.name}` : ''}
                      {m.location ? ` · ${m.location}` : ''}
                    </span>
                  </span>
                  {startMutation.isPending && startMutation.variables === m.id ? (
                    <Spinner className="text-jbj-emerald" />
                  ) : (
                    <MessageCircle className="h-3.5 w-3.5 shrink-0 text-jbj-bronze" strokeWidth={1.7} />
                  )}
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
