import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Folder, Heart, Sparkles, Users } from 'lucide-react';
import { Avatar, Button, Card, CardHead, Eyebrow, Pill, Progress, cn } from '../components/ui';
import { gbp, prayerTimes, projects } from '../data/mock';
import { useAuth } from '../lib/auth';
import { firstName } from '../lib/format';
import { useCountUp } from '../lib/motion';

const stats = [
  { icon: Heart, label: 'Given together', to: 21620, format: (n: number) => `£${Math.round(n).toLocaleString('en-GB')}`, sub: 'of £25,000 family goal · 86%' },
  { icon: Folder, label: 'Active projects', to: 3, format: (n: number) => String(Math.round(n)), sub: 'Clean water, education, community centre' },
  { icon: Users, label: 'Family members', to: 128, format: (n: number) => String(Math.round(n)), sub: '8 branches · 4 countries' }
];

function Stat({ icon: Icon, label, to, format, sub }: (typeof stats)[number]) {
  const n = useCountUp(to);
  return (
    <div className="rounded-2xl border border-jbj-charcoal/12 bg-jbj-surface p-3.5 shadow-card">
      <Icon className="float-right h-[17px] w-[17px] text-jbj-emerald opacity-60" strokeWidth={1.7} />
      <div className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">{label}</div>
      <div className="mt-1 font-display text-[28px] leading-none font-semibold tabular-nums">{format(n)}</div>
      <div className="mt-1 text-[11.5px] text-jbj-muted">{sub}</div>
    </div>
  );
}

export default function Home() {
  const { user } = useAuth();
  const spotlight = projects[1];
  const pctTarget = Math.round((spotlight.raised / spotlight.target) * 100);
  const pct = useCountUp(pctTarget, { duration: 900, delay: 240 });

  return (
    <div className="grid gap-3.5">
      <div className="grid gap-3.5 min-[900px]:grid-cols-[1.4fr_0.75fr]">
        <section
          className="relative flex min-h-[180px] flex-col justify-between overflow-hidden rounded-[22px] p-5 text-jbj-ivory shadow-[0_18px_40px_rgba(15,57,45,0.22)] sm:p-6"
          style={{
            backgroundImage:
              "linear-gradient(90deg, rgba(15,57,45,0.97) 0%, rgba(15,57,45,0.8) 48%, rgba(15,57,45,0.25) 100%), url('/images/heritage.jpg')",
            backgroundSize: 'cover',
            backgroundPosition: 'center'
          }}
        >
          <div className="relative">
            <Eyebrow className="text-jbj-sand">Assalamu Alaikum{user ? `, ${firstName(user.fullName)}` : ''}</Eyebrow>
            <h2 className="max-w-[360px] font-display text-[42px] leading-[0.94] font-semibold sm:text-[46px]">
              One family.
              <br />
              <em className="text-jbj-sand italic">One legacy.</em>
            </h2>
            <p className="mt-2 max-w-[330px] text-[14px] leading-relaxed text-jbj-ivory/75">
              Your giving, your projects and your people — gathered in one calm place.
            </p>
          </div>
          <div className="relative">
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/give">
                <Button variant="gold">
                  Give Sadaqah <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
                </Button>
              </Link>
              <Link to="/projects">
                <Button variant="secondary" className="border-jbj-ivory/25 bg-jbj-ivory/10 text-jbj-ivory hover:bg-jbj-ivory/15">
                  Explore projects
                </Button>
              </Link>
            </div>
            <div className="mt-3 flex items-center gap-2 text-[11.5px] text-jbj-ivory/60">
              <span className="inline-block h-[5px] w-[5px] rounded-full bg-jbj-gold" />
              <b className="text-jbj-sand">Saturday, 12 December</b>
              <span>·</span>
              <span>2 Rajab 1448 AH</span>
            </div>
          </div>
        </section>

        <aside className="flex flex-col rounded-[22px] border border-jbj-charcoal/12 bg-jbj-surface p-4 shadow-card">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[12.5px] font-bold text-jbj-emerald">Mombasa, Kenya</div>
              <div className="mt-0.5 text-[11px] text-jbj-muted">Muslim World League · EAT</div>
            </div>
            <span className="grid h-7 w-7 place-items-center rounded-full border border-jbj-charcoal/10 bg-jbj-surface text-jbj-emerald">
              <CalendarDays className="h-3 w-3" strokeWidth={1.7} />
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between rounded-[14px] bg-jbj-emerald px-3.5 py-3 text-jbj-ivory">
            <div>
              <span className="block text-[10.5px] font-bold tracking-[0.14em] text-jbj-sand uppercase">Next prayer</span>
              <b className="mt-0.5 block font-display text-[26px] leading-none font-semibold">Maghrib</b>
            </div>
            <div className="font-display text-[28px] leading-none font-semibold tabular-nums">18:26</div>
          </div>
          <div className="mt-2 flex flex-1 flex-col justify-center">
            {prayerTimes.map((p) => (
              <div
                key={p.name}
                className="flex items-baseline justify-between border-b border-jbj-charcoal/8 py-[7px] last:border-0"
              >
                <span
                  className={cn(
                    'text-[10.5px] font-bold tracking-[0.12em] uppercase',
                    p.active ? 'text-jbj-emerald' : 'text-jbj-muted'
                  )}
                >
                  {p.name}
                </span>
                <span
                  className={cn(
                    'text-[13px] font-bold tabular-nums',
                    p.active ? 'text-jbj-emerald' : 'text-jbj-charcoal'
                  )}
                >
                  {p.time}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-jbj-charcoal/10 pt-2.5 text-[11px] text-jbj-muted">
            <span>Sunrise 06:12</span>
            <span>Qibla 341° NW</span>
          </div>
        </aside>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <Stat key={s.label} {...s} />
        ))}
      </div>

      <div className="grid gap-3.5 min-[900px]:grid-cols-[1.4fr_0.75fr]">
        <Card className="overflow-hidden p-0">
          <div className="relative h-[96px] bg-cover bg-center" style={{ backgroundImage: `url(${spotlight.image})` }}>
            <div className="absolute inset-0 bg-gradient-to-b from-transparent to-jbj-deep/30" />
            <Pill tone="gold" className="absolute top-2.5 left-2.5 z-10 bg-jbj-gold/90">{spotlight.statusLabel}</Pill>
          </div>
          <div className="p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Eyebrow>Project spotlight</Eyebrow>
                <h3 className="font-display text-[21px] leading-tight font-semibold">{spotlight.title}</h3>
              </div>
              <div className="text-right">
                <b className="font-display text-[24px] text-jbj-emerald tabular-nums">{Math.round(pct)}%</b>
                <div className="text-[10.5px] text-jbj-muted">funded</div>
              </div>
            </div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-jbj-muted">{spotlight.description}</p>
            <Progress value={pct} className="mt-2.5" />
            <div className="mt-1.5 flex items-baseline justify-between text-[11.5px]">
              <span>
                <b className="text-[13px] text-jbj-emerald">{gbp(spotlight.raised)}</b>{' '}
                <span className="text-jbj-muted">of {gbp(spotlight.target)}</span>
              </span>
              <span className="text-jbj-muted">{gbp(spotlight.target - spotlight.raised)} remaining</span>
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center">
                <Avatar initials="AB" size="xs" tone="bg-jbj-forest text-jbj-ivory" />
                <Avatar initials="SB" size="xs" tone="bg-jbj-gold text-[#3a2613]" className="-ml-1.5" />
                <Avatar initials="MB" size="xs" tone="bg-jbj-terracotta text-white" className="-ml-1.5" />
                <span className="ml-2 text-[11.5px] text-jbj-muted">{spotlight.contributors} contributors</span>
              </div>
              <Link to={`/projects/${spotlight.id}`}>
                <Button variant="primary" size="sm">
                  Contribute <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
                </Button>
              </Link>
            </div>
            <div className="mt-3 flex items-center gap-1.5 border-t border-jbj-charcoal/8 pt-2 text-[11.5px] text-jbj-muted">
              <Sparkles className="h-3 w-3 text-jbj-gold" strokeWidth={1.7} />
              Water flowing at the first point · 24 Nov
            </div>
          </div>
        </Card>

        <div className="grid content-start gap-3">
          <Card className="p-4">
            <CardHead title="Coming up" action={<Link to="/events" className="flex items-center gap-1 text-[12.5px] font-bold text-jbj-emerald">Calendar <span aria-hidden>›</span></Link>} />
            <div className="flex items-start gap-3">
              <div className="flex h-[54px] w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-jbj-emerald text-jbj-ivory">
                <span className="text-[10px] tracking-[0.14em] text-jbj-sand">DEC</span>
                <b className="font-display text-[24px] leading-none">20</b>
              </div>
              <div className="min-w-0">
                <Pill tone="green" className="mb-1">Family gathering</Pill>
                <div className="text-[14px] leading-tight font-bold">Year-end family gathering</div>
                <div className="mt-0.5 text-[11.5px] text-jbj-muted">Mombasa Family Hall · 18:30</div>
              </div>
            </div>
            <div className="my-2.5 h-px bg-jbj-charcoal/10" />
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] text-jbj-muted">3 confirmed · 220 places</span>
              <Link to="/events"><Button variant="secondary" size="sm">RSVP</Button></Link>
            </div>
            <div className="my-2.5 h-px bg-jbj-charcoal/10" />
            <div className="flex items-center justify-between gap-2">
              <div>
                <Pill tone="gold">Open poll</Pill>
                <div className="mt-1 text-[11.5px] font-bold">Next family initiative</div>
              </div>
              <Link to="/community"><Button variant="ghost" size="sm">Vote <ArrowRight className="h-3 w-3" strokeWidth={1.8} /></Button></Link>
            </div>
          </Card>

          <Card className="border-jbj-gold/25 bg-jbj-soft p-4">
            <Eyebrow>Daily reminder</Eyebrow>
            <p className="font-display text-[20px] leading-[1.12] font-medium">
              “The best of you are those who are best to their families.”
            </p>
            <div className="mt-1.5 text-[11.5px] text-jbj-muted">Jami‘ at-Tirmidhi 3895 · hasan sahih</div>
          </Card>
        </div>
      </div>
    </div>
  );
}
