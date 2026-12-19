import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BarChart3, BookOpen, CalendarDays, Check, Folder, Heart, Megaphone, ScrollText, Sparkles, Users } from 'lucide-react';
import { RSVP_STATUSES, apiErrorMessage, type RsvpStatus } from '@jbj/shared';
import { FormAlert, Spinner } from '@jbj/ui';
import { Button, Card, CardHead, Eyebrow, Pill, Progress, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { displayKes, useCurrencies } from '../lib/currencies';
import { eventTile, firstName, formatDate, formatEventTime, nairobiDayKey, nairobiTodayKey } from '../lib/format';
import { toHijriKey } from '../lib/hijri';
import { formatDayShort, greetingForDay, parseDayKey, seasonalReminders, upcomingOccasions } from '../lib/islamic';
import { useCountUp } from '../lib/motion';
import { formatCountdown, nextPrayer, nairobiMinutes, prayerTimesFor, qiblaLabel, PRAYER_METHOD } from '../lib/prayer';
import type { Daily, FamilyEvent, PostPage, ProjectDetail, ProjectSummary } from '../lib/types';

const DAILY_CACHE_KEY = 'jbj.daily.v1';

/** The last verse and hadith fetched today, for an offline reload. Only used when it is still today's. */
function readCachedDaily(): Daily | null {
  try {
    const raw = window.localStorage.getItem(DAILY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Daily;
    return parsed?.verse?.arabic && parsed?.hadith?.arabic ? parsed : null;
  } catch {
    return null;
  }
}

function longDateLabel(dayKey: string) {
  const { year, month, day } = parseDayKey(dayKey);
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day))
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  format,
  sub
}: {
  icon: typeof Heart;
  label: string;
  value: number;
  format: (n: number) => string;
  sub: string;
}) {
  const n = useCountUp(value);
  return (
    <div className="rounded-2xl border border-jbj-charcoal/12 bg-jbj-surface p-3.5 shadow-card">
      <Icon className="float-right h-[17px] w-[17px] text-jbj-emerald opacity-60" strokeWidth={1.7} />
      <div className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">{label}</div>
      <div className="mt-1 font-display text-[28px] leading-none font-semibold tabular-nums">{format(n)}</div>
      <div className="mt-1 text-[11.5px] text-jbj-muted">{sub}</div>
    </div>
  );
}

/* ------------------------------ verse & hadith ------------------------------ */

function DailyHalf({
  icon: Icon,
  eyebrow,
  arabic,
  english,
  meta,
  attribution,
  tone
}: {
  icon: typeof BookOpen;
  eyebrow: string;
  arabic: string;
  english: string;
  meta: string;
  attribution: string;
  tone: 'emerald' | 'gold';
}) {
  const [open, setOpen] = useState(false);
  const long = arabic.length > 280 || english.length > 380;
  return (
    <div className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`grid h-7 w-7 place-items-center rounded-full ${
              tone === 'emerald' ? 'bg-jbj-emerald/8 text-jbj-emerald' : 'bg-jbj-gold/18 text-[#8a5318]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={1.7} />
          </span>
          <span className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">{eyebrow}</span>
        </div>
        <span className="shrink-0 text-[11px] font-bold text-jbj-emerald tabular-nums">{meta}</span>
      </div>

      <p
        dir="rtl"
        lang="ar"
        className={`font-arabic mt-3 text-right text-[23px] leading-[1.95] text-jbj-charcoal sm:text-[25px] ${open ? '' : 'line-clamp-4'}`}
      >
        {arabic}
      </p>
      <p className={`mt-2 text-[13px] leading-relaxed text-[#3d3f37] ${open ? '' : 'line-clamp-4'}`}>{english}</p>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] leading-relaxed text-jbj-muted">{attribution}</span>
        {long ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="shrink-0 cursor-pointer rounded-full border border-jbj-charcoal/12 bg-jbj-soft px-2.5 py-1 text-[11px] font-bold text-jbj-emerald transition hover:border-jbj-bronze/40 focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
          >
            {open ? 'Show less' : 'Read in full'}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function DailyBody({ daily }: { daily: Daily }) {
  return (
    <div className="grid divide-y divide-jbj-charcoal/10 min-[900px]:grid-cols-2 min-[900px]:divide-x min-[900px]:divide-y-0">
      <DailyHalf
        icon={BookOpen}
        eyebrow="Verse of the day"
        tone="emerald"
        meta={daily.verse.reference}
        arabic={daily.verse.arabic}
        english={daily.verse.english}
        attribution={`Sūrah ${daily.verse.surahName} (${daily.verse.surahMeaning}) · ${daily.verse.reference} · ${daily.verse.translation}`}
      />
      <DailyHalf
        icon={ScrollText}
        eyebrow="Hadith of the day"
        tone="gold"
        meta={`No. ${daily.hadith.number}`}
        arabic={daily.hadith.arabic}
        english={daily.hadith.english}
        attribution={`${daily.hadith.reference}${daily.hadith.book ? ` · ${daily.hadith.book}` : ''} · ${daily.hadith.source}`}
      />
    </div>
  );
}

/* ---------------------------------- page ---------------------------------- */

export default function Home() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => new Date());
  const [rsvpError, setRsvpError] = useState<string | null>(null);
  const [pulseError, setPulseError] = useState<string | null>(null);
  const [prayerAnnouncement, setPrayerAnnouncement] = useState('');
  const lastPrayerKey = useRef<string | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // The Jammat's day is the day in Mombasa (East Africa Time), wherever the member is reading from.
  const todayKey = nairobiTodayKey(now);
  const hijri = toHijriKey(todayKey);
  const todayLabel = longDateLabel(todayKey);
  const nextDayKey = useMemo(() => {
    const { year, month, day } = parseDayKey(todayKey);
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
  }, [todayKey]);

  const prayers = useMemo(() => prayerTimesFor(todayKey), [todayKey]);
  const next = nextPrayer(todayKey, nairobiMinutes(now), nextDayKey);
  const sunrise = prayers.find((p) => p.key === 'sunrise');
  const qibla = qiblaLabel();
  const dayGreeting = greetingForDay(todayKey);
  const upcomingIslamic = useMemo(() => upcomingOccasions(todayKey, 3), [todayKey]);
  const reminders = useMemo(() => seasonalReminders(todayKey), [todayKey]);

  const projectsQuery = useQuery({
    queryKey: ['projects'] as const,
    queryFn: async (): Promise<ProjectSummary[]> => (await unwrap(await api.GET('/api/projects'))).projects
  });
  const membersQuery = useQuery({
    queryKey: ['members', 'count'] as const,
    queryFn: async () => unwrap(await api.GET('/api/members', { params: { query: { limit: 1 } } }))
  });
  const eventsQuery = useQuery({
    queryKey: ['events'] as const,
    queryFn: async (): Promise<FamilyEvent[]> => (await unwrap(await api.GET('/api/events'))).events
  });
  const currenciesQuery = useCurrencies();
  const currencies = currenciesQuery.data;
  const dailyQuery = useQuery({
    queryKey: ['daily'] as const,
    queryFn: async (): Promise<Daily> => unwrap(await api.GET('/api/daily')),
    staleTime: 60 * 60_000,
    gcTime: 24 * 60 * 60_000
  });
  useEffect(() => {
    if (!dailyQuery.data) return;
    try {
      window.localStorage.setItem(DAILY_CACHE_KEY, JSON.stringify(dailyQuery.data));
    } catch {
      /* storage full or private mode: the card simply stays online-only */
    }
  }, [dailyQuery.data]);
  const cachedDaily = useMemo(readCachedDaily, []);
  const daily = dailyQuery.data ?? (cachedDaily && cachedDaily.date === todayKey ? cachedDaily : null);

  const projects = projectsQuery.data ?? [];
  const totalRaisedMinor = projects.reduce((sum, p) => sum + p.raisedMinor, 0);
  const activeProjects = projects.filter((p) => p.status === 'FUNDRAISING' || p.status === 'IN_PROGRESS');

  const spotlight =
    [...activeProjects]
      .filter((p) => p.targetMinor > 0)
      .sort((a, b) => b.raisedMinor / b.targetMinor - a.raisedMinor / a.targetMinor)[0] ??
    activeProjects[0] ??
    projects[0];

  const spotlightDetail = useQuery({
    queryKey: ['projects', spotlight?.id] as const,
    queryFn: async (): Promise<ProjectDetail> =>
      unwrap(await api.GET('/api/projects/{id}', { params: { path: { id: spotlight?.id ?? '' } } })),
    enabled: Boolean(spotlight?.id)
  });

  const nowMs = now.getTime();
  const upcomingEvents = [...(eventsQuery.data ?? [])]
    .filter((e) => e.status === 'PUBLISHED' && new Date(e.startsAt).getTime() >= nowMs - 86_400_000)
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  const nextEvent = upcomingEvents[0];

  // Family pulse: the next notice to acknowledge and the poll closing soonest, from the live feed.
  const homeFeedKey = ['community', 'posts', 'home', user?.id ?? 'guest'] as const;
  const feedQuery = useQuery({
    queryKey: homeFeedKey,
    queryFn: async (): Promise<PostPage> =>
      unwrap(await api.GET('/api/community/posts', { params: { query: { filter: 'all', limit: 20 } } })),
    enabled: Boolean(user),
    staleTime: 30_000
  });
  const feedPosts = useMemo(() => feedQuery.data?.posts ?? [], [feedQuery.data]);
  const noticeToRead = feedPosts.find((post) => post.kind === 'ANNOUNCEMENT' && post.canAcknowledge && !post.acknowledged) ?? null;
  const noticesToRead = feedPosts.filter((post) => post.kind === 'ANNOUNCEMENT' && post.canAcknowledge && !post.acknowledged).length;
  const openPolls = useMemo(
    () =>
      feedPosts.filter(
        (post) => post.kind === 'POLL' && post.poll && !post.poll.closed && new Date(post.poll.closesAt).getTime() > now.getTime()
      ),
    [feedPosts, now]
  );
  const nextPoll =
    [...openPolls].sort((a, b) => new Date(a.poll!.closesAt).getTime() - new Date(b.poll!.closesAt).getTime())[0] ?? null;

  const acknowledge = useMutation({
    mutationFn: async (postId: string) =>
      unwrap(await api.POST('/api/community/posts/{id}/acknowledgement', { params: { path: { id: postId } } })),
    onMutate: () => setPulseError(null),
    onSuccess: (result, postId) => {
      queryClient.setQueryData<PostPage>(homeFeedKey, (old) =>
        old
          ? {
              ...old,
              posts: old.posts.map((post) =>
                post.id === postId ? { ...post, acknowledged: result.acknowledged, acknowledgementCount: result.count } : post
              )
            }
          : old
      );
      void queryClient.invalidateQueries({ queryKey: ['community'] });
    },
    onError: (error) => setPulseError(apiErrorMessage(error, 'That acknowledgement could not be saved. Try again.'))
  });

  const rsvp = useMutation({
    mutationFn: async (input: { id: string; status: RsvpStatus }) =>
      unwrap(await api.POST('/api/events/{id}/rsvp', { params: { path: { id: input.id } }, body: { status: input.status } })),
    onSuccess: (updated) => {
      setRsvpError(null);
      queryClient.setQueryData<FamilyEvent[]>(['events'], (old) =>
        old ? old.map((event) => (event.id === updated.id ? updated : event)) : old
      );
    },
    onError: (error) => {
      setRsvpError(apiErrorMessage(error, 'Your RSVP could not be saved. Try again.'));
      void queryClient.invalidateQueries({ queryKey: ['events'] });
    }
  });

  const nextEventKey = `${todayKey}:${next?.key ?? ''}:${next?.tomorrow ? 'tomorrow' : 'today'}`;
  useEffect(() => {
    if (!next) return;
    if (lastPrayerKey.current !== null && lastPrayerKey.current !== nextEventKey) {
      setPrayerAnnouncement(`It is now time for ${next.name} at ${next.time}.`);
    }
    lastPrayerKey.current = nextEventKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextEventKey]);

  const spotlightPct = spotlight && spotlight.targetMinor > 0 ? Math.round((spotlight.raisedMinor / spotlight.targetMinor) * 100) : 0;
  const pct = useCountUp(spotlightPct, { duration: 900, delay: 240 });
  const latestUpdate = spotlightDetail.data?.updates[0];

  const stats = [
    {
      icon: Heart,
      label: 'Confirmed for projects',
      value: totalRaisedMinor,
      format: (n: number) => displayKes(Math.round(n), currencies, { approx: true }),
      sub: currencies && currencies.preferred !== 'KES' ? 'Recorded in KES in the family project ledger' : 'Recorded in the family project ledger'
    },
    {
      icon: Folder,
      label: 'Active projects',
      value: activeProjects.length,
      format: (n: number) => String(Math.round(n)),
      sub: activeProjects.map((p) => p.title.split(' for ')[0]).slice(0, 3).join(' · ') || 'No active projects yet'
    },
    {
      icon: Users,
      label: 'Family members',
      value: membersQuery.data?.total ?? 0,
      format: (n: number) => String(Math.round(n)),
      sub: 'Active members in the directory'
    }
  ];

  const prayerRows = prayers.filter((p) => p.key !== 'sunrise');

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
          <div className="relative flex items-start justify-between gap-3">
            <Eyebrow className="text-jbj-sand">Assalamu Alaikum{user ? `, ${firstName(user.fullName)}` : ''}</Eyebrow>
            {dayGreeting ? (
              <span
                title={dayGreeting.line}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-jbj-gold px-3 py-1 text-[10.5px] font-extrabold tracking-[0.08em] text-[#3a2613] uppercase shadow-sm"
              >
                <Sparkles className="h-3 w-3" strokeWidth={1.8} /> {dayGreeting.headline}
              </span>
            ) : null}
          </div>
          <div className="relative">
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
              <b className="text-jbj-sand">{todayLabel}</b>
              <span>·</span>
              <span>
                {hijri.day} {hijri.monthName} {hijri.year} AH
              </span>
              {dayGreeting ? (
                <>
                  <span className="hidden sm:inline">·</span>
                  <span className="hidden text-jbj-sand/90 sm:inline">{dayGreeting.headline}</span>
                </>
              ) : null}
            </div>
          </div>
        </section>

        <aside className="flex flex-col rounded-[22px] border border-jbj-charcoal/12 bg-jbj-surface p-4 shadow-card">
          <span className="sr-only" role="status" aria-live="polite">
            {prayerAnnouncement}
          </span>
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[12.5px] font-bold text-jbj-emerald">Mombasa, Kenya</div>
              <div className="mt-0.5 text-[11px] text-jbj-muted" title={`${PRAYER_METHOD.name}: Fajr ${PRAYER_METHOD.fajrAngle}°, Isha ${PRAYER_METHOD.ishaAngle}° · ${PRAYER_METHOD.asrLabel}`}>
                {PRAYER_METHOD.name} · EAT
              </div>
            </div>
            <span className="grid h-7 w-7 place-items-center rounded-full border border-jbj-charcoal/10 bg-jbj-surface text-jbj-emerald">
              <CalendarDays className="h-3 w-3" strokeWidth={1.7} />
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 rounded-[14px] bg-jbj-emerald px-3.5 py-3 text-jbj-ivory">
            <div>
              <span className="block text-[10.5px] font-bold tracking-[0.14em] text-jbj-sand uppercase">Next prayer</span>
              <b className="mt-0.5 block font-display text-[26px] leading-none font-semibold">{next?.name ?? 'Fajr'}</b>
              {next ? (
                <span className="mt-1 block text-[11px] text-jbj-ivory/65">
                  {next.tomorrow ? `Tomorrow · ${formatCountdown(next.inMinutes)}` : formatCountdown(next.inMinutes)}
                </span>
              ) : null}
            </div>
            <div className="font-display text-[28px] leading-none font-semibold tabular-nums">{next?.time ?? '—'}</div>
          </div>
          <div className="mt-2 flex flex-1 flex-col justify-center">
            {prayerRows.map((p) => {
              const active = next !== null && !next.tomorrow && next.key === p.key;
              return (
                <div key={p.key} className="flex items-baseline justify-between border-b border-jbj-charcoal/8 py-[7px] last:border-0">
                  <span className={`text-[10.5px] font-bold tracking-[0.12em] uppercase ${active ? 'text-jbj-emerald' : 'text-jbj-muted'}`}>
                    {p.name}
                  </span>
                  <span className={`text-[13px] font-bold tabular-nums ${active ? 'text-jbj-emerald' : 'text-jbj-charcoal'}`}>{p.time}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-jbj-charcoal/10 pt-2.5 text-[11px] text-jbj-muted">
            <span>Sunrise {sunrise?.time ?? '—'}</span>
            <span>Qibla {qibla}</span>
          </div>
        </aside>
      </div>

      {noticeToRead || nextPoll ? (
        <section aria-label="Family pulse" className="grid gap-3 sm:grid-cols-2">
          {noticeToRead ? (
            <Card className="flex flex-col border-jbj-emerald/20 p-4">
              <div className="flex items-center gap-2 text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-emerald uppercase">
                <Megaphone className="h-3.5 w-3.5" strokeWidth={1.8} /> Notice to read
                {noticesToRead > 1 ? <span className="font-semibold text-jbj-muted normal-case">· {noticesToRead} waiting</span> : null}
              </div>
              <p className="mt-1.5 line-clamp-3 max-w-[62ch] font-display text-[20px] leading-[1.18] font-semibold text-jbj-charcoal">
                {noticeToRead.body}
              </p>
              <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2.5">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="min-h-11 px-4"
                  disabled={acknowledge.isPending}
                  onClick={() => acknowledge.mutate(noticeToRead.id)}
                >
                  {acknowledge.isPending ? <Spinner /> : <Check className="h-3.5 w-3.5" strokeWidth={2} />} I’ve read this
                </Button>
                <Link
                  to={`/community?post=${noticeToRead.id}`}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[12px] font-bold text-jbj-emerald transition hover:bg-jbj-emerald/5"
                >
                  Open notice <ArrowRight className="h-3 w-3" strokeWidth={1.9} />
                </Link>
                <span className="text-[11px] text-jbj-muted">
                  {noticeToRead.acknowledgementCount} acknowledged
                </span>
              </div>
            </Card>
          ) : null}

          {nextPoll && nextPoll.poll ? (
            <Card className="flex flex-col border-jbj-gold/30 bg-jbj-soft p-4">
              <div className="flex items-center gap-2 text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">
                <BarChart3 className="h-3.5 w-3.5" strokeWidth={1.8} /> {openPolls.length > 1 ? `Poll closing soon · ${openPolls.length} open` : 'Poll closing soon'}
              </div>
              <p className="mt-1.5 line-clamp-3 max-w-[62ch] font-display text-[20px] leading-[1.18] font-semibold text-jbj-charcoal">
                {nextPoll.body}
              </p>
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-2.5">
                <Link
                  to={`/community?post=${nextPoll.id}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-jbj-emerald px-4 text-[12px] font-bold text-jbj-ivory transition hover:bg-jbj-deep"
                >
                  {nextPoll.poll.voted ? 'See results' : 'Vote now'} <ArrowRight className="h-3 w-3" strokeWidth={1.9} />
                </Link>
                <span className="text-[11.5px] text-jbj-muted">
                  {nextPoll.poll.voted ? 'You voted' : 'Secret ballot'} · closes {formatDate(nextPoll.poll.closesAt)}
                </span>
              </div>
            </Card>
          ) : null}

          {pulseError ? (
            <div className="sm:col-span-2">
              <FormAlert>{pulseError}</FormAlert>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <Stat key={s.label} icon={s.icon} label={s.label} value={s.value} format={s.format} sub={s.sub} />
        ))}
      </div>

      <div className="grid gap-3.5 min-[900px]:grid-cols-[1.4fr_0.75fr]">
        <Card className="overflow-hidden p-0">
          {spotlight ? (
            <>
              <div className="relative h-[96px] bg-jbj-soft bg-cover bg-center" style={{ backgroundImage: `url(${spotlight.imageUrl ?? '/images/heritage.jpg'})` }}>
                <div className="absolute inset-0 bg-gradient-to-b from-transparent to-jbj-deep/30" />
                <Pill tone="gold" className="absolute top-2.5 left-2.5 z-10 bg-jbj-gold/90">
                  {spotlight.status === 'FUNDRAISING' ? 'Fundraising' : spotlight.status === 'IN_PROGRESS' ? 'In progress' : spotlight.status === 'PROPOSED' ? 'Proposed' : 'Project'}
                </Pill>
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
                <Progress value={spotlightPct} className="mt-2.5" />
                <div className="mt-1.5 flex items-baseline justify-between text-[11.5px]">
                  <span>
                    <b className="text-[13px] text-jbj-emerald">{displayKes(spotlight.raisedMinor, currencies, { approx: true })}</b>{' '}
                    <span className="text-jbj-muted">of {displayKes(spotlight.targetMinor, currencies, { approx: true })}</span>
                  </span>
                  <span className="text-jbj-muted">
                    {displayKes(Math.max(0, spotlight.targetMinor - spotlight.raisedMinor), currencies, { approx: true })} remaining
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-3">
                  <span className="text-[11.5px] text-jbj-muted">
                    {spotlight.contributors} contributor{spotlight.contributors === 1 ? '' : 's'} so far
                  </span>
                  <Link to={`/projects/${spotlight.id}`}>
                    <Button variant="primary" size="sm">
                      {spotlight.status === 'COMPLETED' ? 'View project' : 'Contribute'} <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
                    </Button>
                  </Link>
                </div>
                {latestUpdate ? (
                  <div className="mt-3 flex items-center gap-1.5 border-t border-jbj-charcoal/8 pt-2 text-[11.5px] text-jbj-muted">
                    <Sparkles className="h-3 w-3 shrink-0 text-jbj-gold" strokeWidth={1.7} />
                    <span className="truncate">
                      {latestUpdate.title} · {formatDate(latestUpdate.createdAt)}
                    </span>
                  </div>
                ) : null}
              </div>
            </>
          ) : projectsQuery.isError ? (
            <div className="p-5">
              <Eyebrow>Project spotlight</Eyebrow>
              <p className="text-[13px] text-jbj-muted">{apiErrorMessage(projectsQuery.error, 'Projects could not be loaded right now.')}</p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => void projectsQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : (
            <div className="p-5">
              <Eyebrow>Project spotlight</Eyebrow>
              <h3 className="font-display text-[21px] leading-tight font-semibold">{projectsQuery.isPending ? 'Loading projects…' : 'Projects will appear here'}</h3>
              <p className="mt-1 text-[12.5px] leading-relaxed text-jbj-muted">
                The committee will publish family projects here as they are approved.
              </p>
            </div>
          )}
        </Card>

        <div className="grid content-start gap-3">
          <Card className="p-4">
            <CardHead title="Coming up" action={<Link to="/events" className="flex items-center gap-1 text-[12.5px] font-bold text-jbj-emerald">Calendar <span aria-hidden>›</span></Link>} />
            {nextEvent ? (
              <>
                <Link
                  to={`/events?event=${nextEvent.id}&date=${nairobiDayKey(nextEvent.startsAt)}`}
                  className="flex items-start gap-3 rounded-xl transition hover:bg-jbj-soft/60"
                >
                  <div className="flex h-[54px] w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-jbj-emerald text-jbj-ivory">
                    <span className="text-[10px] tracking-[0.14em] text-jbj-sand">{eventTile(nextEvent.startsAt).month}</span>
                    <b className="font-display text-[24px] leading-none">{eventTile(nextEvent.startsAt).day}</b>
                  </div>
                  <div className="min-w-0">
                    <Pill tone="green" className="mb-1">
                      {nextEvent.tag}
                    </Pill>
                    <div className="text-[14px] leading-tight font-bold">{nextEvent.title}</div>
                    <div className="mt-0.5 text-[11.5px] text-jbj-muted">
                      {nextEvent.venue} · {formatEventTime(nextEvent.startsAt, nextEvent.allDay)}
                    </div>
                  </div>
                </Link>
                <div className="my-2.5 h-px bg-jbj-charcoal/10" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] text-jbj-muted">
                    {nextEvent.attending} going
                    {nextEvent.capacity ? ` · ${nextEvent.capacity} places` : ''}
                  </span>
                  <Link
                    to={`/events?event=${nextEvent.id}&date=${nairobiDayKey(nextEvent.startsAt)}`}
                    className="inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-[11.5px] font-bold text-jbj-emerald transition hover:bg-jbj-emerald/5"
                  >
                    Details <ArrowRight className="h-3 w-3" strokeWidth={1.9} />
                  </Link>
                </div>
                <div role="group" aria-label="RSVP for the next gathering" className="mt-2 grid grid-cols-3 gap-1.5">
                  {RSVP_STATUSES.map((status) => {
                    const selected = nextEvent.myRsvp === status;
                    const count = status === 'ATTENDING' ? nextEvent.attending : status === 'MAYBE' ? nextEvent.maybe : nextEvent.unable;
                    return (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={selected}
                        disabled={rsvp.isPending}
                        onClick={() => {
                          if (nextEvent.myRsvp !== status) rsvp.mutate({ id: nextEvent.id, status });
                        }}
                        className={cn(
                          'inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-2 text-[12px] font-bold transition disabled:cursor-wait disabled:opacity-60',
                          selected
                            ? 'border-jbj-emerald bg-jbj-emerald text-jbj-ivory'
                            : 'border-jbj-charcoal/12 bg-jbj-surface text-jbj-charcoal hover:border-jbj-bronze/40 hover:bg-jbj-soft'
                        )}
                      >
                        {rsvp.isPending && rsvp.variables?.id === nextEvent.id && rsvp.variables.status === status ? (
                          <Spinner />
                        ) : (
                          <span className={cn('text-[10.5px] font-extrabold tabular-nums', selected ? 'text-jbj-ivory/70' : 'text-jbj-muted')}>
                            {count}
                          </span>
                        )}
                        {status === 'ATTENDING' ? 'Going' : status === 'MAYBE' ? 'Maybe' : 'Can’t'}
                      </button>
                    );
                  })}
                </div>
                {rsvpError ? (
                  <p className="mt-2 text-[11.5px] leading-relaxed font-semibold text-jbj-terracotta" role="alert">
                    {rsvpError}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-[12.5px] leading-relaxed text-jbj-muted">
                {eventsQuery.isPending ? 'Loading the family calendar…' : 'No upcoming events are published yet. Suggest one from the calendar.'}
              </p>
            )}
          </Card>

          <Card className="p-4">
            <CardHead title="Islamic calendar" action={<Link to="/events" className="flex items-center gap-1 text-[12.5px] font-bold text-jbj-emerald">Calendar <span aria-hidden>›</span></Link>} />
            {reminders.length > 0 ? (
              <div className="mb-2.5 grid gap-2">
                {reminders.map((r) => (
                  <div key={r.id} className="rounded-xl border border-jbj-gold/35 bg-jbj-gold/10 px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#6b5a3f]">
                      <Sparkles className="h-3 w-3 shrink-0" strokeWidth={1.7} /> {r.title}
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#6b5a3f]">{r.detail}</p>
                  </div>
                ))}
              </div>
            ) : null}
            <div>
              {upcomingIslamic.map((o) => (
                <div key={o.id} className="flex items-start justify-between gap-3 border-b border-jbj-charcoal/8 py-2 first:pt-0.5 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <b className="block text-[12.5px]">{o.title}</b>
                    <span className="mt-0.5 block text-[11px] text-jbj-muted">
                      {formatDayShort(o.dateKey)} · {o.hijriLabel}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] font-bold text-jbj-emerald">
                    {o.daysAway === 0 ? 'Today' : o.daysAway === 1 ? 'Tomorrow' : `in ${o.daysAway} days`}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-2.5 border-t border-jbj-charcoal/8 pt-2 text-[10.5px] leading-relaxed text-jbj-muted">
              Expected dates follow the Umm al-Qura calendar; local moon sighting may differ by a day.
            </p>
          </Card>
        </div>
      </div>

      <Card className="overflow-hidden p-0">
        {daily ? (
          <DailyBody key={daily.date} daily={daily} />
        ) : dailyQuery.isPending ? (
          <div className="grid divide-y divide-jbj-charcoal/10 min-[900px]:grid-cols-2 min-[900px]:divide-x min-[900px]:divide-y-0">
            {[0, 1].map((i) => (
              <div key={i} className="space-y-3 p-5" aria-hidden>
                <div className="h-3 w-1/3 animate-pulse rounded-full bg-jbj-soft" />
                <div className="ml-auto h-5 w-4/5 animate-pulse rounded-full bg-jbj-soft" />
                <div className="ml-auto h-5 w-3/5 animate-pulse rounded-full bg-jbj-soft" />
                <div className="h-3 w-full animate-pulse rounded-full bg-jbj-soft" />
                <div className="h-3 w-2/3 animate-pulse rounded-full bg-jbj-soft" />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 p-6 text-center sm:flex-row sm:justify-between sm:text-left">
            <div>
              <div className="text-[13px] font-bold">Verse and hadith of the day could not be loaded</div>
              <p className="mt-0.5 text-[12px] leading-relaxed text-jbj-muted">
                {dailyQuery.isError ? apiErrorMessage(dailyQuery.error, 'Check your connection and try again.') : 'Check your connection and try again.'}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => void dailyQuery.refetch()} disabled={dailyQuery.isFetching}>
              {dailyQuery.isFetching ? <Spinner /> : null} Try again
            </Button>
          </div>
        )}
        <div className="border-t border-jbj-charcoal/8 bg-jbj-soft/60 px-4 py-2 text-center text-[10.5px] leading-relaxed text-jbj-muted">
          The Arabic is the original text; the English is a translation of the meaning. Qur’an: Saheeh International via Quran.com · Hadith:
          Sahih al-Bukhari and Sahih Muslim via sunnah.com.
        </div>
      </Card>
    </div>
  );
}
