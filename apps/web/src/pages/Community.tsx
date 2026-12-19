import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient
} from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  BarChart3,
  Camera,
  Check,
  Copy,
  Flag,
  Heart,
  HelpCircle,
  Info,
  Lock,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Pin,
  Plus,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
  type LucideIcon
} from 'lucide-react';
import {
  COMMENT_BODY_MAX,
  POLL_DEFAULT_DURATION_DAYS,
  POLL_DURATION_DAYS,
  POLL_DURATION_LABELS,
  POLL_OPTION_LABEL_MAX,
  POLL_OPTION_MAX,
  POLL_OPTION_MIN,
  POST_BODY_MAX,
  REACTION_LABELS,
  REACTION_SENTENCES,
  REACTION_TYPES,
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  ROLE_LABELS,
  apiErrorMessage,
  canManageMembers,
  commentBodySchema,
  createPostSchema,
  reportSchema,
  type PollDurationDays,
  type ReactionType,
  type ReportReason
} from '@jbj/shared';
import { Button, Dialog, DialogClose, DialogContent, FormAlert, Spinner, Textarea } from '@jbj/ui';
import { Avatar, Card, Pill, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { eventTile, firstName, formatDateTime, formatEventTime, timeAgo } from '../lib/format';
import type { CommunityReport, Post, PostComment, PostPage, Profile } from '../lib/types';

const FEED_KEY = ['community', 'posts'] as const;
const REPORTS_KEY = ['community', 'reports'] as const;
const postKey = (postId: string) => ['community', 'post', postId] as const;

type PostKindValue = Post['kind'];
type PostAuthor = Post['author'];
type PollState = NonNullable<Post['poll']>;
type Notify = (message: string, action?: { label: string; run: () => void }) => void;
type Tab = 'feed' | 'notices' | 'reports';

interface ReplyTarget {
  commentId: string;
  rootId: string;
  authorId: string;
  authorName: string;
}

const reportsQuery = {
  queryKey: REPORTS_KEY,
  queryFn: async (): Promise<CommunityReport[]> => unwrap(await api.GET('/api/community/reports'))
};

/** Committee roles wear deep emerald; members wear warm gold, matching the emblem. */
function authorTone(role: Profile['role'] | undefined) {
  return role === undefined || role === 'MEMBER' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-emerald text-jbj-ivory';
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function makeTempId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/* ------------------------------------------------------------------ */
/* Cache helpers: optimistic updates stay in sync across every copy of  */
/* a post (feed pages, notices and a shared-link permalink).            */
/* ------------------------------------------------------------------ */

function updateCachedPost(queryClient: QueryClient, postId: string, update: (post: Post) => Post) {
  queryClient.setQueriesData<InfiniteData<PostPage>>({ queryKey: FEED_KEY }, (data) => {
    if (!data) return data;
    return {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        posts: page.posts.map((post) => (post.id === postId ? update(post) : post))
      }))
    };
  });
  if (queryClient.getQueryData<Post>(postKey(postId))) {
    queryClient.setQueryData<Post>(postKey(postId), (current) => (current ? update(current) : current));
  }
}

function removeCachedPost(queryClient: QueryClient, postId: string) {
  queryClient.setQueriesData<InfiniteData<PostPage>>({ queryKey: FEED_KEY }, (data) => {
    if (!data) return data;
    return {
      ...data,
      pages: data.pages.map((page) => ({ ...page, posts: page.posts.filter((post) => post.id !== postId) }))
    };
  });
  queryClient.removeQueries({ queryKey: postKey(postId), exact: true });
}

function insertOptimisticPost(queryClient: QueryClient, temp: Post) {
  const filters: Array<'all' | 'notices'> = temp.kind === 'ANNOUNCEMENT' ? ['all', 'notices'] : ['all'];
  for (const filter of filters) {
    queryClient.setQueryData<InfiniteData<PostPage>>(['community', 'posts', filter], (data) => {
      if (!data || data.pages.length === 0) return data;
      const [first, ...rest] = data.pages;
      if (!first) return data;
      const posts = [...first.posts];
      // Pinned notices stay on top; a new post lands right after them.
      let index = 0;
      while (index < posts.length && posts[index]?.pinned) index += 1;
      posts.splice(index, 0, temp);
      return { ...data, pages: [{ ...first, posts }, ...rest] };
    });
  }
}

function replaceOptimisticPost(queryClient: QueryClient, tempId: string, post: Post) {
  let replaced = false;
  for (const filter of ['all', 'notices'] as const) {
    queryClient.setQueryData<InfiniteData<PostPage>>(['community', 'posts', filter], (data) => {
      if (!data) return data;
      let touched = false;
      const pages = data.pages.map((page) => {
        if (!page.posts.some((item) => item.id === tempId)) return page;
        touched = true;
        return { ...page, posts: page.posts.map((item) => (item.id === tempId ? post : item)) };
      });
      if (!touched) return data;
      replaced = true;
      return { ...data, pages };
    });
  }
  if (!replaced) insertOptimisticPost(queryClient, post);
}

function removeOptimisticPost(queryClient: QueryClient, tempId: string) {
  queryClient.setQueriesData<InfiniteData<PostPage>>({ queryKey: FEED_KEY }, (data) => {
    if (!data) return data;
    return {
      ...data,
      pages: data.pages.map((page) => ({ ...page, posts: page.posts.filter((post) => post.id !== tempId) }))
    };
  });
}

async function copyPostLink(postId: string, notify: Notify) {
  const url = `${window.location.origin}/community?post=${encodeURIComponent(postId)}`;
  try {
    await navigator.clipboard.writeText(url);
    notify('Link copied — paste it in Messages or WhatsApp.');
  } catch {
    notify(`Copy this link: ${url}`);
  }
}

/* ------------------------------------------------------------------ */
/* Optimistic shapes                                                    */
/* ------------------------------------------------------------------ */

function authorFromUser(user: Profile): PostAuthor {
  return {
    id: user.id,
    fullName: user.fullName,
    initials: user.initials,
    avatarUrl: user.avatarUrl ?? null,
    role: user.role
  };
}

function applyOptimisticReaction(post: Post, nextType: ReactionType | null, viewer: PostAuthor): Post {
  let tallies = post.reactions
    .map((tally) => ({ ...tally, reactors: tally.reactors.filter((reactor) => reactor.id !== viewer.id) }))
    .map((tally) => ({ ...tally, count: tally.reactors.length }))
    .filter((tally) => tally.count > 0);
  if (nextType) {
    const existing = tallies.find((tally) => tally.type === nextType);
    if (existing) {
      tallies = tallies.map((tally) =>
        tally.type === nextType ? { ...tally, reactors: [...tally.reactors, viewer], count: tally.count + 1 } : tally
      );
    } else {
      tallies = [...tallies, { type: nextType, count: 1, reactors: [viewer] }];
    }
  }
  tallies = [...tallies].sort((a, b) => REACTION_TYPES.indexOf(a.type) - REACTION_TYPES.indexOf(b.type));
  return {
    ...post,
    reacted: nextType !== null,
    myReaction: nextType,
    reactionCount: tallies.reduce((sum, tally) => sum + tally.count, 0),
    reactions: tallies
  };
}

/**
 * A quick, honest guess for the tap-to-vote moment. When results were hidden
 * we only mark the choice; the server's fresh counts arrive a moment later.
 */
function applyOptimisticPollVote(poll: PollState, optionIds: string[]): PollState {
  if (!poll.resultsVisible) {
    return {
      ...poll,
      voted: true,
      yourOptionIds: optionIds,
      options: poll.options.map((option) => ({ ...option, selected: optionIds.includes(option.id) }))
    };
  }
  const totalVotes = poll.voted ? poll.totalVotes : poll.totalVotes + 1;
  const options = poll.options.map((option) => {
    const was = poll.yourOptionIds.includes(option.id);
    const now = optionIds.includes(option.id);
    const count = Math.max(0, option.count + (now ? 1 : 0) - (was ? 1 : 0));
    return {
      ...option,
      count,
      selected: now,
      percent: totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0
    };
  });
  return { ...poll, voted: true, totalVotes, yourOptionIds: optionIds, options };
}

function buildOptimisticPost(input: {
  id: string;
  user: Profile;
  body: string;
  kind: PostKindValue;
  poll?: { options: string[]; allowMultiple: boolean; maxSelections?: number; durationDays: PollDurationDays };
}): Post {
  const { id, user, body, kind, poll } = input;
  const moderator = canManageMembers(user.role);
  return {
    id,
    kind,
    body,
    author: authorFromUser(user),
    createdAt: new Date().toISOString(),
    reactionCount: 0,
    reacted: false,
    myReaction: null,
    reactions: [],
    commentCount: 0,
    comments: [],
    mine: true,
    canRemove: true,
    reported: false,
    pinned: false,
    canPin: moderator && kind === 'ANNOUNCEMENT',
    acknowledged: false,
    acknowledgementCount: 0,
    canAcknowledge: kind === 'ANNOUNCEMENT',
    canResolve: kind === 'RECOMMENDATION',
    resolved: false,
    poll: poll
      ? {
          closesAt: new Date(Date.now() + poll.durationDays * 86_400_000).toISOString(),
          closed: false,
          closedAt: null,
          allowMultiple: poll.allowMultiple,
          maxSelections: poll.allowMultiple ? (poll.maxSelections ?? null) : null,
          totalVotes: 0,
          options: poll.options.map((label, index) => ({
            id: `${id}-option-${index}`,
            label,
            count: 0,
            percent: 0,
            selected: false
          })),
          voted: false,
          yourOptionIds: [],
          // The member who asked always sees turnout, matching the server.
          resultsVisible: true,
          canClose: true,
          canRemind: true,
          remindedAt: null
        }
      : null
  };
}

/* ------------------------------------------------------------------ */
/* Small presentation helpers                                           */
/* ------------------------------------------------------------------ */

function useDismiss(open: boolean, onClose: () => void, ref: RefObject<HTMLElement | null>) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) closeRef.current();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, ref]);
}

function ReactionIcon({ type, className }: { type: ReactionType; className?: string }) {
  if (type === 'DUA') return <Heart className={cn('h-4 w-4 shrink-0', className)} strokeWidth={1.8} fill="currentColor" />;
  if (type === 'MASHALLAH') return <Sparkles className={cn('h-4 w-4 shrink-0', className)} strokeWidth={1.8} />;
  if (type === 'JAZAKALLAH') return <Star className={cn('h-4 w-4 shrink-0', className)} strokeWidth={1.8} />;
  return <Award className={cn('h-4 w-4 shrink-0', className)} strokeWidth={1.8} />;
}

/** Highlights `@Full Name` mentions in comments; purely presentational. */
function renderMentions(text: string): ReactNode {
  const pattern = /@[\p{L}][\p{L}'’-]*(?:[ \t]+[\p{L}][\p{L}'’-]*){0,2}/gu;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    nodes.push(
      <span key={key++} className="font-semibold text-jbj-emerald">
        {match[0]}
      </span>
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function closesIn(value: string): string {
  const ms = new Date(value).getTime() - Date.now();
  if (Number.isNaN(ms) || ms <= 0) return 'soon';
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.ceil(minutes / 60);
  if (hours < 24) return `in ${hours}h`;
  const days = Math.ceil(hours / 24);
  return `in ${days} ${days === 1 ? 'day' : 'days'}`;
}

function kindWord(kind: PostKindValue): string | null {
  if (kind === 'ANNOUNCEMENT') return 'Notice';
  if (kind === 'POLL') return 'Poll';
  if (kind === 'RECOMMENDATION') return 'Recommendation';
  return null;
}

/* ------------------------------------------------------------------ */
/* Composer                                                             */
/* ------------------------------------------------------------------ */

interface ComposerDraft {
  body: string;
  mode: 'NOTE' | 'ANNOUNCEMENT';
  askFamily: boolean;
  pollMode: boolean;
  pollOptions: string[];
  allowMultiple: boolean;
  durationDays: PollDurationDays;
}

function loadComposerDraft(key: string): ComposerDraft | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ComposerDraft>;
    if (typeof parsed.body !== 'string') return null;
    const durationDays = POLL_DURATION_DAYS.find((days) => days === parsed.durationDays) ?? POLL_DEFAULT_DURATION_DAYS;
    const pollOptions =
      Array.isArray(parsed.pollOptions) &&
      parsed.pollOptions.length >= POLL_OPTION_MIN &&
      parsed.pollOptions.length <= POLL_OPTION_MAX &&
      parsed.pollOptions.every((option) => typeof option === 'string')
        ? parsed.pollOptions
        : ['', ''];
    return {
      body: parsed.body,
      mode: parsed.mode === 'ANNOUNCEMENT' ? 'ANNOUNCEMENT' : 'NOTE',
      askFamily: Boolean(parsed.askFamily),
      pollMode: Boolean(parsed.pollMode),
      pollOptions,
      allowMultiple: Boolean(parsed.allowMultiple),
      durationDays
    };
  } catch {
    return null;
  }
}

function ComposerChip({
  active,
  disabled,
  onClick,
  icon: Icon,
  children,
  title
}: {
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  icon: LucideIcon;
  children: ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      title={title}
      className={cn(
        'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold whitespace-nowrap transition',
        active
          ? 'border-jbj-emerald/30 bg-jbj-emerald/8 text-jbj-emerald'
          : 'border-jbj-charcoal/8 bg-jbj-soft/60 text-[#4a4c42] hover:bg-jbj-surface',
        disabled && 'cursor-not-allowed opacity-50 hover:bg-jbj-soft/60'
      )}
    >
      <Icon className="h-3.5 w-3.5 text-jbj-emerald" strokeWidth={1.8} />
      {children}
    </button>
  );
}

interface CreatePostInput {
  body: string;
  kind: PostKindValue;
  poll?: { options: string[]; allowMultiple: boolean; maxSelections?: number; durationDays: PollDurationDays };
  tempPost: Post;
}

function Composer({ fixedNotice, notify }: { fixedNotice: boolean; notify: Notify }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const moderator = canManageMembers(user?.role);
  const storageKey = user ? `jbj:community:draft:${user.id}:${fixedNotice ? 'notice' : 'feed'}` : null;
  const [initial] = useState<ComposerDraft | null>(() => (storageKey ? loadComposerDraft(storageKey) : null));

  const [expanded, setExpanded] = useState(() => Boolean(initial && (initial.body.trim() || initial.pollMode)));
  const [body, setBody] = useState(initial?.body ?? '');
  const [mode, setMode] = useState<'NOTE' | 'ANNOUNCEMENT'>(fixedNotice || initial?.mode === 'ANNOUNCEMENT' ? 'ANNOUNCEMENT' : 'NOTE');
  const [askFamily, setAskFamily] = useState(fixedNotice ? false : (initial?.askFamily ?? false));
  const [pollMode, setPollMode] = useState(fixedNotice ? false : (initial?.pollMode ?? false));
  const [pollOptions, setPollOptions] = useState<string[]>(fixedNotice ? ['', ''] : (initial?.pollOptions ?? ['', '']));
  const [allowMultiple, setAllowMultiple] = useState(!fixedNotice && (initial?.allowMultiple ?? false));
  const [durationDays, setDurationDays] = useState<PollDurationDays>(initial?.durationDays ?? POLL_DEFAULT_DURATION_DAYS);
  const [problem, setProblem] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!storageKey) return;
    const empty = body.trim() === '' && !pollMode && pollOptions.every((option) => option.trim() === '');
    try {
      if (empty) {
        window.localStorage.removeItem(storageKey);
        return;
      }
      const draft: ComposerDraft = { body, mode, askFamily, pollMode, pollOptions, allowMultiple, durationDays };
      window.localStorage.setItem(storageKey, JSON.stringify(draft));
    } catch {
      // Drafts are best-effort; private browsing or full storage must never block posting.
    }
  }, [storageKey, body, mode, askFamily, pollMode, pollOptions, allowMultiple, durationDays]);

  const kind: PostKindValue = fixedNotice
    ? 'ANNOUNCEMENT'
    : pollMode
      ? 'POLL'
      : askFamily
        ? 'RECOMMENDATION'
        : moderator && mode === 'ANNOUNCEMENT'
          ? 'ANNOUNCEMENT'
          : 'NOTE';

  const length = body.trim().length;
  const over = length > POST_BODY_MAX;
  const nearLimit = length >= POST_BODY_MAX - 200;

  const create = useMutation({
    mutationFn: async (input: CreatePostInput) =>
      unwrap(
        await api.POST('/api/community/posts', {
          body: { body: input.body, kind: input.kind, ...(input.poll ? { poll: input.poll } : {}) }
        })
      ),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: FEED_KEY });
      insertOptimisticPost(queryClient, input.tempPost);
    },
    onSuccess: (created, input) => {
      replaceOptimisticPost(queryClient, input.tempPost.id, created);
      setBody('');
      setMode('NOTE');
      setAskFamily(false);
      setPollMode(false);
      setPollOptions(['', '']);
      setAllowMultiple(false);
      setDurationDays(POLL_DEFAULT_DURATION_DAYS);
      setProblem(null);
      setExpanded(false);
      notify(
        created.kind === 'ANNOUNCEMENT'
          ? 'Notice shared with the family.'
          : created.kind === 'POLL'
            ? 'Poll shared — voting is open.'
            : created.kind === 'RECOMMENDATION'
              ? 'Question shared with the family.'
              : 'Shared with the family.'
      );
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    },
    onError: (error, input) => {
      removeOptimisticPost(queryClient, input.tempPost.id);
      setProblem(apiErrorMessage(error, 'Your post was not shared. Try again in a moment.'));
    }
  });

  if (!user) return null;

  const expand = (focus = true) => {
    setExpanded(true);
    if (focus) window.setTimeout(() => textRef.current?.focus(), 30);
  };

  const togglePoll = () => {
    if (fixedNotice) return;
    const next = !pollMode;
    setPollMode(next);
    setAskFamily(false);
    setMode('NOTE');
    if (next) {
      setExpanded(true);
      setPollOptions((options) => (options.length < POLL_OPTION_MIN ? ['', ''] : options));
      window.setTimeout(() => textRef.current?.focus(), 30);
    }
  };

  const toggleAsk = () => {
    if (fixedNotice) return;
    const next = !askFamily;
    setAskFamily(next);
    setPollMode(false);
    setMode('NOTE');
    if (next) expand();
    else setExpanded(true);
  };

  const toggleNotice = () => {
    if (!moderator || fixedNotice) return;
    const next = mode !== 'ANNOUNCEMENT';
    setMode(next ? 'ANNOUNCEMENT' : 'NOTE');
    setPollMode(false);
    setAskFamily(false);
    expand();
  };

  const addPollOption = () => setPollOptions((options) => (options.length >= POLL_OPTION_MAX ? options : [...options, '']));
  const removePollOption = (index: number) =>
    setPollOptions((options) => (options.length <= POLL_OPTION_MIN ? options : options.filter((_, i) => i !== index)));
  const setPollOption = (index: number, value: string) =>
    setPollOptions((options) => options.map((option, i) => (i === index ? value : option)));

  const submit = () => {
    const parsed = createPostSchema.safeParse({
      body,
      kind,
      poll: kind === 'POLL' ? { options: pollOptions, allowMultiple, maxSelections: null, durationDays } : null
    });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Write something first.');
      return;
    }
    const values = parsed.data;
    const poll: CreatePostInput['poll'] = values.poll
      ? {
          options: values.poll.options,
          allowMultiple: values.poll.allowMultiple,
          ...(values.poll.maxSelections !== null ? { maxSelections: values.poll.maxSelections } : {}),
          durationDays: values.poll.durationDays
        }
      : undefined;
    const tempPost = buildOptimisticPost({ id: makeTempId('temp-p'), user, body: values.body, kind: values.kind, poll });
    setProblem(null);
    create.mutate({ body: values.body, kind: values.kind, poll, tempPost });
  };

  const placeholder = pollMode
    ? 'Ask the family a question — the poll options go underneath…'
    : fixedNotice || kind === 'ANNOUNCEMENT'
      ? 'Write a notice for the whole family…'
      : askFamily
        ? 'Ask the family a question…'
        : 'Share something with the family…';
  const submitLabel = create.isPending
    ? 'Posting…'
    : kind === 'ANNOUNCEMENT'
      ? 'Post notice'
      : kind === 'POLL'
        ? 'Post poll'
        : 'Post';

  if (!expanded) {
    return (
      <section className="rounded-[22px] border border-jbj-charcoal/8 bg-jbj-surface p-3 shadow-card" aria-label="Share with the family">
        <div className="flex items-center gap-2.5">
          <Avatar initials={user.initials} src={user.avatarUrl} tone={authorTone(user.role)} size="md" />
          <button
            type="button"
            onClick={() => expand()}
            aria-expanded={false}
            className="h-11 min-w-0 flex-1 cursor-text truncate rounded-full bg-jbj-soft px-4 text-left text-[13.5px] text-jbj-muted transition hover:bg-jbj-soft/70 hover:ring-1 hover:ring-jbj-charcoal/10"
          >
            {fixedNotice ? 'Write a notice for the whole family…' : 'Share something with the family…'}
          </button>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:pl-[46px]">
          {!fixedNotice ? (
            <>
              <ComposerChip icon={BarChart3} onClick={togglePoll}>
                Poll
              </ComposerChip>
              <ComposerChip icon={HelpCircle} onClick={toggleAsk}>
                Ask the family
              </ComposerChip>
            </>
          ) : null}
          {!fixedNotice ? (
            <ComposerChip icon={Camera} disabled title="Photo sharing arrives with the media pipeline — coming soon.">
              Photo
            </ComposerChip>
          ) : null}
          {moderator && !fixedNotice ? (
            <ComposerChip icon={Megaphone} onClick={toggleNotice}>
              Notice
            </ComposerChip>
          ) : null}
          <span className="ml-auto hidden items-center gap-1.5 text-[10.5px] text-jbj-muted sm:inline-flex">
            <Lock className="h-3 w-3 text-jbj-bronze" strokeWidth={1.8} /> Approved members only
          </span>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-[22px] border border-jbj-charcoal/8 bg-jbj-surface p-3 shadow-card" aria-label="Share with the family">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!create.isPending) submit();
        }}
      >
        <div className="flex items-start gap-2.5">
          <Avatar initials={user.initials} src={user.avatarUrl} tone={authorTone(user.role)} size="md" className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <textarea
              ref={textRef}
              value={body}
              onChange={(event) => {
                setBody(event.target.value);
                if (problem) setProblem(null);
              }}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  event.preventDefault();
                  if (!create.isPending) submit();
                } else if (event.key === 'Escape' && body.trim() === '' && !pollMode) {
                  setExpanded(false);
                }
              }}
              rows={pollMode ? 2 : 3}
              autoFocus
              aria-label={kind === 'ANNOUNCEMENT' ? 'Write a committee notice' : kind === 'POLL' ? 'Poll question' : 'Share with the family'}
              placeholder={placeholder}
              className="block min-h-[84px] w-full resize-y border-0 bg-transparent px-1 py-0.5 text-[15.5px] leading-[1.6] text-jbj-charcoal outline-none placeholder:text-jbj-muted"
            />

            {pollMode ? (
              <fieldset className="mt-1 mb-2 rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft/60 p-3">
                <legend className="px-1 text-[10px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">
                  Poll options · {POLL_OPTION_MIN}–{POLL_OPTION_MAX}
                </legend>
                <div className="grid gap-1.5">
                  {pollOptions.map((option, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <span className="w-4 shrink-0 text-right text-[11px] font-bold text-jbj-muted tabular-nums">{index + 1}</span>
                      <input
                        value={option}
                        onChange={(event) => setPollOption(index, event.target.value)}
                        maxLength={POLL_OPTION_LABEL_MAX}
                        aria-label={`Poll option ${index + 1}`}
                        placeholder={index === 0 ? 'First option' : index === 1 ? 'Second option' : `Option ${index + 1}`}
                        className="h-10 min-w-0 flex-1 rounded-xl border border-jbj-charcoal/10 bg-jbj-surface px-3 text-[13.5px] text-jbj-charcoal outline-none transition placeholder:text-jbj-muted focus:ring-2 focus:ring-jbj-gold/50"
                      />
                      {pollOptions.length > POLL_OPTION_MIN ? (
                        <button
                          type="button"
                          onClick={() => removePollOption(index)}
                          aria-label={`Remove option ${index + 1}`}
                          className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-jbj-muted transition hover:bg-jbj-terracotta/10 hover:text-jbj-terracotta"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={2} />
                        </button>
                      ) : (
                        <span className="w-8 shrink-0" aria-hidden />
                      )}
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                  {pollOptions.length < POLL_OPTION_MAX ? (
                    <button
                      type="button"
                      onClick={addPollOption}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full px-2 text-[11.5px] font-bold text-jbj-emerald transition hover:bg-jbj-emerald/5"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={2} /> Add option
                    </button>
                  ) : null}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] font-semibold text-jbj-muted">
                    <input
                      type="checkbox"
                      checked={allowMultiple}
                      onChange={(event) => setAllowMultiple(event.target.checked)}
                      className="h-3.5 w-3.5 accent-jbj-emerald"
                    />
                    Allow multiple answers
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-jbj-muted">
                    Closes in
                    <select
                      value={durationDays}
                      onChange={(event) => {
                        const next = POLL_DURATION_DAYS.find((days) => String(days) === event.target.value);
                        if (next) setDurationDays(next);
                      }}
                      aria-label="Poll closes after"
                      className="h-8 cursor-pointer rounded-full border border-jbj-charcoal/10 bg-jbj-surface px-2.5 text-[11.5px] font-bold text-jbj-charcoal outline-none focus:ring-2 focus:ring-jbj-gold/50"
                    >
                      {POLL_DURATION_DAYS.map((days) => (
                        <option key={days} value={days}>
                          {POLL_DURATION_LABELS[days]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-jbj-muted">
                  <Lock className="h-3 w-3 text-jbj-bronze" strokeWidth={1.8} /> Secret ballot · results appear after a member votes
                </p>
              </fieldset>
            ) : null}

            {problem ? (
              <div className="mt-2">
                <FormAlert>{problem}</FormAlert>
              </div>
            ) : null}

            <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-jbj-charcoal/8 pt-2.5">
              {!fixedNotice ? (
                <>
                  <ComposerChip icon={BarChart3} active={pollMode} onClick={togglePoll}>
                    Poll
                  </ComposerChip>
                  <ComposerChip icon={HelpCircle} active={askFamily} onClick={toggleAsk}>
                    Ask
                  </ComposerChip>
                  <ComposerChip icon={Camera} disabled title="Photo sharing arrives with the media pipeline — coming soon.">
                    Photo
                  </ComposerChip>
                </>
              ) : null}
              {moderator && !fixedNotice && !pollMode && !askFamily ? (
                <div role="group" aria-label="Post type" className="flex rounded-full border border-jbj-charcoal/10 bg-jbj-soft/60 p-0.5 text-[11px] font-bold">
                  {(['NOTE', 'ANNOUNCEMENT'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => (option === 'ANNOUNCEMENT' ? toggleNotice() : setMode('NOTE'))}
                      aria-pressed={mode === option}
                      className={cn(
                        'h-7 cursor-pointer rounded-full px-2.5 transition',
                        mode === option
                          ? option === 'ANNOUNCEMENT'
                            ? 'bg-jbj-emerald text-jbj-ivory'
                            : 'bg-jbj-surface text-jbj-emerald shadow-sm'
                          : 'text-jbj-muted hover:text-jbj-charcoal'
                      )}
                    >
                      {option === 'NOTE' ? 'Note' : 'Notice'}
                    </button>
                  ))}
                </div>
              ) : null}
              {askFamily ? <Pill tone="gold">Ask the family</Pill> : null}
              {kind === 'ANNOUNCEMENT' ? <Pill tone="green">Committee notice</Pill> : null}

              <span className="ml-auto flex items-center gap-1.5">
                <span
                  className={cn(
                    'text-[11px] tabular-nums transition-opacity duration-200',
                    nearLimit || over ? 'opacity-100' : 'opacity-0',
                    over ? 'font-bold text-jbj-terracotta' : 'text-jbj-muted'
                  )}
                  aria-hidden={!nearLimit && !over}
                >
                  {length}/{POST_BODY_MAX}
                </span>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="inline-flex h-9 cursor-pointer items-center rounded-full px-2.5 text-[12px] font-semibold text-jbj-muted transition hover:bg-jbj-soft hover:text-jbj-charcoal"
                >
                  Close
                </button>
                <Button type="submit" variant="primary" size="sm" className="h-9 px-4 text-[12.5px]" disabled={create.isPending || length === 0}>
                  {create.isPending ? (
                    <>
                      <Spinner /> {submitLabel}
                    </>
                  ) : (
                    submitLabel
                  )}
                </Button>
              </span>
            </div>
            <p className="mt-1.5 hidden items-center gap-1.5 text-[10.5px] text-jbj-muted sm:flex">
              <Lock className="h-3 w-3 text-jbj-bronze" strokeWidth={1.8} />
              Visible to approved Jammat members only. Drafts stay on this device until posted.
            </p>
          </div>
        </div>
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Report dialog                                                        */
/* ------------------------------------------------------------------ */

function ReportDialog({
  post,
  open,
  onOpenChange
}: {
  post: Post;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState<ReportReason>('SPAM');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const report = useMutation({
    mutationFn: async (input: { postId: string; reason: ReportReason; note?: string }) =>
      unwrap(
        await api.POST('/api/community/posts/{id}/report', {
          params: { path: { id: input.postId } },
          body: { reason: input.reason, note: input.note }
        })
      ),
    onSuccess: () => {
      handleOpen(false);
      updateCachedPost(queryClient, post.id, (current) => ({ ...current, reported: true }));
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: REPORTS_KEY });
    },
    onError: (error) => setProblem(apiErrorMessage(error, 'The report was not sent. Try again in a moment.'))
  });

  function handleOpen(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setReason('SPAM');
      setNote('');
      setProblem(null);
      report.reset();
    }
  }

  const submit = () => {
    const parsed = reportSchema.safeParse({ reason, note });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Choose a reason for the report.');
      return;
    }
    setProblem(null);
    report.mutate({ postId: post.id, reason: parsed.data.reason, note: parsed.data.note });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogContent
        title="Report this post"
        description={`${post.author.fullName}’s post will go to the committee for review. Only the committee sees reports.`}
      >
        <form
          noValidate
          className="grid gap-3.5"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <fieldset className="grid gap-1.5">
            <legend className="mb-1.5 text-[12.5px] font-bold">What is wrong with it?</legend>
            {REPORT_REASONS.map((value) => (
              <label
                key={value}
                className={cn(
                  'flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-[13px] font-semibold transition',
                  reason === value
                    ? 'border-jbj-emerald bg-jbj-emerald/5 text-jbj-emerald'
                    : 'border-jbj-charcoal/12 bg-jbj-soft hover:border-jbj-bronze/40'
                )}
              >
                <input
                  type="radio"
                  name={`report-reason-${post.id}`}
                  value={value}
                  checked={reason === value}
                  onChange={() => setReason(value)}
                  className="accent-jbj-emerald"
                />
                {REPORT_REASON_LABELS[value]}
              </label>
            ))}
          </fieldset>

          <div>
            <label htmlFor={`report-note-${post.id}`} className="mb-1.5 block text-[12.5px] font-bold">
              Anything to add? <span className="font-semibold text-jbj-muted">Optional</span>
            </label>
            <Textarea
              id={`report-note-${post.id}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={REPORT_NOTE_MAX}
              placeholder={`Up to ${REPORT_NOTE_MAX} characters. Keep it factual and brief.`}
              className="min-h-[72px] text-[13px]"
            />
          </div>
          {problem ? <FormAlert>{problem}</FormAlert> : null}

          <div className="flex items-center justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost" size="sm">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" size="sm" disabled={report.isPending}>
              {report.isPending ? (
                <>
                  <Spinner /> Sending…
                </>
              ) : (
                <>
                  <Flag className="h-3 w-3" strokeWidth={1.9} /> Send report
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Reaction controls                                                    */
/* ------------------------------------------------------------------ */

function ReactionButton({
  post,
  onPick,
  disabled
}: {
  post: Post;
  onPick: (type: ReactionType) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const mine = post.myReaction;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-pressed={post.reacted}
        aria-label={mine ? `Your reaction: ${REACTION_LABELS[mine]}. Change or remove it` : 'React to this post'}
        className={cn(
          'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold transition hover:bg-jbj-soft disabled:cursor-not-allowed disabled:opacity-50',
          mine ? 'text-jbj-emerald' : 'text-[#5d5f55] hover:text-jbj-charcoal'
        )}
      >
        {mine ? (
          <ReactionIcon type={mine} className="h-4 w-4 text-jbj-emerald" />
        ) : (
          <Heart className="h-4 w-4 text-jbj-bronze" strokeWidth={1.8} />
        )}
        <span className="hidden sm:inline">{mine ? REACTION_LABELS[mine] : 'React'}</span>
        <span className="text-[11.5px] font-semibold text-jbj-muted tabular-nums">{post.reactionCount > 0 ? post.reactionCount : ''}</span>
      </button>
      {open ? (
        <div
          role="group"
          aria-label="Choose a reaction"
          className="community-pop absolute bottom-11 left-0 z-30 flex w-max max-w-[min(26rem,calc(100vw-4.5rem))] flex-wrap gap-1 rounded-[22px] border border-jbj-charcoal/10 bg-jbj-surface p-1.5 shadow-pop"
        >
          {REACTION_TYPES.map((type) => {
            const chosen = mine === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onPick(type);
                }}
                aria-pressed={chosen}
                className={cn(
                  'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-bold whitespace-nowrap transition',
                  chosen ? 'bg-jbj-emerald/8 text-jbj-emerald' : 'text-[#4a4c42] hover:bg-jbj-soft'
                )}
              >
                <ReactionIcon type={type} className={cn('h-3.5 w-3.5', chosen ? 'text-jbj-emerald' : 'text-jbj-bronze')} />
                {REACTION_LABELS[type]}
                {chosen ? <Check className="h-3 w-3" strokeWidth={2.4} /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function ReactionSummary({ post }: { post: Post }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const top = [...post.reactions].sort((a, b) => b.count - a.count)[0];
  if (!top) return null;
  const names = top.reactors.map((reactor) => firstName(reactor.fullName));
  const who =
    names.length <= 2
      ? names.join(' and ')
      : `${names[0]}, ${names[1]} and ${names.length - 2} ${names.length - 2 === 1 ? 'other' : 'others'}`;
  return (
    <div ref={ref} className="relative mt-2.5">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="true"
        className="inline-flex cursor-pointer items-center gap-2 rounded-full py-0.5 pr-2 text-left text-[11.5px] leading-snug text-jbj-muted transition hover:text-jbj-charcoal"
      >
        <span className="grid h-[21px] w-[21px] shrink-0 place-items-center rounded-full bg-jbj-gold/15 text-jbj-bronze">
          <ReactionIcon type={top.type} className="h-3 w-3" />
        </span>
        <span>
          <b className="font-semibold text-jbj-charcoal">{who}</b> {REACTION_SENTENCES[top.type]}
        </span>
      </button>
      {open ? (
        <div
          role="group"
          aria-label="Who reacted"
          className="community-pop absolute top-7 left-0 z-30 max-h-60 w-[min(19rem,calc(100vw-4.5rem))] overflow-y-auto rounded-2xl border border-jbj-charcoal/10 bg-jbj-surface p-3 shadow-pop"
        >
          <ul className="grid gap-2">
            {post.reactions.map((tally) => (
              <li key={tally.type}>
                <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-jbj-charcoal">
                  <ReactionIcon type={tally.type} className="h-3.5 w-3.5 text-jbj-bronze" />
                  {REACTION_LABELS[tally.type]}
                  <span className="font-semibold text-jbj-muted">· {tally.count}</span>
                </div>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-jbj-muted">
                  {tally.reactors.map((reactor) => reactor.fullName).join(', ')}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Post card                                                            */
/* ------------------------------------------------------------------ */

function MenuItem({
  icon: Icon,
  children,
  onClick,
  danger,
  disabled
}: {
  icon: LucideIcon;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-left text-[12.5px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45',
        danger ? 'text-jbj-terracotta hover:bg-jbj-terracotta/8' : 'text-jbj-charcoal hover:bg-jbj-soft'
      )}
    >
      <Icon className={cn('h-3.5 w-3.5', danger ? 'text-jbj-terracotta' : 'text-jbj-bronze')} strokeWidth={1.8} />
      {children}
    </button>
  );
}

function PostCard({ post, highlightCommentId, notify }: { post: Post; highlightCommentId?: string; notify: Notify }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const moderator = canManageMembers(user?.role);
  const pending = post.id.startsWith('temp-');
  const isNotice = post.kind === 'ANNOUNCEMENT';
  const poll = post.poll;
  const pollClosed = poll ? poll.closed || new Date(poll.closesAt).getTime() <= Date.now() : false;

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [commentsExpanded, setCommentsExpanded] = useState(() => Boolean(highlightCommentId));
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [draft, setDraft] = useState('');
  const [commentProblem, setCommentProblem] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const commentInputRef = useRef<HTMLInputElement>(null);
  useDismiss(menuOpen, () => setMenuOpen(false), menuRef);

  // A shared link (?post=…&comment=…) opens the thread and brings the comment into view.
  useEffect(() => {
    if (highlightCommentId) setCommentsExpanded(true);
  }, [highlightCommentId]);
  useEffect(() => {
    if (!highlightCommentId || !commentsExpanded) return;
    const timer = window.setTimeout(() => {
      const element = document.getElementById(`comment-${highlightCommentId}`);
      element?.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [highlightCommentId, commentsExpanded]);

  /* ----------------------------- mutations ----------------------------- */

  const react = useMutation({
    mutationFn: async (type: ReactionType) =>
      unwrap(
        await api.POST('/api/community/posts/{id}/reaction', {
          params: { path: { id: post.id } },
          body: { type }
        })
      ),
    scope: { id: `community-reaction-${post.id}` },
    onMutate: async (type) => {
      await queryClient.cancelQueries({ queryKey: FEED_KEY });
      if (!user) return;
      const viewer = authorFromUser(user);
      updateCachedPost(queryClient, post.id, (current) => {
        const nextType = current.myReaction === type ? null : type;
        return applyOptimisticReaction(current, nextType, viewer);
      });
    },
    onSuccess: (result) => {
      updateCachedPost(queryClient, post.id, (current) => ({
        ...current,
        reacted: result.reacted,
        reactionCount: result.count,
        myReaction: result.myReaction,
        reactions: result.reactions
      }));
    },
    onError: (error) => {
      notify(apiErrorMessage(error, 'Could not save that reaction.'));
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: postKey(post.id) });
    }
  });

  const ack = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/community/posts/{id}/acknowledgement', { params: { path: { id: post.id } } })),
    scope: { id: `community-ack-${post.id}` },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: FEED_KEY });
      updateCachedPost(queryClient, post.id, (current) => ({
        ...current,
        acknowledged: !current.acknowledged,
        acknowledgementCount: Math.max(0, current.acknowledgementCount + (current.acknowledged ? -1 : 1))
      }));
    },
    onSuccess: (result) => {
      updateCachedPost(queryClient, post.id, (current) => ({
        ...current,
        acknowledged: result.acknowledged,
        acknowledgementCount: result.count
      }));
    },
    onError: (error) => {
      notify(apiErrorMessage(error, 'That acknowledgement could not be saved.'));
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: postKey(post.id) });
    }
  });

  const vote = useMutation({
    mutationFn: async (input: { optionIds: string[] }) =>
      unwrap(
        await api.POST('/api/community/posts/{id}/poll/vote', {
          params: { path: { id: post.id } },
          body: { optionIds: input.optionIds }
        })
      ),
    scope: { id: `community-poll-${post.id}` },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: FEED_KEY });
      updateCachedPost(queryClient, post.id, (current) =>
        current.poll ? { ...current, poll: applyOptimisticPollVote(current.poll, input.optionIds) } : current
      );
    },
    onSuccess: (freshPoll) => {
      updateCachedPost(queryClient, post.id, (current) => ({ ...current, poll: freshPoll }));
    },
    onError: (error) => {
      notify(apiErrorMessage(error, 'Your vote could not be saved. Try again.'));
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: postKey(post.id) });
    }
  });

  const closePoll = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/community/posts/{id}/poll/close', { params: { path: { id: post.id } } })),
    onSuccess: (freshPoll) => {
      updateCachedPost(queryClient, post.id, (current) => ({ ...current, poll: freshPoll }));
      notify('Poll closed — results are now visible to everyone.');
    },
    onError: (error) => {
      notify(apiErrorMessage(error, 'That poll could not be closed.'));
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: postKey(post.id) });
    }
  });

  const remind = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/community/posts/{id}/poll/remind', { params: { path: { id: post.id } } })),
    onSuccess: (result) => {
      if (result.notified === 0) {
        notify('Everyone has already voted.');
        return;
      }
      updateCachedPost(queryClient, post.id, (current) =>
        current.poll
          ? { ...current, poll: { ...current.poll, canRemind: false, remindedAt: result.remindedAt } }
          : current
      );
      notify(`Reminder sent to ${result.notified} ${result.notified === 1 ? 'member' : 'members'} who have not voted yet.`);
    },
    onError: (error) => {
      notify(apiErrorMessage(error, 'That reminder could not be sent.'));
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: postKey(post.id) });
    }
  });

  const setPinned = useMutation({
    mutationFn: async (pinned: boolean) =>
      unwrap(
        await api.POST('/api/community/posts/{id}/pin', {
          params: { path: { id: post.id } },
          body: { pinned }
        })
      ),
    onSuccess: (updated) => {
      updateCachedPost(queryClient, post.id, () => updated);
      // Pinned notices sort to the top, so refetch to settle the order.
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      notify(updated.pinned ? 'Notice pinned to the top.' : 'Notice unpinned.');
    },
    onError: (error) => notify(apiErrorMessage(error, 'That notice could not be updated.'))
  });

  const resolve = useMutation({
    mutationFn: async (resolved: boolean) =>
      unwrap(
        await api.POST('/api/community/posts/{id}/resolve', {
          params: { path: { id: post.id } },
          body: { resolved }
        })
      ),
    onSuccess: (updated) => {
      updateCachedPost(queryClient, post.id, () => updated);
      notify(updated.resolved ? 'Marked as resolved — the family has an answer.' : 'Recommendation reopened.');
    },
    onError: (error) => {
      notify(apiErrorMessage(error, 'That recommendation could not be updated.'));
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
    }
  });

  const removePost = useMutation({
    mutationFn: async () =>
      unwrap(await api.DELETE('/api/community/posts/{id}', { params: { path: { id: post.id } } })),
    onSuccess: () => {
      setConfirmingRemove(false);
      removeCachedPost(queryClient, post.id);
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: REPORTS_KEY });
      notify(isNotice ? 'Notice removed.' : 'Post removed.');
    },
    onError: (error) => {
      setConfirmingRemove(false);
      notify(apiErrorMessage(error, 'That post could not be removed.'));
    }
  });

  const clearTempComment = (tempId: string) => {
    updateCachedPost(queryClient, post.id, (current) => ({
      ...current,
      comments: current.comments.filter((comment) => comment.id !== tempId),
      commentCount: Math.max(0, current.commentCount - 1)
    }));
  };

  const addComment = useMutation({
    mutationFn: async (input: { body: string; parentId?: string }) =>
      unwrap(
        await api.POST('/api/community/posts/{id}/comments', {
          params: { path: { id: post.id } },
          body: { body: input.body, ...(input.parentId ? { parentId: input.parentId } : {}) }
        })
      ),
    scope: { id: `community-comment-${post.id}` },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: FEED_KEY });
      if (!user) return {};
      const tempId = makeTempId('temp-c');
      const temp: PostComment = {
        id: tempId,
        body: input.body,
        author: authorFromUser(user),
        createdAt: new Date().toISOString(),
        mine: true,
        canRemove: false,
        parentId: replyTarget?.rootId ?? null
      };
      updateCachedPost(queryClient, post.id, (current) => ({
        ...current,
        comments: [...current.comments, temp],
        commentCount: current.commentCount + 1
      }));
      return { tempId };
    },
    onSuccess: (created, _input, context) => {
      const tempId = context?.tempId;
      updateCachedPost(queryClient, post.id, (current) => ({
        ...current,
        comments: current.comments.map((comment) => (comment.id === tempId ? created : comment))
      }));
      setDraft('');
      setReplyTarget(null);
      setCommentProblem(null);
      notify('Comment added.');
    },
    onError: (error, _input, context) => {
      if (context?.tempId) clearTempComment(context.tempId);
      setCommentProblem(apiErrorMessage(error, 'Your comment was not posted. Try again.'));
      setCommentsExpanded(true);
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: postKey(post.id) });
    }
  });

  const restoreComment = useMutation({
    mutationFn: async (commentId: string) =>
      unwrap(await api.POST('/api/community/comments/{id}/restore', { params: { path: { id: commentId } } })),
    onSuccess: (_restored, commentId) => {
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: postKey(post.id) });
      notify('Comment restored.');
      window.setTimeout(() => {
        // Let the refetch paint the restored comment before bringing it into view.
        document.getElementById(`comment-${commentId}`)?.scrollIntoView({
          block: 'nearest',
          behavior: prefersReducedMotion() ? 'auto' : 'smooth'
        });
      }, 180);
    },
    onError: (error) => {
      notify(apiErrorMessage(error, 'That comment could not be restored.'));
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: postKey(post.id) });
    }
  });

  const removeComment = useMutation({
    mutationFn: async (commentId: string) =>
      unwrap(await api.DELETE('/api/community/comments/{id}', { params: { path: { id: commentId } } })),
    scope: { id: `community-comment-remove-${post.id}` },
    onMutate: async (commentId) => {
      await queryClient.cancelQueries({ queryKey: FEED_KEY });
      updateCachedPost(queryClient, post.id, (current) => {
        const target = current.comments.find((comment) => comment.id === commentId);
        const replies = target && !target.parentId ? current.comments.filter((comment) => comment.parentId === commentId) : [];
        const removedIds = new Set([commentId, ...replies.map((reply) => reply.id)]);
        return {
          ...current,
          comments: current.comments.filter((comment) => !removedIds.has(comment.id)),
          commentCount: Math.max(0, current.commentCount - removedIds.size)
        };
      });
    },
    onSuccess: (_result, commentId) => {
      notify('Comment removed.', { label: 'Undo', run: () => restoreComment.mutate(commentId) });
    },
    onError: (error) => {
      notify(apiErrorMessage(error, 'That comment could not be removed.'));
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: postKey(post.id) });
    }
  });

  /* ------------------------------ handlers ----------------------------- */

  const selectPollOption = (optionId: string) => {
    if (!poll || pending) return;
    if (vote.isPending) return;
    if (pollClosed) {
      notify('This poll has closed.');
      return;
    }
    let nextIds: string[];
    if (poll.allowMultiple) {
      const chosen = new Set(poll.yourOptionIds);
      if (chosen.has(optionId)) chosen.delete(optionId);
      else chosen.add(optionId);
      if (chosen.size === 0) {
        notify('Keep at least one option chosen — pick another to swap.');
        return;
      }
      if (poll.maxSelections !== null && chosen.size > poll.maxSelections) {
        notify(`Choose up to ${poll.maxSelections} options.`);
        return;
      }
      nextIds = poll.options.map((option) => option.id).filter((id) => chosen.has(id));
    } else {
      if (poll.voted && poll.yourOptionIds.includes(optionId)) {
        notify('This is already your choice. Pick another option to change it.');
        return;
      }
      nextIds = [optionId];
    }
    vote.mutate({ optionIds: nextIds });
  };

  const startReply = (comment: PostComment) => {
    setReplyTarget({
      commentId: comment.id,
      rootId: comment.parentId ?? comment.id,
      authorId: comment.author.id,
      authorName: comment.author.fullName
    });
    setCommentsExpanded(true);
    window.setTimeout(() => commentInputRef.current?.focus(), 30);
  };

  const submitComment = () => {
    const parsed = commentBodySchema.safeParse(draft);
    if (!parsed.success) {
      setCommentProblem(parsed.error.issues[0]?.message ?? 'Write a comment first.');
      return;
    }
    let body = parsed.data;
    if (replyTarget && replyTarget.authorId !== user?.id) {
      const prefix = `@${replyTarget.authorName}`;
      if (!body.toLowerCase().startsWith(prefix.toLowerCase())) body = `${prefix} ${body}`;
    }
    const finalCheck = commentBodySchema.safeParse(body);
    if (!finalCheck.success) {
      setCommentProblem(finalCheck.error.issues[0]?.message ?? 'Keep the comment a little shorter.');
      return;
    }
    setCommentProblem(null);
    addComment.mutate({ body: finalCheck.data, ...(replyTarget ? { parentId: replyTarget.commentId } : {}) });
  };

  const focusComments = () => {
    setCommentsExpanded(true);
    window.setTimeout(() => commentInputRef.current?.focus(), 30);
  };

  /* ------------------------------- render ------------------------------ */

  const roots = post.comments.filter((comment) => !comment.parentId);
  const repliesByRoot = new Map<string, PostComment[]>();
  for (const comment of post.comments) {
    if (!comment.parentId) continue;
    const list = repliesByRoot.get(comment.parentId) ?? [];
    list.push(comment);
    repliesByRoot.set(comment.parentId, list);
  }
  const visibleRoots = commentsExpanded ? roots : roots.slice(0, 2);
  const word = kindWord(post.kind);
  const busy = pending || react.isPending;

  const actionButtons = (
    <>
      <button
        type="button"
        onClick={focusComments}
        disabled={pending}
        aria-label={`${post.commentCount} ${post.commentCount === 1 ? 'comment' : 'comments'} — add a comment`}
        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold text-[#5d5f55] transition hover:bg-jbj-soft hover:text-jbj-charcoal disabled:cursor-not-allowed disabled:opacity-50"
      >
        <MessageCircle className="h-4 w-4 text-jbj-bronze" strokeWidth={1.8} />
        <span className="tabular-nums">{post.commentCount}</span>
        <span className="hidden sm:inline">{post.commentCount === 1 ? 'comment' : 'comments'}</span>
      </button>
      <button
        type="button"
        onClick={() => void copyPostLink(post.id, notify)}
        disabled={pending}
        aria-label="Copy link to this post"
        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold text-[#5d5f55] transition hover:bg-jbj-soft hover:text-jbj-charcoal disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Share2 className="h-4 w-4 text-jbj-bronze" strokeWidth={1.8} />
        <span className="hidden sm:inline">Share</span>
      </button>
    </>
  );

  const renderComment = (comment: PostComment, isReply: boolean) => {
    const highlighted = Boolean(highlightCommentId && comment.id === highlightCommentId);
    return (
      <li
        key={comment.id}
        id={`comment-${comment.id}`}
        className={cn('flex items-start gap-2.5 rounded-2xl py-1.5', isReply && 'ml-6 sm:ml-9')}
      >
        <Avatar
          initials={comment.author.initials}
          src={comment.author.avatarUrl}
          tone={authorTone(comment.author.role)}
          size="xs"
          className="mt-0.5"
        />
        <div className={cn('min-w-0 flex-1 rounded-xl px-1 -mx-1', highlighted && 'community-comment-flash')}>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <b className="text-[12.5px] leading-tight text-jbj-charcoal">{comment.author.fullName}</b>
            {comment.author.role !== 'MEMBER' ? (
              <span className="text-[9.5px] font-extrabold tracking-[0.08em] text-jbj-bronze uppercase">
                {ROLE_LABELS[comment.author.role]}
              </span>
            ) : null}
            <span className="text-[11px] text-jbj-muted" title={formatDateTime(comment.createdAt)}>
              {timeAgo(comment.createdAt)}
            </span>
            <button
              type="button"
              onClick={() => startReply(comment)}
              disabled={pending}
              className="ml-auto cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-semibold text-jbj-muted transition hover:bg-jbj-soft hover:text-jbj-emerald disabled:cursor-not-allowed disabled:opacity-50"
            >
              Reply
            </button>
            {comment.canRemove && !pending ? (
              <button
                type="button"
                onClick={() => removeComment.mutate(comment.id)}
                disabled={removeComment.isPending || restoreComment.isPending}
                aria-label={`Remove comment by ${comment.author.fullName}`}
                className="-mr-1 grid h-7 w-7 cursor-pointer place-items-center rounded-full text-jbj-muted transition hover:bg-jbj-terracotta/10 hover:text-jbj-terracotta disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            ) : null}
          </div>
          <p className="mt-0.5 text-[13px] leading-[1.55] break-words whitespace-pre-wrap text-[#393c34]" dir="auto">
            {renderMentions(comment.body)}
          </p>
        </div>
      </li>
    );
  };

  return (
    <article
      aria-label={`${word ?? 'Post'} by ${post.author.fullName}`}
      className={cn(
        'relative rounded-[22px] border border-jbj-charcoal/8 bg-jbj-surface p-4 shadow-card sm:px-5 sm:py-[18px]',
        pending && 'opacity-80'
      )}
    >
      {post.pinned ? (
        <span aria-hidden className="absolute top-[18px] bottom-[18px] left-0 w-[3px] rounded-r-[3px] bg-jbj-emerald" />
      ) : null}

      {post.pinned ? (
        <div className="mb-1.5 inline-flex items-center gap-1.5 text-[10px] font-extrabold tracking-[0.13em] text-jbj-emerald uppercase">
          <Pin className="h-3 w-3" strokeWidth={2} /> Pinned notice
        </div>
      ) : null}

      <div className="flex items-start gap-3">
        <Avatar
          initials={post.author.initials}
          src={post.author.avatarUrl}
          tone={authorTone(post.author.role)}
          size="md"
          className="mt-0.5"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[14.5px] leading-tight font-bold tracking-[-0.005em] text-jbj-charcoal">
              {post.author.fullName}
            </span>
            {post.mine ? (
              <span className="text-[10.5px] font-extrabold tracking-[0.08em] text-jbj-bronze uppercase">You</span>
            ) : null}
            {post.author.role !== 'MEMBER' ? (
              <span className="text-[10.5px] font-extrabold tracking-[0.08em] text-jbj-bronze uppercase">
                {ROLE_LABELS[post.author.role]}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] leading-snug text-jbj-muted">
            <span title={formatDateTime(post.createdAt)}>{pending ? 'Sending…' : timeAgo(post.createdAt)}</span>
            {word ? (
              <>
                <span aria-hidden className="inline-block h-[3px] w-[3px] rounded-full bg-[#b7b0a0]" />
                <span>{word}</span>
              </>
            ) : null}
          </div>
        </div>

        {!pending ? (
          <div ref={menuRef} className="relative -mt-1.5 -mr-1.5">
            <button
              type="button"
              onClick={() => setMenuOpen((value) => !value)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Post options"
              className="grid h-9 w-9 cursor-pointer place-items-center rounded-full text-jbj-muted transition hover:bg-jbj-soft hover:text-jbj-charcoal"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.8} />
            </button>
            {menuOpen ? (
              <div
                role="menu"
                aria-label="Post options"
                className="community-pop absolute top-10 right-0 z-30 w-56 rounded-2xl border border-jbj-charcoal/10 bg-jbj-surface p-1.5 shadow-pop"
              >
                <MenuItem
                  icon={Copy}
                  onClick={() => {
                    setMenuOpen(false);
                    void copyPostLink(post.id, notify);
                  }}
                >
                  Copy link
                </MenuItem>
                {post.canPin ? (
                  <MenuItem
                    icon={Pin}
                    disabled={setPinned.isPending}
                    onClick={() => {
                      setMenuOpen(false);
                      setPinned.mutate(!post.pinned);
                    }}
                  >
                    {post.pinned ? 'Unpin notice' : 'Pin to top'}
                  </MenuItem>
                ) : null}
                {poll && poll.canClose ? (
                  <MenuItem
                    icon={Lock}
                    disabled={closePoll.isPending}
                    onClick={() => {
                      setMenuOpen(false);
                      closePoll.mutate();
                    }}
                  >
                    Close poll early
                  </MenuItem>
                ) : null}
                {poll && poll.canRemind ? (
                  <MenuItem
                    icon={Send}
                    disabled={remind.isPending}
                    onClick={() => {
                      setMenuOpen(false);
                      remind.mutate();
                    }}
                  >
                    Remind non-voters
                  </MenuItem>
                ) : null}
                {post.canResolve ? (
                  <MenuItem
                    icon={Check}
                    disabled={resolve.isPending}
                    onClick={() => {
                      setMenuOpen(false);
                      resolve.mutate(!post.resolved);
                    }}
                  >
                    {post.resolved ? 'Reopen recommendation' : 'Mark as resolved'}
                  </MenuItem>
                ) : null}
                {!post.mine ? (
                  post.reported ? (
                    <MenuItem icon={Flag} disabled onClick={() => undefined}>
                      Reported
                    </MenuItem>
                  ) : (
                    <MenuItem
                      icon={Flag}
                      onClick={() => {
                        setMenuOpen(false);
                        setReportOpen(true);
                      }}
                    >
                      Report…
                    </MenuItem>
                  )
                ) : null}
                {post.canRemove ? (
                  <MenuItem
                    icon={Trash2}
                    danger
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmingRemove(true);
                    }}
                  >
                    Remove {isNotice ? 'notice' : 'post'}
                  </MenuItem>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {poll ? (
        <>
          <h3
            className="mt-2.5 max-w-[28ch] font-display text-[25px] leading-[1.1] font-semibold tracking-[-0.01em] break-words text-jbj-charcoal sm:text-[27px]"
            dir="auto"
          >
            {post.body}
          </h3>
          <div className="mt-3.5 grid gap-2" role="group" aria-label="Poll options">
            {poll.options.map((option) => {
              const showResult = poll.resultsVisible;
              const disabled = pending || pollClosed || vote.isPending;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => selectPollOption(option.id)}
                  disabled={disabled}
                  aria-pressed={option.selected}
                  className={cn(
                    'relative flex min-h-[46px] w-full cursor-pointer items-center gap-2.5 overflow-hidden rounded-2xl border px-3.5 py-2 text-left text-[13.5px] font-semibold transition-[border-color,background-color] duration-200 disabled:cursor-default',
                    option.selected
                      ? 'border-jbj-emerald/40 bg-jbj-surface'
                      : 'border-jbj-charcoal/10 bg-jbj-soft/50',
                    !pollClosed && !vote.isPending && !pending && 'hover:border-jbj-bronze/40 hover:bg-jbj-surface'
                  )}
                >
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-jbj-emerald/[0.12] to-jbj-emerald/[0.05] transition-[width] duration-[320ms] ease-[cubic-bezier(0.22,0.68,0.24,1)]"
                    style={{ width: showResult ? `${option.percent}%` : '0%' }}
                  />
                  <span
                    aria-hidden
                    className={cn(
                      'relative z-[1] grid h-4 w-4 shrink-0 place-items-center border-[1.5px] bg-jbj-surface',
                      poll.allowMultiple ? 'rounded-[5px]' : 'rounded-full',
                      option.selected ? 'border-jbj-emerald' : 'border-[#b8b2a3]'
                    )}
                  >
                    {option.selected ? (
                      <span className={cn('block h-2 w-2 bg-jbj-emerald', poll.allowMultiple ? 'rounded-[2px]' : 'rounded-full')} />
                    ) : null}
                  </span>
                  <span className="relative z-[1] min-w-0 flex-1 break-words">{option.label}</span>
                  {showResult ? (
                    <span className="relative z-[1] shrink-0 text-[11.5px] font-semibold text-jbj-muted tabular-nums">
                      {option.count} · {option.percent}%
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11.5px] text-jbj-muted">
            <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <Lock className="h-3 w-3 text-jbj-bronze" strokeWidth={1.8} />
              Secret ballot
              <span aria-hidden>·</span>
              {poll.resultsVisible ? (
                <>
                  <span className="tabular-nums">
                    {poll.totalVotes} {poll.totalVotes === 1 ? 'vote' : 'votes'}
                  </span>
                  {poll.closed && poll.closedAt ? (
                    <>
                      <span aria-hidden>·</span>
                      <span>closed early</span>
                    </>
                  ) : null}
                </>
              ) : (
                <span>results appear after you vote</span>
              )}
            </span>
            <span title={formatDateTime(poll.closesAt)}>
              {pollClosed ? 'Closed' : `Closes ${closesIn(poll.closesAt)}`}
              {!pollClosed && poll.voted ? ' · tap another to change' : ''}
            </span>
          </div>
        </>
      ) : (
        <p
          className="mt-2.5 max-w-[66ch] text-[15.5px] leading-[1.62] tracking-[-0.002em] break-words whitespace-pre-wrap text-[#30332c]"
          dir="auto"
        >
          {post.body}
        </p>
      )}

      {post.kind === 'RECOMMENDATION' && post.resolved ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Pill tone="green" className="px-2.5 py-0.5">
            <Check className="h-3 w-3" strokeWidth={2.4} /> Resolved
          </Pill>
          <span className="text-[11.5px] text-jbj-muted">The family has an answer.</span>
        </div>
      ) : null}

      {confirmingRemove ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-jbj-terracotta/25 bg-jbj-terracotta/5 px-3 py-2 text-[12px]">
          <span className="min-w-[150px] flex-1 font-semibold text-jbj-charcoal">
            Remove this {isNotice ? 'notice' : 'post'} for everyone?
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setConfirmingRemove(false)}
            disabled={removePost.isPending}
          >
            Keep
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="bg-jbj-terracotta text-jbj-ivory hover:bg-[#a8432c]"
            onClick={() => removePost.mutate()}
            disabled={removePost.isPending}
          >
            {removePost.isPending ? <Spinner /> : null} Remove
          </Button>
        </div>
      ) : null}

      {isNotice ? (
        <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-jbj-charcoal/8 pt-3">
          {post.canAcknowledge ? (
            <button
              type="button"
              onClick={() => ack.mutate()}
              disabled={pending || ack.isPending}
              aria-pressed={post.acknowledged}
              className={cn(
                'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-bold transition disabled:cursor-not-allowed disabled:opacity-60',
                post.acknowledged
                  ? 'border-jbj-emerald bg-jbj-emerald text-jbj-ivory'
                  : 'border-jbj-emerald/25 bg-jbj-surface text-jbj-emerald hover:bg-jbj-emerald/5'
              )}
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2.1} />
              {post.acknowledged ? 'Read' : 'I’ve read this'}
            </button>
          ) : null}
          <span className="text-[11.5px] text-jbj-muted">
            {post.acknowledgementCount === 0
              ? 'No one has acknowledged yet'
              : `${post.acknowledgementCount} ${post.acknowledgementCount === 1 ? 'member has' : 'members have'} acknowledged`}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-0.5">{actionButtons}</div>
        </div>
      ) : (
        <>
          <ReactionSummary post={post} />
          <div className="mt-3.5 flex flex-wrap items-center gap-0.5 border-t border-jbj-charcoal/8 pt-1.5">
            <ReactionButton post={post} onPick={(type) => react.mutate(type)} disabled={busy} />
            {actionButtons}
            {post.reported ? (
              <span className="ml-auto hidden items-center gap-1.5 px-2 text-[11.5px] font-semibold text-jbj-bronze sm:inline-flex">
                <Flag className="h-3 w-3" strokeWidth={1.8} /> Reported
              </span>
            ) : null}
          </div>
        </>
      )}

      <div className="mt-2 border-t border-jbj-charcoal/8 pt-3">
        {roots.length > 0 ? (
          <ul className="grid gap-0.5">
            {visibleRoots.map((root) => (
              <li key={root.id}>
                <ul className="grid gap-0.5">
                  {renderComment(root, false)}
                  {(repliesByRoot.get(root.id) ?? []).map((reply) => renderComment(reply, true))}
                </ul>
              </li>
            ))}
          </ul>
        ) : null}

        {roots.length > 2 && !commentsExpanded ? (
          <button
            type="button"
            onClick={() => setCommentsExpanded(true)}
            className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full py-1.5 pl-7 text-[12px] font-bold text-jbj-emerald transition hover:text-jbj-deep"
          >
            View all {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
            <ArrowRight className="h-3 w-3" strokeWidth={2} />
          </button>
        ) : null}
        {roots.length > 2 && commentsExpanded ? (
          <button
            type="button"
            onClick={() => setCommentsExpanded(false)}
            className="mt-1 inline-flex cursor-pointer items-center rounded-full px-2 py-1 text-[11.5px] font-semibold text-jbj-muted transition hover:bg-jbj-soft hover:text-jbj-charcoal"
          >
            Show fewer comments
          </button>
        ) : null}

        {replyTarget ? (
          <div className="mt-2 flex items-center justify-between gap-2 pl-9 text-[11.5px] text-jbj-muted">
            <span>
              Replying to <b className="font-semibold text-jbj-charcoal">{replyTarget.authorName}</b>
            </span>
            <button
              type="button"
              onClick={() => setReplyTarget(null)}
              className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-bold text-jbj-emerald transition hover:bg-jbj-emerald/5"
            >
              Cancel
            </button>
          </div>
        ) : null}

        <form
          className="mt-2 flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            submitComment();
          }}
        >
          <Avatar
            initials={user?.initials ?? '?'}
            src={user?.avatarUrl ?? null}
            tone={authorTone(user?.role)}
            size="sm"
          />
          <input
            ref={commentInputRef}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              if (commentProblem) setCommentProblem(null);
            }}
            disabled={pending}
            maxLength={COMMENT_BODY_MAX}
            placeholder={replyTarget ? `Reply to ${firstName(replyTarget.authorName)}…` : 'Add a comment…'}
            aria-label={replyTarget ? `Reply to ${replyTarget.authorName}` : 'Add a comment'}
            className="h-11 min-w-0 flex-1 rounded-full border border-jbj-charcoal/10 bg-jbj-soft px-4 text-[13px] text-jbj-charcoal outline-none transition placeholder:text-jbj-muted focus:bg-jbj-surface focus:ring-2 focus:ring-jbj-gold/50 disabled:opacity-60"
          />
          <button
            type="submit"
            aria-label={replyTarget ? `Send reply to ${replyTarget.authorName}` : 'Post comment'}
            disabled={pending || addComment.isPending || draft.trim().length === 0}
            className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full bg-jbj-emerald text-jbj-ivory transition hover:bg-jbj-deep disabled:cursor-not-allowed disabled:opacity-40"
          >
            {addComment.isPending ? <Spinner /> : <Send className="h-4 w-4" strokeWidth={1.9} />}
          </button>
        </form>
        {commentProblem ? (
          <div className="mt-2">
            <FormAlert>{commentProblem}</FormAlert>
          </div>
        ) : null}
      </div>

      <ReportDialog post={post} open={reportOpen} onOpenChange={setReportOpen} />
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Feed                                                                 */
/* ------------------------------------------------------------------ */

function SearchContext({ search, onClear }: { search: string; onClear?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-jbj-gold/30 bg-jbj-gold/8 px-3.5 py-2.5 text-[12px] text-[#6b5a3f]">
      <span>
        Search results for <b className="font-bold text-jbj-charcoal">“{search}”</b>
      </span>
      {onClear ? (
        <button
          type="button"
          onClick={onClear}
          className="inline-flex h-9 cursor-pointer items-center rounded-full px-3 text-[11.5px] font-bold text-jbj-emerald transition hover:bg-jbj-emerald/5"
        >
          Clear search
        </button>
      ) : null}
    </div>
  );
}

function FeedSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-3" role="status" aria-label="Loading posts">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} aria-hidden className="animate-pulse rounded-[22px] border border-jbj-charcoal/8 bg-jbj-surface p-4 shadow-card sm:p-5">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-jbj-soft" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3 w-1/3 rounded-full bg-jbj-soft" />
              <div className="h-2.5 w-1/5 rounded-full bg-jbj-soft" />
            </div>
          </div>
          <div className="mt-4 space-y-2">
            <div className="h-2.5 w-full rounded-full bg-jbj-soft" />
            <div className="h-2.5 w-4/5 rounded-full bg-jbj-soft" />
          </div>
          <div className="mt-4 h-2.5 w-2/5 rounded-full bg-jbj-soft" />
        </div>
      ))}
    </div>
  );
}

function FeedList({
  filter,
  excludePostId,
  notify,
  search,
  onClearSearch
}: {
  filter: 'all' | 'notices';
  excludePostId?: string;
  notify: Notify;
  search?: string;
  onClearSearch?: () => void;
}) {
  const queryClient = useQueryClient();
  const feed = useInfiniteQuery({
    queryKey: ['community', 'posts', filter, search ?? ''] as const,
    queryFn: async ({ pageParam }): Promise<PostPage> =>
      unwrap(
        await api.GET('/api/community/posts', {
          params: { query: { filter, limit: 10, cursor: pageParam || undefined, ...(search ? { q: search } : {}) } }
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined
  });

  const allPosts = feed.data?.pages.flatMap((page) => page.posts) ?? [];
  const posts = excludePostId ? allPosts.filter((post) => post.id !== excludePostId) : allPosts;

  // A quiet check for new posts while the reader stays put. It never reorders what they are reading.
  const hasOptimistic = allPosts.some((post) => post.id.startsWith('temp-'));
  const latest = useQuery({
    queryKey: ['community', 'latest', filter, search ?? ''] as const,
    queryFn: async (): Promise<PostPage> =>
      unwrap(
        await api.GET('/api/community/posts', {
          params: { query: { filter, limit: 1, ...(search ? { q: search } : {}) } }
        })
      ),
    enabled: allPosts.length > 0 && !hasOptimistic && !search,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    staleTime: 30_000,
    retry: false
  });
  const newest = latest.data?.posts[0];
  const newestAt = newest ? new Date(newest.createdAt).getTime() : 0;
  const newestLoadedAt = allPosts.reduce((max, post) => Math.max(max, new Date(post.createdAt).getTime()), 0);
  const hasNew = Boolean(
    newest &&
      newestAt > newestLoadedAt &&
      !hasOptimistic &&
      !allPosts.some((post) => post.id === newest.id)
  );

  const sentinelRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = feed;

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasNextPage || isFetchNextPageError) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && hasNextPage && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: '320px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  if (feed.isPending) {
    return (
      <div className="grid gap-3">
        {search ? <SearchContext search={search} onClear={onClearSearch} /> : null}
        <FeedSkeleton />
      </div>
    );
  }

  if (feed.isError && allPosts.length === 0) {
    return (
      <div className="grid gap-3">
        {search ? <SearchContext search={search} onClear={onClearSearch} /> : null}
        <Card className="p-4">
          <FormAlert>{apiErrorMessage(feed.error, 'We could not load the feed. Try again in a moment.')}</FormAlert>
          <div className="mt-2.5">
            <Button variant="secondary" size="sm" onClick={() => void feed.refetch()}>
              Try again
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (posts.length === 0) {
    // Only the shared post exists and it is already shown above the list.
    if (allPosts.length > 0) return null;
    return (
      <div className="grid gap-3">
        {search ? <SearchContext search={search} onClear={onClearSearch} /> : null}
        <div className="rounded-[22px] border border-dashed border-jbj-bronze/40 bg-jbj-surface/60 px-6 py-11 text-center">
          <div className="font-display text-[22px] font-semibold">
            {search ? `No posts match “${search}”` : filter === 'notices' ? 'No notices yet' : 'The room is quiet'}
          </div>
          <p className="mx-auto mt-1 max-w-[340px] text-[12.5px] leading-relaxed text-jbj-muted">
            {search
              ? filter === 'notices'
                ? 'Only committee notices are searched here. Try the Feed tab for every post.'
                : 'Try a shorter word, or clear the search to see the whole room.'
              : filter === 'notices'
                ? 'Committee notices will appear here as soon as they are posted.'
                : 'Nothing has been shared yet. Start the conversation with a note above.'}
          </p>
          {search ? (
            <Button variant="secondary" size="sm" className="mt-3 h-10 px-4" onClick={onClearSearch}>
              Clear search
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  const refreshNew = () => {
    void queryClient.invalidateQueries({ queryKey: ['community', 'posts', filter] });
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  return (
    <div className="grid gap-3">
      {search ? <SearchContext search={search} onClear={onClearSearch} /> : null}
      {hasNew ? (
        <button
          type="button"
          onClick={refreshNew}
          className="community-pop mx-auto inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-jbj-gold/40 bg-jbj-surface px-4 text-[12px] font-bold text-jbj-emerald shadow-card transition hover:bg-jbj-soft"
        >
          <Sparkles className="h-3.5 w-3.5 text-jbj-bronze" strokeWidth={1.8} />
          New posts since you arrived
        </button>
      ) : null}

      {posts.map((post) => (
        <PostCard key={post.id} post={post} notify={notify} />
      ))}

      {isFetchNextPageError ? (
        <div className="grid gap-2">
          <FormAlert>Older posts could not be loaded. Try again.</FormAlert>
          <Button variant="secondary" size="sm" className="mx-auto" onClick={() => void fetchNextPage()}>
            Try again
          </Button>
        </div>
      ) : null}

      {hasNextPage ? (
        <div ref={sentinelRef} className="flex items-center justify-center gap-2 py-2 text-[11.5px] text-jbj-muted" role="status">
          {isFetchingNextPage ? (
            <>
              <Spinner className="text-jbj-emerald" /> Loading older posts…
            </>
          ) : (
            <span className="sr-only">More posts load as you scroll</span>
          )}
        </div>
      ) : (
        <p className="pb-1 text-center text-[11.5px] text-jbj-muted">That’s everything for now.</p>
      )}
    </div>
  );
}

function FocusedPost({
  postId,
  commentId,
  notify,
  onBack
}: {
  postId: string;
  commentId?: string;
  notify: Notify;
  onBack: () => void;
}) {
  const query = useQuery({
    queryKey: postKey(postId),
    queryFn: async (): Promise<Post> =>
      unwrap(await api.GET('/api/community/posts/{id}', { params: { path: { id: postId } } })),
    retry: false
  });

  if (query.isPending) return <FeedSkeleton count={1} />;

  if (query.isError || !query.data) {
    return (
      <Card className="border-jbj-terracotta/25 p-4">
        <FormAlert>{apiErrorMessage(query.error, 'That post is not available. It may have been removed.')}</FormAlert>
        <div className="mt-2.5">
          <Button variant="secondary" size="sm" onClick={onBack}>
            Back to the family room
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <section aria-label="Shared post" className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">
          <Share2 className="h-3 w-3" strokeWidth={2} /> Shared with you
        </span>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[11.5px] font-bold text-jbj-emerald transition hover:bg-jbj-emerald/5"
        >
          Back to the family room <ArrowRight className="h-3 w-3" strokeWidth={2} />
        </button>
      </div>
      <div className="community-ring rounded-[22px]">
        <PostCard post={query.data} highlightCommentId={commentId} notify={notify} />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Right rail                                                           */
/* ------------------------------------------------------------------ */

function NextGatheringCard() {
  const events = useQuery({
    queryKey: ['events', 'rail'] as const,
    queryFn: async () => unwrap(await api.GET('/api/events')),
    staleTime: 60_000,
    retry: false
  });

  if (events.isPending) {
    return (
      <Card className="flex animate-pulse items-center gap-3 p-4" aria-hidden>
        <div className="h-12 w-12 shrink-0 rounded-[13px] bg-jbj-soft" />
        <div className="flex-1 space-y-2">
          <div className="h-3 w-2/3 rounded-full bg-jbj-soft" />
          <div className="h-2.5 w-1/2 rounded-full bg-jbj-soft" />
        </div>
      </Card>
    );
  }

  const nextEvent = events.data?.events.find(
    (event) => event.status === 'PUBLISHED' && new Date(event.startsAt).getTime() >= Date.now()
  );

  if (!nextEvent) {
    return (
      <Card className="p-4">
        <div className="flex items-center gap-2 text-jbj-emerald">
          <Users className="h-4 w-4" strokeWidth={1.7} />
          <b className="text-[12.5px]">The calendar is quiet</b>
        </div>
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-jbj-muted">
          No gathering is scheduled yet. Suggest one for the family, insha’Allah.
        </p>
        <Link
          to="/events"
          className="mt-2.5 inline-flex items-center gap-1.5 text-[12.5px] font-bold text-jbj-emerald transition hover:text-jbj-deep"
        >
          Open events <ArrowRight className="h-3 w-3" strokeWidth={2} />
        </Link>
      </Card>
    );
  }

  const tile = eventTile(nextEvent.startsAt);
  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <div className="w-12 shrink-0 rounded-[13px] bg-jbj-emerald px-0 py-1.5 text-center text-jbj-ivory">
          <span className="block text-[9px] font-extrabold tracking-[0.12em] text-jbj-sand uppercase">{tile.weekday}</span>
          <b className="mt-0.5 block font-display text-[24px] leading-none font-semibold">{tile.day}</b>
          <span className="mt-1 block text-[9px] font-extrabold tracking-[0.12em] text-jbj-sand uppercase">{tile.month}</span>
        </div>
        <div className="min-w-0">
          <div className="text-[15px] leading-tight font-bold tracking-[-0.005em] break-words text-jbj-charcoal">{nextEvent.title}</div>
          <div className="mt-1 text-[11.5px] leading-relaxed text-jbj-muted">
            {nextEvent.venue}
            <br />
            {nextEvent.allDay ? 'All day' : formatEventTime(nextEvent.startsAt)}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-jbj-charcoal/8 pt-2.5">
        <span className="text-[11.5px] text-jbj-muted">
          {nextEvent.attending} going{nextEvent.capacity ? ` · ${nextEvent.capacity} places` : ''}
        </span>
        <Link
          to="/events"
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-jbj-charcoal/10 bg-jbj-surface px-3.5 text-[12px] font-bold text-jbj-charcoal transition hover:border-jbj-emerald/35 hover:text-jbj-emerald"
        >
          RSVP <ArrowRight className="h-3 w-3" strokeWidth={2} />
        </Link>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Reports (committee and super admins)                                 */
/* ------------------------------------------------------------------ */

function ReportsPanel() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const reports = useQuery(reportsQuery);

  const resolve = useMutation({
    mutationFn: async (input: { id: string; status: 'RESOLVED' | 'DISMISSED' }) =>
      unwrap(
        await api.POST('/api/community/reports/{id}/resolve', {
          params: { path: { id: input.id } },
          body: { status: input.status }
        })
      ),
    onSuccess: (result) => {
      setNotice({ tone: 'success', text: result.status === 'DISMISSED' ? 'Report dismissed. The post stays up.' : 'Report resolved.' });
      void queryClient.invalidateQueries({ queryKey: ['community'] });
    },
    onError: (error) => setNotice({ tone: 'error', text: apiErrorMessage(error, 'That report could not be settled.') })
  });

  const removePost = useMutation({
    mutationFn: async (postId: string) =>
      unwrap(await api.DELETE('/api/community/posts/{id}', { params: { path: { id: postId } } })),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'The post was removed and its open reports are settled.' });
      void queryClient.invalidateQueries({ queryKey: ['community'] });
    },
    onError: (error) => setNotice({ tone: 'error', text: apiErrorMessage(error, 'That post could not be removed.') })
  });

  const busy = resolve.isPending || removePost.isPending;

  if (reports.isPending) {
    return (
      <div className="flex items-center gap-2 py-6 text-[13px] text-jbj-muted" role="status">
        <Spinner className="text-jbj-emerald" /> Loading reports…
      </div>
    );
  }

  if (reports.isError) {
    return (
      <Card className="p-4">
        <FormAlert>{apiErrorMessage(reports.error, 'We could not load the reports. Try again in a moment.')}</FormAlert>
        <div className="mt-2.5">
          <Button variant="secondary" size="sm" onClick={() => void reports.refetch()}>
            Try again
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="grid gap-3">
      {notice ? <FormAlert tone={notice.tone}>{notice.text}</FormAlert> : null}

      {reports.data.length === 0 ? (
        <div className="rounded-[22px] border border-dashed border-jbj-bronze/40 bg-jbj-surface/60 px-6 py-11 text-center">
          <ShieldCheck className="mx-auto h-6 w-6 text-jbj-bronze" strokeWidth={1.5} />
          <div className="mt-2 font-display text-[22px] font-semibold">Nothing to review</div>
          <p className="mx-auto mt-1 max-w-[340px] text-[12.5px] leading-relaxed text-jbj-muted">
            When a member reports a post it appears here, with only the committee able to see who reported it.
          </p>
        </div>
      ) : (
        reports.data.map((report) => (
          <Card key={report.id} className="p-4">
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-jbj-muted">
              <Pill tone="terracotta">{REPORT_REASON_LABELS[report.reason]}</Pill>
              <span>
                Reported by <b className="text-jbj-charcoal">{report.reporter.fullName}</b>
              </span>
              <span aria-hidden>·</span>
              <span title={formatDateTime(report.createdAt)}>{timeAgo(report.createdAt)}</span>
            </div>
            <div className="mt-2.5 rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Avatar
                  initials={report.postAuthor.initials}
                  src={report.postAuthor.avatarUrl}
                  tone={authorTone(report.postAuthor.role)}
                  size="xs"
                />
                <b className="text-[12px]">{report.postAuthor.fullName}</b>
                {report.postAuthor.role !== 'MEMBER' ? (
                  <span className="text-[10px] font-extrabold tracking-[0.08em] text-jbj-bronze uppercase">
                    {ROLE_LABELS[report.postAuthor.role]}
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-[#3d3f37]">{report.postBody}</p>
            </div>
            {report.note ? (
              <p className="mt-2 text-[12px] leading-relaxed text-jbj-muted">
                <b className="text-jbj-charcoal">Note from the reporter:</b> {report.note}
              </p>
            ) : null}
            <div className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => resolve.mutate({ id: report.id, status: 'DISMISSED' })}
              >
                {resolve.isPending && resolve.variables?.id === report.id ? <Spinner /> : null} Dismiss
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="bg-jbj-terracotta text-jbj-ivory hover:bg-[#a8432c]"
                disabled={busy}
                onClick={() => removePost.mutate(report.postId)}
              >
                {removePost.isPending && removePost.variables === report.postId ? <Spinner /> : <Trash2 className="h-3 w-3" strokeWidth={1.8} />}
                Remove post
              </Button>
            </div>
          </Card>
        ))
      )}

      <p className="text-[11.5px] leading-relaxed text-jbj-muted">
        Reports are visible only to the committee and super admins. Removing a post settles its open reports; every decision is
        written to the audit trail.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* About this room                                                      */
/* ------------------------------------------------------------------ */

function AboutRoomDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="About this room"
        description="The family room is private to approved Jammat members. A few simple promises keep it calm and useful."
      >
        <ul className="grid gap-3 text-[13px] leading-relaxed text-[#393c34]">
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.8} />
            </span>
            <span>
              <b className="font-bold text-jbj-charcoal">Anyone approved can share.</b> Post a note, ask the family for a
              recommendation, start a poll or reply in the comments. A kind word goes a long way — du‘a, Mashallah,
              JazakAllah khair and congratulations are one tap away.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
              <Megaphone className="h-3.5 w-3.5" strokeWidth={1.8} />
            </span>
            <span>
              <b className="font-bold text-jbj-charcoal">Only the committee and super admins post notices.</b> Up to three
              notices can be pinned at the top of the feed. Tap “I’ve read this” so the committee knows it reached you.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
              <Lock className="h-3.5 w-3.5" strokeWidth={1.8} />
            </span>
            <span>
              <b className="font-bold text-jbj-charcoal">Polls are a secret ballot.</b> Nobody can see who voted for what.
              Results appear after you vote, or to everyone when the poll closes. You can change your answer until it closes.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
            </span>
            <span>
              <b className="font-bold text-jbj-charcoal">Reports go privately to the committee.</b> Only the committee sees who
              reported a post. A moderator can remove any post or comment, and every decision is written to the audit trail.
            </span>
          </li>
        </ul>
        <p className="mt-4 text-[11.5px] leading-relaxed text-jbj-muted">
          Photo sharing arrives with the media pipeline. Nothing here is ranked or boosted — the feed is simply newest first,
          with pinned notices on top.
        </p>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

type ToastState = { id: number; message: string; action?: { label: string; run: () => void } };

export default function Community() {
  const { user } = useAuth();
  const moderator = canManageMembers(user?.role);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const focusedPostId = searchParams.get('post');
  const focusedCommentId = searchParams.get('comment') ?? undefined;
  const feedSearch = (searchParams.get('q') ?? '').trim().slice(0, 80);
  const [tab, setTab] = useState<Tab>(() => {
    if (focusedPostId) return 'feed';
    if (tabParam === 'notices') return 'notices';
    if (tabParam === 'reports' && moderator) return 'reports';
    return 'feed';
  });
  const [aboutOpen, setAboutOpen] = useState(false);
  const reports = useQuery({ ...reportsQuery, enabled: moderator });
  const openReports = reports.data?.length ?? 0;

  // Global search links here with ?tab=notices; notifications link with ?post=…&comment=….
  useEffect(() => {
    if (focusedPostId) {
      setTab('feed');
      return;
    }
    if (tabParam === 'notices') setTab('notices');
    else if (tabParam === 'reports' && moderator) setTab('reports');
    else if (tabParam === 'feed' || tabParam === null) setTab('feed');
  }, [tabParam, focusedPostId, moderator]);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);
  const notify = useCallback<Notify>((message, action) => {
    setToast({ id: Date.now(), message, action });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), action ? 6500 : 3200);
  }, []);
  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    []
  );

  const changeTab = (next: Tab) => {
    setTab(next);
    const params = new URLSearchParams(searchParams);
    params.delete('post');
    params.delete('comment');
    if (next === 'feed') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  const clearFocus = () => {
    const params = new URLSearchParams(searchParams);
    params.delete('post');
    params.delete('comment');
    setSearchParams(params, { replace: true });
  };

  const clearFeedSearch = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('q');
        return next;
      },
      { replace: true }
    );
  };

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'feed', label: 'Feed' },
    { id: 'notices', label: 'Notices' },
    ...(moderator ? [{ id: 'reports' as const, label: openReports > 0 ? `Reports · ${openReports}` : 'Reports' }] : [])
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold tracking-[0.16em] text-jbj-bronze uppercase">The family room</div>
          <h1 className="mt-1 font-display text-[36px] leading-[0.95] font-semibold tracking-[-0.015em] text-jbj-charcoal sm:text-[40px]">
            Community <em className="text-jbj-emerald italic">feed</em>
          </h1>
          <p className="mt-1.5 max-w-[520px] text-[14px] leading-relaxed text-jbj-muted">
            What the Jammat is sharing, building and celebrating — together.
          </p>
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-full py-0.5 text-[11.5px] font-semibold text-jbj-bronze transition hover:text-jbj-emerald"
          >
            <Info className="h-3 w-3" strokeWidth={2} /> About this room
          </button>
        </div>
        <div
          role="group"
          aria-label="Community views"
          className="inline-flex items-center gap-0.5 rounded-full border border-jbj-charcoal/10 bg-jbj-surface/70 p-[3px]"
        >
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => changeTab(item.id)}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-bold whitespace-nowrap transition',
                tab === item.id
                  ? 'bg-jbj-surface text-jbj-deep shadow-[0_1px_4px_rgba(37,40,32,0.1)]'
                  : 'text-jbj-muted hover:text-jbj-charcoal'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid items-start gap-3.5 min-[900px]:grid-cols-[1.72fr_0.78fr]">
        <div className="grid min-w-0 gap-3">
          {tab === 'feed' ? (
            <>
              <Composer key="composer-feed" fixedNotice={false} notify={notify} />
              {focusedPostId ? (
                <FocusedPost postId={focusedPostId} commentId={focusedCommentId} notify={notify} onBack={clearFocus} />
              ) : null}
              <FeedList
                filter="all"
                excludePostId={focusedPostId ?? undefined}
                notify={notify}
                search={feedSearch || undefined}
                onClearSearch={clearFeedSearch}
              />
            </>
          ) : null}

          {tab === 'notices' ? (
            <>
              {moderator ? <Composer key="composer-notices" fixedNotice notify={notify} /> : null}
              <FeedList filter="notices" notify={notify} search={feedSearch || undefined} onClearSearch={clearFeedSearch} />
            </>
          ) : null}

          {tab === 'reports' && moderator ? <ReportsPanel /> : null}
        </div>

        <aside className="grid min-w-0 content-start gap-3" aria-label="Community sidebar">
          <NextGatheringCard />

          <Card className="border-jbj-gold/25 bg-jbj-soft p-4">
            <div className="text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">From the Sunnah</div>
            <p className="mt-1.5 font-display text-[20px] leading-[1.1] font-medium">
              “The best of you is the best to his family, and I am the best of you to my family.”
            </p>
            <div className="mt-1.5 text-[11.5px] text-jbj-muted">Jami‘ at-Tirmidhi 3895 · hasan gharib sahih (at-Tirmidhi)</div>
          </Card>

          <Card className="p-0">
            <Link to="/directory" className="flex items-center gap-2.5 rounded-[20px] p-4">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
                <Users className="h-4 w-4" strokeWidth={1.7} />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block text-[12.5px]">The family directory</b>
                <span className="mt-0.5 block text-[11px] text-jbj-muted">Find a cousin, household or branch</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-jbj-bronze" strokeWidth={2} />
            </Link>
          </Card>

          <p className="px-1.5 text-[11px] leading-relaxed text-jbj-muted">
            Only approved Jammat members see this room. Reports go privately to the committee.
          </p>
        </aside>
      </div>

      <AboutRoomDialog open={aboutOpen} onOpenChange={setAboutOpen} />

      {toast ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[70] flex justify-center px-4 sm:bottom-6">
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className="community-pop pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-full border border-jbj-gold/30 bg-jbj-deep px-4 py-2.5 text-center text-[12.5px] font-semibold text-jbj-ivory shadow-pop"
          >
            <span>{toast.message}</span>
            {toast.action ? (
              <button
                type="button"
                onClick={() => {
                  const action = toast.action;
                  setToast(null);
                  action?.run();
                }}
                className="cursor-pointer rounded-full px-2 py-0.5 text-[12px] font-extrabold text-jbj-sand underline underline-offset-2"
              >
                {toast.action.label}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
