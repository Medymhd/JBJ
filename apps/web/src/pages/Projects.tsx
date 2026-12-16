import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button, Card, Chip, PageHead, Pill, Progress } from '../components/ui';
import { gbp, projects, type Project } from '../data/mock';

const filters = [
  { id: 'all', label: 'All projects' },
  { id: 'fundraising', label: 'Fundraising' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'proposed', label: 'Proposed' },
  { id: 'completed', label: 'Completed' }
] as const;

export function ProjectCard({ project }: { project: Project }) {
  const pct = project.target > 0 ? Math.round((project.raised / project.target) * 100) : 0;
  const tone = project.status === 'completed' ? 'green' : project.status === 'proposed' ? 'plain' : 'gold';
  return (
    <Card className="overflow-hidden p-0">
      <div className="relative h-[110px] bg-cover bg-center" style={{ backgroundImage: `url(${project.image})` }}>
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-jbj-deep/25" />
        <Pill tone={tone} className="absolute top-2.5 left-2.5 z-10 bg-jbj-surface/90">{project.statusLabel}</Pill>
      </div>
      <div className="p-3.5">
        <div className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">{project.category}</div>
        <h3 className="mt-1 font-display text-[20px] leading-[1.05] font-semibold">{project.title}</h3>
        <p className="mt-1.5 line-clamp-2 min-h-[28px] text-[12px] leading-relaxed text-jbj-muted">{project.description}</p>
        <div className="mt-2 flex items-baseline justify-between text-[11.5px]">
          <span>
            <b className="text-[13px] text-jbj-emerald">{gbp(project.raised)}</b>{' '}
            <span className="text-jbj-muted">of {gbp(project.target)}</span>
          </span>
          <b className="font-display text-[16px] text-jbj-emerald">{pct}%</b>
        </div>
        <Progress value={pct} className="mt-1" />
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-jbj-muted">
          <span>Budget {gbp(project.budget)}</span>
          <span>{project.contributors} contributors</span>
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          <Link to={`/projects/${project.id}`} className="flex-1">
            <Button variant="secondary" size="sm" className="w-full">View project</Button>
          </Link>
          <Link to={`/give?project=${project.id}`} className="flex-1">
            <Button variant="primary" size="sm" className="w-full">
              Contribute <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
            </Button>
          </Link>
        </div>
      </div>
    </Card>
  );
}

export default function Projects() {
  const [filter, setFilter] = useState<(typeof filters)[number]['id']>('all');
  const results = useMemo(
    () => (filter === 'all' ? projects : projects.filter((p) => p.status === filter)),
    [filter]
  );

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
      <div className="text-[11.5px] text-jbj-muted mb-3">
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
    </div>
  );
}
