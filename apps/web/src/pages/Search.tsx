import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowRight, FolderOpen, Megaphone, Search as SearchIcon, Users } from 'lucide-react';
import { ROLE_LABELS, apiErrorMessage } from '@jbj/shared';
import { FormAlert, Spinner } from '@jbj/ui';
import { Avatar, Button, Card, PageHead, Pill } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { timeAgo } from '../lib/format';
import type { DirectoryMember, DirectoryPage, PostPage, ProjectSummary } from '../lib/types';

function useDebouncedValue<T>(value: T, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function roleTone(role: DirectoryMember['role']) {
  return role === 'MEMBER' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-emerald text-jbj-ivory';
}

function matchesProject(project: ProjectSummary, tokens: string[]) {
  const haystack = `${project.title} ${project.category} ${project.description}`.toLowerCase();
  return tokens.every((token) => haystack.includes(token));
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

export default function Search() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const [term, setTerm] = useState(q);
  const debounced = useDebouncedValue(term, 280);

  // The URL is the query: typing settles into ?q= after a short pause.
  useEffect(() => {
    const next = debounced.trim();
    if (next === q) return;
    setParams(next ? { q: next } : {}, { replace: true });
  }, [debounced, q, setParams]);
  useEffect(() => {
    if (q !== term.trim() && q !== '') setTerm(q);
    // Only follow outside changes (the top bar, a link), not the member's own typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const active = q.length >= 2;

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

  const peopleResults = (people.data?.members ?? []).filter((m) => m.id !== user?.id);
  const projectResults = useMemo(() => {
    const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];
    return (projectsQuery.data ?? []).filter((p) => matchesProject(p, tokens)).slice(0, 8);
  }, [projectsQuery.data, q]);
  const noticeResults = notices.data?.posts ?? [];

  const anyLoading = active && (people.isPending || projectsQuery.isPending || notices.isPending);
  const allFailed = active && people.isError && projectsQuery.isError && notices.isError;
  const total = peopleResults.length + projectResults.length + noticeResults.length;
  const settled = active && !anyLoading && !allFailed;

  return (
    <div>
      <PageHead
        eyebrow="Search"
        title="Find someone or"
        italic="something"
        sub="People in the directory, family projects and committee notices."
      />

      <form
        className="mb-4 flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const next = term.trim();
          setParams(next ? { q: next } : {}, { replace: true });
        }}
      >
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-jbj-charcoal/12 bg-jbj-surface px-4 text-jbj-muted shadow-card focus-within:ring-2 focus-within:ring-jbj-gold/50">
          <SearchIcon className="h-4 w-4 shrink-0 text-jbj-bronze" strokeWidth={1.7} />
          <input
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Search people, projects, notices…"
            aria-label="Search people, projects, notices"
            autoFocus
            maxLength={80}
            className="w-full bg-transparent text-[14px] text-jbj-charcoal outline-none placeholder:text-jbj-muted"
          />
          {term ? (
            <button
              type="button"
              onClick={() => {
                setTerm('');
                setParams({}, { replace: true });
              }}
              aria-label="Clear search"
              className="cursor-pointer rounded-full px-2 text-[12px] font-bold text-jbj-muted hover:text-jbj-charcoal"
            >
              Clear
            </button>
          ) : null}
        </label>
        <Button type="submit" variant="primary" className="h-11 shrink-0 px-5">
          Search
        </Button>
      </form>

      {!active ? (
        <Card className="border-dashed p-8 text-center sm:p-10">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
            <SearchIcon className="h-5 w-5" strokeWidth={1.6} />
          </span>
          <div className="mt-3 font-display text-[24px] leading-none font-semibold">
            {q.length === 1 ? 'Keep typing…' : 'What are you looking for?'}
          </div>
          <p className="mx-auto mt-1.5 max-w-[360px] text-[12.5px] leading-relaxed text-jbj-muted">
            Search by name, town, household or branch for a member; by title or subject for a project; or by a word from a committee notice.
          </p>
        </Card>
      ) : allFailed ? (
        <Card className="p-5">
          <FormAlert>{apiErrorMessage(people.error ?? notices.error, 'Search could not be loaded right now. Try again in a moment.')}</FormAlert>
          <div className="mt-3 flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => void people.refetch()}>
              Try again
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void notices.refetch()}>
              Retry notices
            </Button>
          </div>
        </Card>
      ) : settled && total === 0 ? (
        <Card className="border-dashed p-8 text-center sm:p-10">
          <div className="font-display text-[24px] leading-none font-semibold">Nothing matched “{q}”</div>
          <p className="mx-auto mt-1.5 max-w-[340px] text-[12.5px] leading-relaxed text-jbj-muted">
            Check the spelling, or try a shorter word — a first name, a town, or part of a project title.
          </p>
        </Card>
      ) : (
        <div className="grid gap-3.5">
          {anyLoading && !people.data && !notices.data && !projectsQuery.data ? (
            <Card className="p-5">
              <SectionSkeleton rows={3} />
            </Card>
          ) : null}

          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
                  <Users className="h-3.5 w-3.5" strokeWidth={1.7} />
                </span>
                <b className="text-[13px]">People</b>
                <span className="text-[11.5px] text-jbj-muted">{peopleResults.length}</span>
              </div>
              {people.data && people.data.total > peopleResults.length ? (
                <span className="text-[11.5px] text-jbj-muted">{people.data.total} members match</span>
              ) : null}
            </div>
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
                    to={`/directory?q=${encodeURIComponent(m.fullName)}`}
                    className="flex items-center gap-3 rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2.5 transition hover:border-jbj-bronze/40 hover:bg-jbj-surface focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
                  >
                    <Avatar initials={m.initials} src={m.avatarUrl} tone={roleTone(m.role)} size="sm" />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[13px]">{m.fullName}</b>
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
            <div className="mb-3 flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
                <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.7} />
              </span>
              <b className="text-[13px]">Projects</b>
              <span className="text-[11.5px] text-jbj-muted">{projectResults.length}</span>
            </div>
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
                    className="flex items-center gap-3 rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2.5 transition hover:border-jbj-bronze/40 hover:bg-jbj-surface focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
                  >
                    <span
                      className="h-10 w-12 shrink-0 rounded-lg bg-jbj-soft bg-cover bg-center"
                      style={{ backgroundImage: `url(${p.imageUrl ?? '/images/heritage.jpg'})` }}
                    />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[13px]">{p.title}</b>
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
            <div className="mb-3 flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-jbj-gold/18 text-[#8a5318]">
                <Megaphone className="h-3.5 w-3.5" strokeWidth={1.7} />
              </span>
              <b className="text-[13px]">Notices</b>
              <span className="text-[11.5px] text-jbj-muted">{noticeResults.length}</span>
            </div>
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
                    to="/community?tab=notices"
                    className="block rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3.5 py-3 transition hover:border-jbj-bronze/40 hover:bg-jbj-surface focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
                  >
                    <p className="line-clamp-2 text-[12.5px] leading-relaxed text-jbj-charcoal">{post.body}</p>
                    <span className="mt-1 block text-[11px] text-jbj-muted">
                      {post.author.fullName} · {timeAgo(post.createdAt)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
