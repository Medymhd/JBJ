import { useRef, useState } from 'react';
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
  Flag,
  Heart,
  Lock,
  MessageCircle,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  X
} from 'lucide-react';
import {
  COMMENT_BODY_MAX,
  POST_BODY_MAX,
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  ROLE_LABELS,
  apiErrorMessage,
  canManageMembers,
  commentBodySchema,
  postBodySchema,
  reportSchema,
  type ReportReason
} from '@jbj/shared';
import { Button, Dialog, DialogClose, DialogContent, Field, FormAlert, Spinner, Textarea } from '@jbj/ui';
import { Avatar, Card, Chip, IconButton, PageHead, Pill, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime, timeAgo } from '../lib/format';
import type { CommunityReport, Post, PostPage, Role } from '../lib/types';

const FEED_KEY = ['community', 'posts'] as const;
const REPORTS_KEY = ['community', 'reports'] as const;

const reportsQuery = {
  queryKey: REPORTS_KEY,
  queryFn: async (): Promise<CommunityReport[]> => unwrap(await api.GET('/api/community/reports'))
};

/** Committee roles wear deep emerald; members wear warm gold, matching the emblem. */
function authorTone(role: Role | undefined) {
  return role === undefined || role === 'MEMBER' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-emerald text-jbj-ivory';
}

/** Rewrites one post inside every cached feed page, so optimistic taps stay in sync everywhere. */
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
}

/* ------------------------------------------------------------------ */
/* Composer                                                             */
/* ------------------------------------------------------------------ */

function Composer({ fixedNotice }: { fixedNotice: boolean }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const moderator = canManageMembers(user?.role);
  const [mode, setMode] = useState<'NOTE' | 'ANNOUNCEMENT'>('NOTE');
  const [body, setBody] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const kind = fixedNotice ? 'ANNOUNCEMENT' : moderator ? mode : 'NOTE';
  const length = body.trim().length;
  const over = length > POST_BODY_MAX;

  const create = useMutation({
    mutationFn: async (input: { body: string; kind: 'NOTE' | 'ANNOUNCEMENT' }) =>
      unwrap(await api.POST('/api/community/posts', { body: input })),
    onSuccess: () => {
      setBody('');
      setProblem(null);
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
    },
    onError: (error) => setProblem(apiErrorMessage(error, 'Your post was not shared. Try again in a moment.'))
  });

  const submit = () => {
    const parsed = postBodySchema.safeParse(body);
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Write something first.');
      return;
    }
    setProblem(null);
    create.mutate({ body: parsed.data, kind });
  };

  if (!user) return null;

  return (
    <Card className="p-3.5">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="flex items-start gap-2.5">
          <Avatar initials={user.initials} src={user.avatarUrl} tone={authorTone(user.role)} size="sm" className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <textarea
              value={body}
              onChange={(event) => {
                setBody(event.target.value);
                if (problem) setProblem(null);
              }}
              rows={2}
              aria-label={kind === 'ANNOUNCEMENT' ? 'Write a committee notice' : 'Share something with the family'}
              placeholder={kind === 'ANNOUNCEMENT' ? 'Write a notice for the whole family…' : 'Share something with the family…'}
              className="min-h-[64px] w-full resize-y rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2.5 text-[14px] leading-relaxed outline-none placeholder:text-jbj-muted focus:bg-jbj-surface focus:ring-2 focus:ring-jbj-gold/50"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {moderator && !fixedNotice ? (
                  <div
                    role="group"
                    aria-label="Post type"
                    className="flex rounded-full border border-jbj-charcoal/12 bg-jbj-soft p-0.5 text-[11.5px] font-bold"
                  >
                    {(['NOTE', 'ANNOUNCEMENT'] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setMode(option)}
                        aria-pressed={kind === option}
                        className={cn(
                          'cursor-pointer rounded-full px-2.5 py-1 transition',
                          kind === option
                            ? option === 'ANNOUNCEMENT'
                              ? 'bg-jbj-emerald text-jbj-ivory shadow-sm'
                              : 'bg-jbj-surface text-jbj-emerald shadow-sm'
                            : 'text-jbj-muted hover:text-jbj-charcoal'
                        )}
                      >
                        {option === 'NOTE' ? 'Note' : 'Notice'}
                      </button>
                    ))}
                  </div>
                ) : null}
                {kind === 'ANNOUNCEMENT' ? <Pill tone="green">Committee notice</Pill> : null}
                <span className={cn('text-[11px] tabular-nums', over ? 'font-bold text-jbj-terracotta' : 'text-jbj-muted')}>
                  {length}/{POST_BODY_MAX}
                </span>
              </div>
              <Button type="submit" variant="primary" size="sm" disabled={create.isPending || length === 0}>
                {create.isPending ? (
                  <>
                    <Spinner /> Posting…
                  </>
                ) : kind === 'ANNOUNCEMENT' ? (
                  'Post notice'
                ) : (
                  'Post'
                )}
              </Button>
            </div>
            {problem ? <FormAlert className="mt-2">{problem}</FormAlert> : null}
          </div>
        </div>
      </form>
    </Card>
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

          <Field
            label="Anything to add?"
            optional
            htmlFor={`report-note-${post.id}`}
            hint={`Up to ${REPORT_NOTE_MAX} characters. Keep it factual and brief.`}
            error={problem ?? undefined}
          >
            <Textarea
              id={`report-note-${post.id}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={REPORT_NOTE_MAX}
              placeholder="Optional"
              className="min-h-[72px] text-[13px]"
            />
          </Field>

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
/* Post card                                                            */
/* ------------------------------------------------------------------ */

function PostCard({ post }: { post: Post }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const commentRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [commentProblem, setCommentProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const react = useMutation({
    mutationFn: async (postId: string) =>
      unwrap(await api.POST('/api/community/posts/{id}/reaction', { params: { path: { id: postId } } })),
    onMutate: async (postId) => {
      await queryClient.cancelQueries({ queryKey: FEED_KEY });
      updateCachedPost(queryClient, postId, (current) => ({
        ...current,
        reacted: !current.reacted,
        reactionCount: Math.max(0, current.reactionCount + (current.reacted ? -1 : 1))
      }));
    },
    onSuccess: (result, postId) => {
      const cached = queryClient
        .getQueriesData<InfiniteData<PostPage>>({ queryKey: FEED_KEY })
        .flatMap(([, data]) => data?.pages.flatMap((page) => page.posts) ?? [])
        .find((item) => item.id === postId);
      // If another tap raced this one, let the server's answer win only for the latest request.
      if (cached && cached.reacted === result.reacted) {
        updateCachedPost(queryClient, postId, (current) => ({ ...current, reactionCount: result.count }));
      } else {
        void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      }
    },
    onError: (error) => {
      setNotice(apiErrorMessage(error, 'Could not save that reaction.'));
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
    }
  });

  const addComment = useMutation({
    mutationFn: async (input: { postId: string; body: string }) =>
      unwrap(
        await api.POST('/api/community/posts/{id}/comments', {
          params: { path: { id: input.postId } },
          body: { body: input.body }
        })
      ),
    onSuccess: () => {
      setDraft('');
      setCommentProblem(null);
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
    },
    onError: (error) => setCommentProblem(apiErrorMessage(error, 'Your comment was not posted. Try again.'))
  });

  const removeComment = useMutation({
    mutationFn: async (commentId: string) =>
      unwrap(await api.DELETE('/api/community/comments/{id}', { params: { path: { id: commentId } } })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: FEED_KEY }),
    onError: (error) => setNotice(apiErrorMessage(error, 'That comment could not be removed.'))
  });

  const removePost = useMutation({
    mutationFn: async (postId: string) =>
      unwrap(await api.DELETE('/api/community/posts/{id}', { params: { path: { id: postId } } })),
    onSuccess: () => {
      setConfirmingRemove(false);
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
      void queryClient.invalidateQueries({ queryKey: REPORTS_KEY });
    },
    onError: (error) => {
      setConfirmingRemove(false);
      setNotice(apiErrorMessage(error, 'That post could not be removed.'));
    }
  });

  const submitComment = () => {
    const parsed = commentBodySchema.safeParse(draft);
    if (!parsed.success) {
      setCommentProblem(parsed.error.issues[0]?.message ?? 'Write a comment first.');
      return;
    }
    addComment.mutate({ postId: post.id, body: parsed.data });
  };

  return (
    <article className="overflow-hidden rounded-[18px] border border-jbj-charcoal/12 bg-jbj-surface shadow-card">
      <div className="flex items-start gap-2.5 px-3.5 pt-3.5">
        <Avatar initials={post.author.initials} src={post.author.avatarUrl} tone={authorTone(post.author.role)} size="sm" className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <b className="text-[13.5px] leading-tight">{post.author.fullName}</b>
            {post.mine ? (
              <span className="text-[10px] font-extrabold tracking-[0.1em] text-jbj-bronze uppercase">You</span>
            ) : null}
            {post.author.role !== 'MEMBER' ? <Pill tone="gold">{ROLE_LABELS[post.author.role]}</Pill> : null}
            {post.kind === 'ANNOUNCEMENT' ? <Pill tone="green">Notice</Pill> : null}
          </div>
          <span className="mt-0.5 block text-[11px] text-jbj-muted" title={formatDateTime(post.createdAt)}>
            {timeAgo(post.createdAt)}
          </span>
        </div>
        {post.canRemove && !confirmingRemove ? (
          <button
            type="button"
            onClick={() => setConfirmingRemove(true)}
            aria-label={post.kind === 'ANNOUNCEMENT' ? 'Remove notice' : 'Remove post'}
            className="-mt-1 -mr-1 grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-jbj-muted transition hover:bg-jbj-terracotta/10 hover:text-jbj-terracotta focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
          >
            <Trash2 className="h-[15px] w-[15px]" strokeWidth={1.7} />
          </button>
        ) : null}
      </div>

      <p className="px-3.5 pt-2 pb-3 text-[14px] leading-relaxed break-words whitespace-pre-wrap text-[#3d3f37]">{post.body}</p>

      {confirmingRemove ? (
        <div className="mx-3.5 mb-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-jbj-terracotta/25 bg-jbj-terracotta/5 px-3 py-2 text-[12px]">
          <span className="min-w-[160px] flex-1 font-semibold text-jbj-charcoal">
            Remove this {post.kind === 'ANNOUNCEMENT' ? 'notice' : 'post'} for everyone?
          </span>
          <Button variant="ghost" size="sm" onClick={() => setConfirmingRemove(false)} disabled={removePost.isPending}>
            Keep
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="bg-jbj-terracotta text-jbj-ivory hover:bg-[#a8432c]"
            onClick={() => removePost.mutate(post.id)}
            disabled={removePost.isPending}
          >
            {removePost.isPending ? <Spinner /> : null} Remove
          </Button>
        </div>
      ) : null}

      <div className="flex items-center gap-1 border-t border-jbj-charcoal/10 px-2.5 py-1.5 text-[12px] text-jbj-muted">
        <button
          type="button"
          onClick={() => react.mutate(post.id)}
          aria-pressed={post.reacted}
          aria-label={post.reacted ? 'Remove your reaction' : 'React to this post'}
          className={cn(
            'flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1.5 transition hover:bg-jbj-soft hover:text-jbj-emerald',
            post.reacted && 'font-bold text-jbj-terracotta'
          )}
        >
          <Heart
            className={cn('h-[15px] w-[15px]', post.reacted ? 'fill-jbj-terracotta text-jbj-terracotta' : 'text-jbj-bronze')}
            strokeWidth={1.7}
          />
          <span className="tabular-nums">{post.reactionCount}</span>
        </button>
        <button
          type="button"
          onClick={() => commentRef.current?.focus()}
          className="flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1.5 transition hover:bg-jbj-soft hover:text-jbj-emerald"
        >
          <MessageCircle className="h-[15px] w-[15px] text-jbj-bronze" strokeWidth={1.7} />
          <span className="tabular-nums">{post.commentCount}</span>
        </button>
        <div className="ml-auto">
          {post.reported ? (
            <span className="flex items-center gap-1.5 px-2 py-1.5 text-[11.5px] font-semibold text-jbj-bronze">
              <Flag className="h-[13px] w-[13px]" strokeWidth={1.8} /> Reported
            </span>
          ) : !post.mine ? (
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1.5 text-[11.5px] transition hover:bg-jbj-soft hover:text-jbj-terracotta"
            >
              <Flag className="h-[13px] w-[13px] text-jbj-bronze" strokeWidth={1.7} /> Report
            </button>
          ) : null}
        </div>
      </div>

      {notice ? (
        <div className="px-3.5 pb-2.5">
          <FormAlert>{notice}</FormAlert>
        </div>
      ) : null}

      <div className="border-t border-jbj-charcoal/8 px-3.5 pt-2.5 pb-3">
        {post.comments.length > 0 ? (
          <ul className="mb-2.5 grid gap-2">
            {post.comments.map((comment) => (
              <li key={comment.id} className="flex items-start gap-2">
                <Avatar
                  initials={comment.author.initials}
                  src={comment.author.avatarUrl}
                  tone={authorTone(comment.author.role)}
                  size="xs"
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-jbj-soft px-2.5 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <b className="truncate text-[11.5px] leading-tight">{comment.author.fullName}</b>
                    {comment.author.role !== 'MEMBER' ? (
                      <span className="shrink-0 text-[9.5px] font-extrabold tracking-[0.08em] text-jbj-bronze uppercase">
                        {ROLE_LABELS[comment.author.role]}
                      </span>
                    ) : null}
                    <span className="shrink-0 text-[10px] text-jbj-muted" title={formatDateTime(comment.createdAt)}>
                      {timeAgo(comment.createdAt)}
                    </span>
                    {comment.canRemove ? (
                      <button
                        type="button"
                        onClick={() => removeComment.mutate(comment.id)}
                        disabled={removeComment.isPending}
                        aria-label={`Remove comment by ${comment.author.fullName}`}
                        className="ml-auto grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded-full text-jbj-muted transition hover:bg-jbj-terracotta/10 hover:text-jbj-terracotta disabled:opacity-40"
                      >
                        <X className="h-3 w-3" strokeWidth={2} />
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed break-words whitespace-pre-wrap text-[#3d3f37]">{comment.body}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            submitComment();
          }}
        >
          <Avatar initials={user?.initials ?? '?'} src={user?.avatarUrl ?? null} tone={authorTone(user?.role)} size="xs" />
          <input
            ref={commentRef}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              if (commentProblem) setCommentProblem(null);
            }}
            placeholder="Add a comment…"
            aria-label="Add a comment"
            className="h-[34px] min-w-0 flex-1 rounded-full border border-jbj-charcoal/10 bg-jbj-soft px-3.5 text-[12.5px] outline-none placeholder:text-jbj-muted focus:ring-2 focus:ring-jbj-gold/50"
          />
          <IconButton
            type="submit"
            label="Post comment"
            disabled={addComment.isPending || draft.trim().length === 0}
            className="h-[34px] w-[34px] border-jbj-emerald bg-jbj-emerald text-jbj-ivory hover:bg-jbj-deep disabled:opacity-40"
          >
            {addComment.isPending ? <Spinner /> : <Send className="h-[14px] w-[14px]" strokeWidth={1.9} />}
          </IconButton>
        </form>
        {commentProblem ? <FormAlert className="mt-2">{commentProblem}</FormAlert> : null}
      </div>

      <ReportDialog post={post} open={reportOpen} onOpenChange={setReportOpen} />
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Feed                                                                 */
/* ------------------------------------------------------------------ */

function FeedSkeleton() {
  return (
    <div className="grid gap-3" role="status" aria-label="Loading posts">
      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          aria-hidden
          className="animate-pulse rounded-[18px] border border-jbj-charcoal/10 bg-jbj-surface p-3.5 shadow-card"
        >
          <div className="flex items-center gap-2.5">
            <div className="h-[26px] w-[26px] rounded-full bg-jbj-soft" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3 w-1/3 rounded-full bg-jbj-soft" />
              <div className="h-2.5 w-1/5 rounded-full bg-jbj-soft" />
            </div>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="h-2.5 w-full rounded-full bg-jbj-soft" />
            <div className="h-2.5 w-4/5 rounded-full bg-jbj-soft" />
          </div>
        </div>
      ))}
    </div>
  );
}

function FeedList({ filter }: { filter: 'all' | 'notices' }) {
  const feed = useInfiniteQuery({
    queryKey: ['community', 'posts', filter] as const,
    queryFn: async ({ pageParam }): Promise<PostPage> =>
      unwrap(
        await api.GET('/api/community/posts', {
          params: { query: { filter, limit: 10, cursor: pageParam || undefined } }
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined
  });

  const posts = feed.data?.pages.flatMap((page) => page.posts) ?? [];

  if (feed.isPending) return <FeedSkeleton />;

  if (feed.isError && posts.length === 0) {
    return (
      <Card className="p-4">
        <FormAlert>{apiErrorMessage(feed.error, 'We could not load the feed. Try again in a moment.')}</FormAlert>
        <div className="mt-2.5">
          <Button variant="secondary" size="sm" onClick={() => void feed.refetch()}>
            Try again
          </Button>
        </div>
      </Card>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="rounded-[18px] border border-dashed border-jbj-bronze/40 bg-jbj-surface/60 px-6 py-11 text-center">
        <div className="font-display text-[22px] font-semibold">
          {filter === 'notices' ? 'No notices yet' : 'The room is quiet'}
        </div>
        <p className="mx-auto mt-1 max-w-[340px] text-[12.5px] leading-relaxed text-jbj-muted">
          {filter === 'notices'
            ? 'Committee notices will appear here as soon as they are posted.'
            : 'Nothing has been shared yet. Start the conversation with a note above.'}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
      {feed.isFetchNextPageError ? (
        <FormAlert>Older posts could not be loaded. Try again.</FormAlert>
      ) : null}
      {feed.hasNextPage ? (
        <Button
          variant="secondary"
          size="sm"
          className="mx-auto"
          onClick={() => void feed.fetchNextPage()}
          disabled={feed.isFetchingNextPage}
        >
          {feed.isFetchingNextPage ? (
            <>
              <Spinner /> Loading…
            </>
          ) : (
            'Show older posts'
          )}
        </Button>
      ) : (
        <p className="pb-1 text-center text-[11.5px] text-jbj-muted">That’s everything so far.</p>
      )}
    </div>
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
        <div className="rounded-[18px] border border-dashed border-jbj-bronze/40 bg-jbj-surface/60 px-6 py-11 text-center">
          <ShieldCheck className="mx-auto h-6 w-6 text-jbj-bronze" strokeWidth={1.5} />
          <div className="mt-2 font-display text-[22px] font-semibold">Nothing to review</div>
          <p className="mx-auto mt-1 max-w-[340px] text-[12.5px] leading-relaxed text-jbj-muted">
            When a member reports a post it appears here, with only the committee able to see who reported it.
          </p>
        </div>
      ) : (
        reports.data.map((report) => (
          <Card key={report.id} className="p-3.5">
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
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export default function Community() {
  const { user } = useAuth();
  const moderator = canManageMembers(user?.role);
  // Global search links notices here with ?tab=notices.
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<'feed' | 'notices' | 'reports'>(searchParams.get('tab') === 'notices' ? 'notices' : 'feed');
  const reports = useQuery({ ...reportsQuery, enabled: moderator });
  const openReports = reports.data?.length ?? 0;

  return (
    <div>
      <PageHead
        eyebrow="The family room"
        title="Community"
        italic="feed"
        sub="What the Jammat is sharing, building and celebrating — together."
        actions={
          <div className="flex flex-wrap gap-1.5">
            <Chip active={tab === 'feed'} onClick={() => setTab('feed')}>
              Feed
            </Chip>
            <Chip active={tab === 'notices'} onClick={() => setTab('notices')}>
              Notices
            </Chip>
            {moderator ? (
              <Chip active={tab === 'reports'} onClick={() => setTab('reports')}>
                Reports{openReports > 0 ? ` · ${openReports}` : ''}
              </Chip>
            ) : null}
          </div>
        }
      />

      <div className="grid items-start gap-3.5 min-[900px]:grid-cols-[1.72fr_0.78fr]">
        <div className="grid gap-3">
          {tab === 'feed' ? (
            <>
              <Composer key="composer-feed" fixedNotice={false} />
              <FeedList filter="all" />
            </>
          ) : null}

          {tab === 'notices' ? (
            <>
              {moderator ? <Composer key="composer-notices" fixedNotice /> : null}
              <FeedList filter="notices" />
            </>
          ) : null}

          {tab === 'reports' && moderator ? <ReportsPanel /> : null}
        </div>

        <aside className="grid content-start gap-3">
          <Card className="p-4">
            <div className="flex items-center gap-2 text-jbj-emerald">
              <Users className="h-4 w-4" strokeWidth={1.7} />
              <b className="text-[12.5px]">The family directory</b>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-jbj-muted">
              Photos, branches and introductions for every approved member — private to the Jammat.
            </p>
            <Link
              to="/directory"
              className="mt-2.5 inline-flex items-center gap-1.5 text-[12.5px] font-bold text-jbj-emerald transition hover:text-jbj-deep"
            >
              Open the directory <ArrowRight className="h-3 w-3" strokeWidth={2} />
            </Link>
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-2 text-jbj-emerald">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.7} />
              <b className="text-[12.5px]">How this feed works</b>
            </div>
            <ul className="mt-1.5 grid gap-1.5 text-[11.5px] leading-relaxed text-jbj-muted">
              <li>Anyone approved can share a note or comment.</li>
              <li>Only the committee and super admins post notices, marked “Notice”.</li>
              <li>Reports go to the committee only. A moderator can remove any post.</li>
            </ul>
          </Card>

          <Card className="border-jbj-gold/25 bg-jbj-soft p-4">
            <div className="text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">From the Sunnah</div>
            <p className="mt-1.5 font-display text-[20px] leading-[1.1] font-medium">
              “The best of you is the best to his family, and I am the best of you to my family.”
            </p>
            <div className="mt-1.5 text-[11.5px] text-jbj-muted">Jami‘ at-Tirmidhi 3895 · hasan gharib sahih (at-Tirmidhi)</div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-2 text-jbj-emerald">
              <Lock className="h-4 w-4" strokeWidth={1.7} />
              <b className="text-[12.5px]">Community kept private</b>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-jbj-muted">
              Only approved family members see this feed. Report anything that doesn’t belong — a committee member reviews
              every report.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
