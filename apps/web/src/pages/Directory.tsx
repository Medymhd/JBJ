import { useMemo, useState } from 'react';
import { BadgeCheck, Plus, Search, SlidersHorizontal, Users } from 'lucide-react';
import { Avatar, Button, Chip, PageHead } from '../components/ui';
import { members } from '../data/mock';

const filters = ['All branches', 'Mombasa', 'Diaspora', 'Verified'] as const;

export default function Directory() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof filters)[number]>('All branches');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => {
      if (filter === 'Verified' && !m.verified) return false;
      if (filter === 'Mombasa' && m.branch !== 'Mombasa' && m.branch !== 'Jamnagar House' && m.branch !== 'Mtwapa') return false;
      if (filter === 'Diaspora' && !m.branch.startsWith('Diaspora')) return false;
      if (!q) return true;
      return [m.name, m.branch, m.location].join(' ').toLowerCase().includes(q);
    });
  }, [query, filter]);

  return (
    <div>
      <PageHead
        eyebrow="Private to JBJ members"
        title="The family"
        italic="directory"
        sub="Find a cousin, an aunt or a branch. Share only what you are comfortable sharing."
        actions={
          <Button variant="primary" size="sm">
            <Plus className="h-3 w-3" strokeWidth={1.8} /> Invite a member
          </Button>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <label className="flex h-[34px] w-full max-w-[340px] items-center gap-2 rounded-full border border-jbj-charcoal/10 bg-jbj-surface px-3.5 text-jbj-muted focus-within:ring-2 focus-within:ring-jbj-gold/50">
          <Search className="h-[13px] w-[13px] shrink-0 text-jbj-bronze" strokeWidth={1.7} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, branch or household"
            aria-label="Search members"
            className="w-full bg-transparent text-[14px] outline-none placeholder:text-jbj-muted"
          />
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {filters.map((f) => (
            <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
              {f}
            </Chip>
          ))}
          <span className="grid h-7 w-7 place-items-center rounded-full border border-jbj-charcoal/12 bg-jbj-surface text-jbj-muted" aria-hidden>
            <SlidersHorizontal className="h-3 w-3" strokeWidth={1.7} />
          </span>
        </div>
      </div>

      <div className="mb-3 text-[11.5px] text-jbj-muted">
        {results.length} registered member{results.length === 1 ? '' : 's'} · contact details appear only where a member has chosen to share them
      </div>

      {results.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-jbj-bronze/40 bg-jbj-surface/60 px-6 py-12 text-center">
          <Users className="mx-auto h-6 w-6 text-jbj-bronze" strokeWidth={1.5} />
          <div className="mt-2 font-display text-[22px] font-semibold">No family members found</div>
          <p className="mt-1 text-[12.5px] text-jbj-muted">Try a different name or branch, or clear the search.</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => { setQuery(''); setFilter('All branches'); }}>
            Clear search
          </Button>
        </div>
      ) : (
        <div className="grid gap-2.5 min-[640px]:grid-cols-2 min-[1200px]:grid-cols-3">
          {results.map((m) => (
            <article key={m.id} className="flex flex-col gap-2 rounded-[16px] border border-jbj-charcoal/12 bg-jbj-surface p-3.5 shadow-card">
              <div className="flex items-center gap-2.5">
                <Avatar initials={m.initials} tone={m.tone} className="h-[38px] w-[38px] text-[14px]" />
                <div className="min-w-0">
                  <h3 className="truncate text-[14px] leading-tight font-bold">{m.name}</h3>
                  <div className="mt-0.5 truncate text-[11.5px] text-jbj-muted">
                    {m.branch} · {m.location}
                  </div>
                </div>
              </div>
              <p className="min-h-[39px] text-[12px] leading-relaxed text-jbj-muted">{m.bio || ' '}</p>
              <div className="flex items-center justify-between border-t border-jbj-charcoal/8 pt-2">
                {m.verified ? (
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold tracking-[0.06em] text-jbj-emerald uppercase">
                    <BadgeCheck className="h-3 w-3" strokeWidth={1.8} /> Verified
                  </span>
                ) : (
                  <span className="text-[10.5px] text-jbj-muted">{m.branch}</span>
                )}
                <Button variant="ghost" size="sm">View profile</Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <section className="mt-3 flex flex-wrap items-center gap-4 rounded-[20px] border border-jbj-charcoal/12 bg-gradient-to-r from-jbj-surface to-jbj-soft p-4 shadow-card">
        <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-jbj-gold/15 text-jbj-bronze">
          <Users className="h-[18px] w-[18px]" strokeWidth={1.7} />
        </span>
        <div className="min-w-[220px] flex-1">
          <div className="font-display text-[22px] leading-tight font-semibold">Missing someone?</div>
          <div className="mt-0.5 text-[12px] text-jbj-muted">Invite a family member to join the private directory. Every invitation is reviewed by the committee.</div>
        </div>
        <Button variant="secondary" size="sm">
          Send an invitation <span aria-hidden>→</span>
        </Button>
      </section>
    </div>
  );
}
