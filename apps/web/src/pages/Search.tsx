import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, FolderOpen, Megaphone, MessageCircle, Search as SearchIcon, Users } from 'lucide-react';
import { ROLE_LABELS, apiErrorMessage } from '@jbj/shared';
import { FormAlert } from '@jbj/ui';
import { Avatar, Button, Card, PageHead, Pill, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatEventWhen, nairobiDayKey, timeAgo } from '../lib/format';
import type { DirectoryMember, DirectoryPage, FamilyEvent, PostPage, ProjectSummary } from '../lib/types';

const RECENT_KEY = 'jbj.search.recent.v1';
const SUGGESTIONS = ['Zakat', 'Madrasa', 'Water', 'Ramadan', 'Iftar', 'Wedding'];

function readRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

function useDebouncedValue<T>(value: T, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Committee roles wear deep emerald; members wear warm gold, matching the directory. */
function roleTone(role: DirectoryMember['role']) {
  return role === 'MEMBER' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-emerald text-jbj-ivory';
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Wraps every matched word (case-insensitive) in a warm gold mark. */
function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const valid = terms.filter(Boolean).sort((a, b) => b.length - a.length);
  if (valid.length === 0) return <>{text}</>;
  const pattern = new RegExp(`(${valid.map(escapeRegExp).join('|')})`, 'gi');
  return (
    <>
      {text.split(pattern).map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className="rounded-[3px] bg-jbj-gold/35 px-0.5 text-inherit">
            {part}
          </mark>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        )
      )}
    </>
  );
}

function tokensOf(q: string): string[] {
  return q.toLowerCase().split(/\s+/).filter(Boolean);
}

function matchesTokens(haystack: string, tokens: string[]): boolean {
  const lower = haystack.toLowerCase();
  return tokens.length > 0 && tokens.every((token) => lower.includes(token));
}

function SectionSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex animate-pulse items-center gap-3">
          <div className="h-9 w-9 shrink-0 rounded-full bg-jbj-soft" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3 w-1/3 rounded-full bg-jbj-soft" />
            <div className="h-2.5 w-2/3 rounded-full bg-jbj-soft" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SectionHead({ icon: Icon, label, count, href, hint }: { icon: typeof Users; label: string; count?: number; href?: string; hint?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
          <Icon className="h-3.5 w-3.5" strokeWidth={1.7} />
        </span>
        <b className="text-[13px]">{label}</b>
        {count !== undefined ? <span className="text-[11.5px] text-jbj-muted tabular-nums">{count}</span> : null}
      </div>
      {href ? (
        <Link to={href} className="inline-flex min-h-9 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-bold text-jbj-emerald transition hover:bg-jbj-emerald/5">
          {hint ?? 'See all'} <ArrowRight className="h-3 w-3" strokeWidth={1.9} />
        </Link>
      ) : null}
    </div>
  );
}

export default function Search() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const [term, setTerm] = useState(q);
  const [recent, setRecent] = useState<string[]>(readRecent);
  const [activeIndex, setActiveIndex] = useState(-1);
  const debounced = useDebouncedValue(term, 280);
  const inputRef = useRef<HTMLInputElement>(null);

  // The URL is the query: typing settles into ?q= after a short pause.
  useEffect(() => {
    const next = debounced.trim();
    if (next === q) return;
    setParams(next ? { q: next } : {}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, q]);
  useEffect(() => {
    if (q !== term.trim() && q !== '') setTerm(q);
    // Only follow outside changes (the top bar, a link), not the member's own typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  useEffect(() => {
    setActiveIndex(-1);
  }, [q]);

  useEffect(() => {
    if (activeIndex < 0) return;
    document.getElementById(`search-result-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const remember = (raw: string) => {
    const value = raw.trim();
    if (value.length < 2) return;
    setRecent((current) => {
      const next = [value, ...current.filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(0, 6);
      try {
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* recent searches are a convenience only */
      }
      return next;
    });
  };

  const runSearch = (value: string) => {
    const next = value.trim();
    setTerm(next);
    setParams(next ? { q: next } : {}, { replace: true });
    if (next) remember(next);
  };

  const clearRecent = () => {
    setRecent([]);
    try {
      window.localStorage.removeItem(RECENT_KEY);
    } catch {
      /* ignore */
    }
  };

  const active = q.length >= 2;
  const tokens = useMemo(() => tokensOf(q), [q]);

  const people = useQuery({
    queryKey: ['search', 'people', q] as const,
    queryFn: async (): Promise<DirectoryPage> =>
      unwrap(await api.GET('/api/members', { params: { query: { q, limit: 8 } } })),
    enabled: active,
    placeholderData: keepPreviousData
  });
  const projectsQuery = useQuery({
    queryKey: ['projects'] as const,
    queryFn: async (): Promise<ProjectSummary[]> => (await unwrap(await api.GET('/api/projects'))).projects,
    enabled: active
  });
  const notices = useQuery({
    queryKey: ['search', 'notices', q] as const,
    queryFn: async (): Promise<PostPage> =>
      unwrap(await api.GET('/api/community/posts', { params: { query: { q, filter: 'notices', limit: 10 } } })),
    enabled: active,
    placeholderData: keepPreviousData
  });
  const posts = useQuery({
    queryKey: ['search', 'posts', q] as const,
    queryFn: async (): Promise<PostPage> =>
      unwrap(await api.GET('/api/community/posts', { params: { query: { q, limit: 16 } } })),
    enabled: active,
    placeholderData: keepPreviousData
  });
  const eventsQuery = useQuery({
    queryKey: ['events'] as const,
    queryFn: async (): Promise<FamilyEvent[]> => (await unwrap(await api.GET('/api/events'))).events,
    enabled: active
  });

  const peopleResults = (people.data?.members ?? []).filter((m) => m.id !== user?.id);
  const projectMatches = useMemo(() => {
    if (tokens.length === 0) return [];
    return (projectsQuery.data ?? []).filter((p) => matchesTokens(`${p.title} ${p.category} ${p.description} ${p.purpose}`, tokens));
  }, [projectsQuery.data, tokens]);
  const projectResults = projectMatches.slice(0, 8);
  const noticeResults = notices.data?.posts ?? [];
  const postResults = useMemo(
    () => (posts.data?.posts ?? []).filter((post) => post.kind !== 'ANNOUNCEMENT').slice(0, 8),
    [posts.data]
  );
  const eventMatches = useMemo(() => {
    if (tokens.length === 0) return [];
    return (eventsQuery.data ?? [])
      .filter((event) => matchesTokens(`${event.title} ${event.venue} ${event.tag} ${event.description ?? ''}`, tokens))
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  }, [eventsQuery.data, tokens]);
  const eventResults = eventMatches.slice(0, 6);

  const peopleHref = `/directory?q=${encodeURIComponent(q)}`;
  const noticesHref = `/community?tab=notices&q=${encodeURIComponent(q)}`;
  const postsHref = `/community?tab=feed&q=${encodeURIComponent(q)}`;

  // One flat order for arrow-key navigation, matching the visual section order below.
  const ordered = useMemo(
    () => [
      ...peopleResults.map((m) => ({ key: `person-${m.id}`, to: `/directory?member=${m.id}` })),
      ...projectResults.map((p) => ({ key: `project-${p.id}`, to: `/projects/${p.id}` })),
      ...noticeResults.map((post) => ({ key: `notice-${post.id}`, to: `/community?post=${post.id}` })),
      ...postResults.map((post) => ({ key: `post-${post.id}`, to: `/community?post=${post.id}` })),
      ...eventResults.map((event) => ({ key: `event-${event.id}`, to: `/events?event=${event.id}&date=${nairobiDayKey(event.startsAt)}` }))
    ],
    [peopleResults, projectResults, noticeResults, postResults, eventResults]
  );
  const indexOf = (key: string) => ordered.findIndex((item) => item.key === key);
  const resultClass = (key: string, base: string) => {
    const index = indexOf(key);
    return cn(base, index === activeIndex && 'ring-2 ring-jbj-gold/70 ring-offset-1 ring-offset-jbj-surface');
  };
  const resultProps = (key: string) => {
    const index = indexOf(key);
    return {
      id: `search-result-${index}`,
      'data-active': index === activeIndex ? 'true' : undefined,
      onMouseEnter: () => setActiveIndex(index),
      onClick: () => remember(q)
    };
  };

  const anyLoading = active && (people.isPending || projectsQuery.isPending || notices.isPending || posts.isPending || eventsQuery.isPending);
  const allFailed = active && people.isError && projectsQuery.isError && notices.isError && posts.isError && eventsQuery.isError;
  const total = peopleResults.length + projectResults.length + noticeResults.length + postResults.length + eventResults.length;
  const settled = active && !anyLoading && !allFailed;
  const terms = tokens;

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      if (ordered.length === 0) return;
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % ordered.length);
    } else if (event.key === 'ArrowUp') {
      if (ordered.length === 0) return;
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? ordered.length - 1 : index - 1));
    } else if (event.key === 'Enter' && activeIndex >= 0 && ordered[activeIndex]) {
      event.preventDefault();
      remember(q);
      navigate(ordered[activeIndex].to);
    } else if (event.key === 'Escape') {
      setActiveIndex(-1);
    }
  };

  return (
    <div>
      <PageHead
        eyebrow="Search"
        title="Find someone or"
        italic="something"
        sub="People in the directory, family projects, committee notices, community posts and gatherings."
      />

      <form
        className="mb-4 flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          runSearch(term);
          setActiveIndex(-1);
          inputRef.current?.focus();
        }}
      >
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-jbj-charcoal/12 bg-jbj-surface px-4 text-jbj-muted shadow-card focus-within:ring-2 focus-within:ring-jbj-gold/50">
          <SearchIcon className="h-4 w-4 shrink-0 text-jbj-bronze" strokeWidth={1.7} />
          <input
            ref={inputRef}
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search people, projects, notices, posts, events…"
            aria-label="Search people, projects, notices, posts and events"
            aria-activedescendant={activeIndex >= 0 ? `search-result-${activeIndex}` : undefined}
            autoComplete="off"
            autoFocus
            maxLength={80}
            className="w-full bg-transparent text-base text-jbj-charcoal outline-none placeholder:text-jbj-muted"
          />
          {term ? (
            <button
              type="button"
              onClick={() => {
                setTerm('');
                setParams({}, { replace: true });
                setActiveIndex(-1);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="inline-flex h-9 cursor-pointer items-center rounded-full px-2.5 text-[12px] font-bold text-jbj-muted transition hover:bg-jbj-soft hover:text-jbj-charcoal"
            >
              Clear
            </button>
          ) : null}
        </label>
        <Button type="submit" variant="primary" className="h-12 shrink-0 px-5">
          Search
        </Button>
      </form>

      {!active ? (
        <Card className="border-dashed p-6 text-center sm:p-9">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
            <SearchIcon className="h-5 w-5" strokeWidth={1.6} />
          </span>
          <div className="mt-3 font-display text-[24px] leading-none font-semibold">
            {q.length === 1 ? 'Keep typing — one more letter…' : 'What are you looking for?'}
          </div>
          <p className="mx-auto mt-1.5 max-w-[400px] text-[12.5px] leading-relaxed text-jbj-muted">
            Search by name, town, household or branch for a member; by title or subject for a project, notice or post; or by name or
            place for a gathering. Use ↑ ↓ and Enter to open a result.
          </p>

          {recent.length > 0 ? (
            <div className="mx-auto mt-5 max-w-[520px]">
              <div className="mb-2 flex items-center justify-center gap-2 text-[10.5px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">
                Recent searches
                <button type="button" onClick={clearRecent} className="cursor-pointer text-[11px] font-bold text-jbj-emerald normal-case underline underline-offset-2">
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap justify-center gap-1.5">
                {recent.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => runSearch(item)}
                    className="inline-flex h-10 cursor-pointer items-center rounded-full border border-jbj-charcoal/10 bg-jbj-soft px-3.5 text-[12px] font-semibold text-jbj-charcoal transition hover:border-jbj-bronze/40 hover:bg-jbj-surface"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mx-auto mt-5 max-w-[520px]">
            <div className="mb-2 text-center text-[10.5px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">Try searching for</div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => runSearch(item)}
                  className="inline-flex h-10 cursor-pointer items-center rounded-full border border-jbj-emerald/20 bg-jbj-emerald/5 px-3.5 text-[12px] font-bold text-jbj-emerald transition hover:bg-jbj-emerald/10"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </Card>
      ) : allFailed ? (
        <Card className="p-5">
          <FormAlert>{apiErrorMessage(people.error ?? notices.error, 'Search could not be loaded right now. Try again in a moment.')}</FormAlert>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="h-10 px-4"
              onClick={() => {
                void people.refetch();
                void projectsQuery.refetch();
                void notices.refetch();
                void posts.refetch();
                void eventsQuery.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        </Card>
      ) : settled && total === 0 ? (
        <Card className="border-dashed p-8 text-center sm:p-10">
          <div className="font-display text-[24px] leading-none font-semibold">Nothing matched “{q}”</div>
          <p className="mx-auto mt-1.5 max-w-[360px] text-[12.5px] leading-relaxed text-jbj-muted">
            Check the spelling, or try a shorter word — a first name, a town, or part of a project title.
          </p>
        </Card>
      ) : (
        <div className="grid gap-3.5">
          {anyLoading && !people.data && !notices.data && !projectsQuery.data && !posts.data && !eventsQuery.data ? (
            <Card className="p-5">
              <SectionSkeleton rows={3} />
            </Card>
          ) : null}

          <Card className="p-4 sm:p-5">
            <SectionHead
              icon={Users}
              label="People"
              count={peopleResults.length}
              href={people.data && (people.data.total > peopleResults.length || peopleResults.length > 0) ? peopleHref : undefined}
              hint={people.data && people.data.total > peopleResults.length ? `See all ${people.data.total}` : 'Open in directory'}
            />
            {people.isPending ? (
              <SectionSkeleton />
            ) : people.isError && !people.data ? (
              <FormAlert>{apiErrorMessage(people.error, 'People could not be searched right now.')}</FormAlert>
            ) : peopleResults.length === 0 ? (
              <p className="text-[12.5px] text-jbj-muted">No members match “{q}”.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {peopleResults.map((m) => (
                  <Link
                    key={m.id}
                    to={`/directory?member=${m.id}`}
                    {...resultProps(`person-${m.id}`)}
                    className={resultClass(
                      `person-${m.id}`,
                      'flex items-center gap-3 rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2.5 transition hover:border-jbj-bronze/40 hover:bg-jbj-surface focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none'
                    )}
                  >
                    <Avatar initials={m.initials} src={m.avatarUrl} tone={roleTone(m.role)} size="sm" />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[13px]">
                        <Highlight text={m.fullName} terms={terms} />
                      </b>
                      <span className="mt-0.5 block truncate text-[11.5px] text-jbj-muted">
                        {ROLE_LABELS[m.role]}
                        {m.branch ? ` · ${m.branch.name}` : ''}
                        {m.location ? ` · ${m.location}` : ''}
                      </span>
                    </span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-jbj-bronze" strokeWidth={1.8} />
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <SectionHead icon={FolderOpen} label="Projects" count={projectResults.length} />
            {projectsQuery.isPending ? (
              <SectionSkeleton rows={1} />
            ) : projectsQuery.isError && !projectsQuery.data ? (
              <FormAlert>{apiErrorMessage(projectsQuery.error, 'Projects could not be loaded right now.')}</FormAlert>
            ) : projectResults.length === 0 ? (
              <p className="text-[12.5px] text-jbj-muted">No projects match “{q}”.</p>
            ) : (
              <div className="grid gap-2">
                {projectResults.map((p) => (
                  <Link
                    key={p.id}
                    to={`/projects/${p.id}`}
                    {...resultProps(`project-${p.id}`)}
                    className={resultClass(
                      `project-${p.id}`,
                      'flex items-center gap-3 rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2.5 transition hover:border-jbj-bronze/40 hover:bg-jbj-surface focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none'
                    )}
                  >
                    <span
                      className="h-10 w-12 shrink-0 rounded-lg bg-jbj-soft bg-cover bg-center"
                      style={{ backgroundImage: `url(${p.imageUrl ?? '/images/heritage.jpg'})` }}
                    />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[13px]">
                        <Highlight text={p.title} terms={terms} />
                      </b>
                      <span className="mt-0.5 block truncate text-[11.5px] text-jbj-muted">
                        {p.category} · {p.status === 'FUNDRAISING' ? 'Fundraising' : p.status === 'IN_PROGRESS' ? 'In progress' : p.status === 'PROPOSED' ? 'Proposed' : 'Completed'}
                      </span>
                    </span>
                    <Pill tone={p.status === 'COMPLETED' ? 'green' : p.status === 'PROPOSED' ? 'plain' : 'gold'}>
                      {p.status === 'FUNDRAISING' ? 'Fundraising' : p.status === 'IN_PROGRESS' ? 'In progress' : p.status === 'PROPOSED' ? 'Proposed' : 'Completed'}
                    </Pill>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <SectionHead icon={Megaphone} label="Notices" count={noticeResults.length} href={noticeResults.length > 0 ? noticesHref : undefined} hint="See all notices" />
            {notices.isPending ? (
              <SectionSkeleton rows={2} />
            ) : notices.isError && !notices.data ? (
              <FormAlert>{apiErrorMessage(notices.error, 'Notices could not be searched right now.')}</FormAlert>
            ) : noticeResults.length === 0 ? (
              <p className="text-[12.5px] text-jbj-muted">No committee notices mention “{q}”.</p>
            ) : (
              <div className="grid gap-2">
                {noticeResults.map((post) => (
                  <Link
                    key={post.id}
                    to={`/community?post=${post.id}`}
                    {...resultProps(`notice-${post.id}`)}
                    className={resultClass(
                      `notice-${post.id}`,
                      'block rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3.5 py-3 transition hover:border-jbj-bronze/40 hover:bg-jbj-surface focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none'
                    )}
                  >
                    <p className="line-clamp-2 text-[12.5px] leading-relaxed text-jbj-charcoal">
                      <Highlight text={post.body} terms={terms} />
                    </p>
                    <span className="mt-1 block text-[11px] text-jbj-muted">
                      {post.author.fullName} · {timeAgo(post.createdAt)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <SectionHead
              icon={MessageCircle}
              label="Community posts"
              count={postResults.length}
              href={postResults.length > 0 ? postsHref : undefined}
              hint="See all in the feed"
            />
            {posts.isPending ? (
              <SectionSkeleton rows={2} />
            ) : posts.isError && !posts.data ? (
              <FormAlert>{apiErrorMessage(posts.error, 'Community posts could not be searched right now.')}</FormAlert>
            ) : postResults.length === 0 ? (
              <p className="text-[12.5px] text-jbj-muted">No community posts mention “{q}”.</p>
            ) : (
              <div className="grid gap-2">
                {postResults.map((post) => (
                  <Link
                    key={post.id}
                    to={`/community?post=${post.id}`}
                    {...resultProps(`post-${post.id}`)}
                    className={resultClass(
                      `post-${post.id}`,
                      'block rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3.5 py-3 transition hover:border-jbj-bronze/40 hover:bg-jbj-surface focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none'
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="text-[12.5px]">
                        <Highlight text={post.author.fullName} terms={terms} />
                      </b>
                      <Pill tone={post.kind === 'POLL' ? 'gold' : post.kind === 'RECOMMENDATION' ? 'green' : 'plain'}>
                        {post.kind === 'POLL' ? 'Poll' : post.kind === 'RECOMMENDATION' ? 'Recommendation' : post.kind === 'ANNOUNCEMENT' ? 'Notice' : 'Note'}
                      </Pill>
                      <span className="text-[11px] text-jbj-muted">{timeAgo(post.createdAt)}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-jbj-charcoal">
                      <Highlight text={post.body} terms={terms} />
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <SectionHead icon={CalendarDays} label="Events" count={eventResults.length} href={eventResults.length > 0 ? '/events?view=list' : undefined} hint="Open the list" />
            {eventsQuery.isPending ? (
              <SectionSkeleton rows={1} />
            ) : eventsQuery.isError && !eventsQuery.data ? (
              <FormAlert>{apiErrorMessage(eventsQuery.error, 'Events could not be searched right now.')}</FormAlert>
            ) : eventResults.length === 0 ? (
              <p className="text-[12.5px] text-jbj-muted">No gatherings match “{q}”.</p>
            ) : (
              <div className="grid gap-2">
                {eventResults.map((event) => (
                  <Link
                    key={event.id}
                    to={`/events?event=${event.id}&date=${nairobiDayKey(event.startsAt)}`}
                    {...resultProps(`event-${event.id}`)}
                    className={resultClass(
                      `event-${event.id}`,
                      'flex items-center gap-3 rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3.5 py-3 transition hover:border-jbj-bronze/40 hover:bg-jbj-surface focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none'
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[13px]">
                        <Highlight text={event.title} terms={terms} />
                      </b>
                      <span className="mt-0.5 block truncate text-[11.5px] text-jbj-muted">
                        {formatEventWhen(event.startsAt, event.allDay)} · {event.venue}
                      </span>
                    </span>
                    {event.status === 'CANCELLED' ? <Pill tone="terracotta">Cancelled</Pill> : <Pill tone="gold">{event.tag}</Pill>}
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {ordered.length > 0 ? (
            <p className="px-1 text-center text-[11px] text-jbj-muted">
              Tip: <kbd className="rounded border border-jbj-charcoal/15 bg-jbj-surface px-1">↑</kbd>{' '}
              <kbd className="rounded border border-jbj-charcoal/15 bg-jbj-surface px-1">↓</kbd> to move through results,{' '}
              <kbd className="rounded border border-jbj-charcoal/15 bg-jbj-surface px-1">Enter</kbd> to open.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
