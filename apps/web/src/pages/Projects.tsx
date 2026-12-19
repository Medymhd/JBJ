import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { PROJECT_STATUS_LABELS, apiErrorMessage } from '@jbj/shared';
import { FormAlert } from '@jbj/ui';
import { Button, Card, Chip, PageHead, Pill, Progress } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { displayKes, useCurrencies } from '../lib/currencies';
import type { ProjectSummary } from '../lib/types';

const filters = [
  { id: 'all', label: 'All projects' },
  { id: 'FUNDRAISING', label: 'Fundraising' },
  { id: 'IN_PROGRESS', label: 'In progress' },
  { id: 'PROPOSED', label: 'Proposed' },
  { id: 'COMPLETED', label: 'Completed' }
] as const;

const FALLBACK_IMAGE = '/images/heritage.jpg';

export function ProjectCard({ project }: { project: ProjectSummary }) {
  const currencies = useCurrencies().data;
  const pct = project.targetMinor > 0 ? Math.round((project.raisedMinor / project.targetMinor) * 100) : 0;
  const tone = project.status === 'COMPLETED' ? 'green' : project.status === 'PROPOSED' ? 'plain' : 'gold';
  const open = project.status !== 'COMPLETED';

  return (
    <Card className="flex flex-col overflow-hidden p-0">
      <div className="relative h-[110px] bg-jbj-soft bg-cover bg-center" style={{ backgroundImage: `url(${project.imageUrl ?? FALLBACK_IMAGE})` }}>
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-jbj-deep/25" />
        <Pill tone={tone} className="absolute top-2.5 left-2.5 z-10 bg-jbj-surface/90">
          {PROJECT_STATUS_LABELS[project.status]}
        </Pill>
      </div>
      <div className="flex flex-1 flex-col p-3.5">
        <div className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">{project.category}</div>
        <h3 className="mt-1 font-display text-[20px] leading-[1.05] font-semibold">{project.title}</h3>
        <p className="mt-1.5 line-clamp-2 min-h-[28px] text-[12px] leading-relaxed text-jbj-muted">{project.description}</p>
        <div className="mt-2 flex items-baseline justify-between text-[11.5px]">
          <span>
            <b className="text-[13px] text-jbj-emerald">{displayKes(project.raisedMinor, currencies, { approx: true })}</b>{' '}
            <span className="text-jbj-muted">of {displayKes(project.targetMinor, currencies, { approx: true })}</span>
          </span>
          <b className="font-display text-[16px] text-jbj-emerald tabular-nums">{pct}%</b>
        </div>
        <Progress value={pct} className="mt-1" />
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-jbj-muted">
          <span>Budget {displayKes(project.budgetMinor, currencies, { approx: true })}</span>
          <span>
            {project.contributors} contributor{project.contributors === 1 ? '' : 's'}
          </span>
        </div>
        <div className="mt-2.5 flex items-center gap-2 pt-0.5">
          <Link to={`/projects/${project.id}`} className={open ? 'flex-1' : 'w-full'}>
            <Button variant="secondary" size="sm" className="w-full">
              View project
            </Button>
          </Link>
          {open ? (
            <Link to={`/give?project=${project.id}`} className="flex-1">
              <Button variant="primary" size="sm" className="w-full">
                Contribute <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
              </Button>
            </Link>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

function SkeletonCard() {
  return (
    <div aria-hidden className="overflow-hidden rounded-[20px] border border-jbj-charcoal/12 bg-jbj-surface shadow-card">
      <div className="h-[110px] animate-pulse bg-jbj-soft" />
      <div className="space-y-2 p-3.5">
        <div className="h-2.5 w-1/3 animate-pulse rounded-full bg-jbj-soft" />
        <div className="h-4 w-4/5 animate-pulse rounded-full bg-jbj-soft" />
        <div className="h-2.5 w-full animate-pulse rounded-full bg-jbj-soft" />
        <div className="h-2.5 w-2/3 animate-pulse rounded-full bg-jbj-soft" />
        <div className="mt-3 h-8 w-full animate-pulse rounded-full bg-jbj-soft" />
      </div>
    </div>
  );
}

export default function Projects() {
  const [filter, setFilter] = useState<(typeof filters)[number]['id']>('all');
  const projects = useQuery({
    queryKey: ['projects'] as const,
    queryFn: async (): Promise<ProjectSummary[]> => (await unwrap(await api.GET('/api/projects'))).projects
  });

  const all = useMemo(() => projects.data ?? [], [projects.data]);
  const results = useMemo(() => (filter === 'all' ? all : all.filter((p) => p.status === filter)), [all, filter]);

  return (
    <div>
      <PageHead
        eyebrow="Building our future"
        title="Upcoming"
        italic="projects"
        sub="Explore the initiatives we’re bringing to life together."
      />
      <div className="mb-3.5 flex flex-wrap gap-1.5">
        {filters.map((f) => (
          <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </Chip>
        ))}
      </div>

      {projects.isError && !projects.data ? (
        <Card className="p-5">
          <FormAlert>{apiErrorMessage(projects.error, 'We could not load the projects. Try again in a moment.')}</FormAlert>
          <div className="mt-3">
            <Button variant="secondary" size="sm" onClick={() => void projects.refetch()}>
              Try again
            </Button>
          </div>
        </Card>
      ) : projects.isPending ? (
        <>
          <div className="mb-3 text-[11.5px] text-jbj-muted">Loading projects…</div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="mb-3 text-[11.5px] text-jbj-muted">
            {results.length} project{results.length === 1 ? '' : 's'} · every gift is recorded against its project
          </div>
          {results.length === 0 ? (
            <Card className="border-dashed p-10 text-center">
              <div className="font-display text-[22px] font-semibold">No projects in this group yet</div>
              <p className="mt-1 text-[12.5px] text-jbj-muted">The committee will publish new initiatives here.</p>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {results.map((p) => (
                <ProjectCard key={p.id} project={p} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
