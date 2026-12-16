import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Lock, Users } from 'lucide-react';
import { Button, Card, CardHead, Eyebrow, Pill, Progress } from '../components/ui';
import { gbp, projects } from '../data/mock';

const amounts = [25, 50, 100, 250];

export default function ProjectDetail() {
  const { id } = useParams();
  const project = projects.find((p) => p.id === id) ?? projects[0];
  const pct = project.target > 0 ? Math.round((project.raised / project.target) * 100) : 0;
  const [amount, setAmount] = useState(100);

  return (
    <div>
      <section
        className="relative mb-3.5 h-[168px] overflow-hidden rounded-[20px] bg-cover bg-center shadow-[0_18px_40px_rgba(37,40,32,0.14)]"
        style={{ backgroundImage: `url(${project.image})` }}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-jbj-deep/5 to-jbj-deep/75" />
        <div className="absolute inset-x-4 top-3.5 z-10 flex items-center gap-2.5">
          <Link
            to="/projects"
            aria-label="Back to projects"
            className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border border-jbj-ivory/25 bg-jbj-deep/40 text-jbj-ivory backdrop-blur-sm transition hover:bg-jbj-deep/60"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.7} />
          </Link>
          <Eyebrow className="mb-0 text-jbj-sand">{project.category}</Eyebrow>
        </div>
        <div className="absolute right-5 bottom-4 left-5 z-10 text-jbj-ivory">
          <h1 className="max-w-[520px] font-display text-[32px] leading-[0.95] font-semibold sm:text-[37px]">{project.title}</h1>
          <div className="mt-1.5 text-[11.5px] text-jbj-ivory/70">
            {pct}% funded · {project.contributors} contributors · target {gbp(project.target)}
          </div>
        </div>
      </section>

      <div className="grid items-start gap-3.5 min-[900px]:grid-cols-[1.45fr_0.8fr]">
        <div className="grid gap-3">
          <Card className="p-4">
            <CardHead title="The project" action={<Pill tone={project.status === 'completed' ? 'green' : 'green'}>{project.statusLabel}</Pill>} />
            <p className="text-[14px] leading-relaxed text-[#3d3f37]">{project.description}</p>
            <p className="mt-2 text-[13px] leading-relaxed text-jbj-muted">{project.purpose}</p>
            <div className="my-3 h-px bg-jbj-charcoal/10" />
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              {project.objectives.map((o) => (
                <div key={o} className="flex items-start gap-2 text-[12px] text-[#3d3f37]">
                  <Check className="mt-px h-3 w-3 shrink-0 text-jbj-emerald" strokeWidth={2} />
                  {o}
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <CardHead title="Budget & timeline" action={<span className="text-[12.5px] font-bold text-jbj-emerald">Full budget ›</span>} />
            <div className="grid gap-4 sm:grid-cols-[1.2fr_0.8fr]">
              <div className="text-[12px]">
                {project.budgetItems.map((b) => (
                  <div key={b.label} className="flex items-center justify-between border-b border-jbj-charcoal/8 py-1.5 last:border-0">
                    <span>{b.label}</span>
                    <b>{gbp(b.amount)}</b>
                  </div>
                ))}
                <div className="flex items-center justify-between pt-1.5 font-bold">
                  <span>Total project budget</span>
                  <span className="text-jbj-emerald">{gbp(project.budget)}</span>
                </div>
              </div>
              <div className="rounded-xl border border-jbj-charcoal/10 bg-jbj-soft p-3">
                <Eyebrow className="text-[10px]">Timeline</Eyebrow>
                <div className="text-[12.5px] font-bold">Started {project.startLabel}</div>
                <Progress value={pct} className="mt-2 mb-1.5" />
                <div className="text-[11.5px] text-jbj-muted">
                  Expected completion
                  <div className="text-[12.5px] font-bold text-jbj-charcoal">{project.endLabel}</div>
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <CardHead title="Latest updates" action={<span className="text-[12.5px] font-bold text-jbj-emerald">All updates ›</span>} />
            <div className="grid gap-3">
              {project.updates.map((u) => (
                <div key={u.title} className="flex items-start gap-2.5">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-jbj-emerald text-[10px] font-bold text-jbj-ivory">JC</span>
                  <div>
                    <div className="text-[12.5px] font-bold">{u.title}</div>
                    <div className="mt-0.5 text-[11.5px] leading-relaxed text-jbj-muted">
                      {u.body} · {u.date}
                    </div>
                    <span className="mt-1 inline-block rounded-full bg-jbj-soft px-2 py-0.5 text-[10.5px] font-bold tracking-wide text-jbj-bronze uppercase">{u.kind}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <aside className="rounded-[18px] border border-jbj-charcoal/12 bg-jbj-surface p-4 shadow-card min-[900px]:sticky lg:top-5">
          <Eyebrow>Raised so far</Eyebrow>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-[37px] leading-none font-semibold text-jbj-emerald">{gbp(project.raised)}</span>
            <span className="text-[11.5px] text-jbj-muted">of {gbp(project.target)}</span>
          </div>
          <Progress value={pct} className="mt-2.5" />
          <div className="mt-1 flex items-center justify-between text-[11px] text-jbj-muted">
            <span>{pct}% funded</span>
            <span>{gbp(Math.max(0, project.target - project.raised))} remaining</span>
          </div>
          <div className="my-3 h-px bg-jbj-charcoal/10" />
          <Eyebrow className="text-[10.5px]">Choose an amount</Eyebrow>
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {amounts.map((a) => (
              <button
                key={a}
                onClick={() => setAmount(a)}
                aria-pressed={amount === a}
                className={
                  amount === a
                    ? 'cursor-pointer rounded-lg border border-jbj-emerald bg-jbj-emerald px-1 py-2 text-[12.5px] font-bold text-jbj-ivory'
                    : 'cursor-pointer rounded-lg border border-jbj-charcoal/12 bg-jbj-soft px-1 py-2 text-[12.5px] font-bold text-jbj-emerald transition hover:border-jbj-bronze/40'
                }
              >
                £{a}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between rounded-[10px] border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2.5">
            <span className="text-jbj-muted">£</span>
            <b className="text-[14px]">{amount.toFixed(2)}</b>
            <span className="text-[11.5px] text-jbj-muted">GBP</span>
          </div>
          <div className="mt-2 flex gap-1.5">
            {['M-Pesa', 'Card', 'Bank'].map((m, i) => (
              <span
                key={m}
                className={
                  i === 0
                    ? 'flex-1 rounded-lg border border-jbj-emerald bg-jbj-emerald/5 px-2 py-1.5 text-center text-[11px] font-bold text-jbj-emerald'
                    : 'flex-1 rounded-lg border border-jbj-charcoal/12 bg-jbj-soft px-2 py-1.5 text-center text-[11px] font-bold'
                }
              >
                {m}
              </span>
            ))}
          </div>
          <Link to={`/give?project=${project.id}&amount=${amount}`} className="mt-2.5 block">
            <Button variant="primary" className="w-full py-3">
              Contribute £{amount} <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
            </Button>
          </Link>
          <p className="mt-2 text-[11px] leading-relaxed text-jbj-muted">
            Contributions are recorded against this project. Zakat is kept in a separate fund and is never used for project costs.
          </p>
          <div className="my-3 h-px bg-jbj-charcoal/10" />
          <div className="flex items-center gap-2 text-[11.5px] text-jbj-muted">
            <Lock className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> Secure payment · receipt by email
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-[11.5px] text-jbj-muted">
            <Users className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> {project.contributors} family members have given
          </div>
        </aside>
      </div>
    </div>
  );
}
