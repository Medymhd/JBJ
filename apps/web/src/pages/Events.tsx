import { useMemo, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, Download, Pin, Plus } from 'lucide-react';
import { Button, Card, CardHead, PageHead, Pill, cn } from '../components/ui';
import { events } from '../data/mock';

interface CalDay {
  greg: number;
  hijri: number;
  muted?: boolean;
  hasEvent?: boolean;
}

// Anchored to the handbook's conversion: 12 Dec 2026 = 2 Rajab 1448 AH,
// so 1 Rajab falls on 11 Dec and December's first days sit in Jumada al-Akhirah.
const days: CalDay[] = [
  { greg: 30, hijri: 19, muted: true },
  ...Array.from({ length: 31 }, (_, i) => {
    const greg = i + 1;
    return {
      greg,
      hijri: greg >= 11 ? greg - 10 : greg + 19,
      hasEvent: [5, 12, 19].includes(greg)
    };
  }),
  { greg: 1, hijri: 22, muted: true },
  { greg: 2, hijri: 23, muted: true },
  { greg: 3, hijri: 24, muted: true }
];

// 1 December 2026 is a Tuesday, so this walks the week without a date library.
const WEEKDAYS = ['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday'];
const weekdayOf = (greg: number) => WEEKDAYS[(greg - 1) % 7];

export default function Events() {
  const [selected, setSelected] = useState(20);
  const [rsvps, setRsvps] = useState<Record<string, 'attending' | 'maybe' | 'unable'>>({
    'evt-gathering': 'attending'
  });

  const shown = useMemo(() => events.slice(1), []);
  const selectedDay = days.find((d) => !d.muted && d.greg === selected);

  return (
    <div>
      <PageHead
        eyebrow="Sacred time & family time"
        title="Our"
        italic="calendar"
        sub="Islamic dates, family gatherings and committee meetings — in one place."
        actions={
          <>
            <Button variant="secondary" size="sm"><Download className="h-3 w-3" strokeWidth={1.7} /> Export</Button>
            <Button variant="primary" size="sm"><Plus className="h-3 w-3" strokeWidth={1.8} /> Suggest event</Button>
          </>
        }
      />

      <div className="grid gap-3.5 min-[900px]:grid-cols-[1.3fr_0.7fr]">
        <Card className="flex flex-col p-4">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <div className="text-[10.5px] font-extrabold tracking-[0.16em] text-jbj-bronze uppercase">December 2026</div>
              <div className="mt-1 font-display text-[26px] leading-none font-semibold">
                Rajab 1448 <span className="text-[15px] font-medium tracking-[0.08em] text-jbj-muted">AH</span>
              </div>
            </div>
            <div className="flex gap-1.5">
              <button aria-label="Previous month" className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/10 bg-jbj-surface text-jbj-emerald transition hover:bg-jbj-soft"><ChevronLeft className="h-3.5 w-3.5" /></button>
              <button aria-label="Next month" className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/10 bg-jbj-surface text-jbj-emerald transition hover:bg-jbj-soft"><ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
          </div>
          <div className="grid grid-cols-7">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div
                key={d}
                className={cn(
                  'pb-2 text-center text-[10px] font-bold tracking-[0.14em] uppercase',
                  d === 'Fri' ? 'text-jbj-emerald' : 'text-jbj-bronze/75'
                )}
              >
                {d}
              </div>
            ))}
          </div>
          <div className="grid flex-1 grid-cols-7 grid-rows-5 gap-y-1">
            {days.map((d, i) => {
              const isToday = !d.muted && d.greg === 12;
              const isSelected = !d.muted && d.greg === selected;
              const isFriday = i % 7 === 4;
              return (
                <button
                  key={i}
                  disabled={d.muted}
                  onClick={() => setSelected(d.greg)}
                  aria-pressed={isSelected}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={`December ${d.greg}, Rajab ${d.hijri}`}
                  className={cn(
                    'relative mx-auto flex h-full max-h-[62px] min-h-[46px] w-full max-w-[54px] flex-col items-center justify-center self-center rounded-[11px] text-[10px] leading-none transition',
                    isSelected
                      ? 'bg-jbj-emerald text-jbj-ivory/60 shadow-[0_8px_18px_rgba(23,76,60,0.16)]'
                      : 'text-jbj-muted hover:bg-jbj-bronze/8',
                    isFriday && !isSelected && 'bg-jbj-emerald/[0.035]',
                    d.muted && 'cursor-default opacity-30 hover:bg-transparent'
                  )}
                >
                  <b
                    className={cn(
                      'text-[13px] font-bold tabular-nums',
                      isSelected ? 'text-jbj-ivory' : isToday ? 'text-jbj-emerald' : 'text-jbj-charcoal'
                    )}
                  >
                    {d.greg}
                  </b>
                  <span className={cn('mt-1.5 tabular-nums', isSelected ? 'text-jbj-ivory/55' : 'text-jbj-muted/75')}>{d.hijri}</span>
                  {isToday && !isSelected ? <span className="mt-1 h-[3px] w-[3px] rounded-full bg-jbj-gold" /> : null}
                  {d.hasEvent && !isSelected && !isToday ? <span className="mt-1 h-[3px] w-[3px] rounded-full bg-jbj-gold/80" /> : null}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-jbj-charcoal/10 pt-3.5">
            <div key={selected} className="animate-fade-in min-w-0">
              <div className="text-[10.5px] font-extrabold tracking-[0.16em] text-jbj-bronze uppercase">Selected day</div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="font-display text-[21px] leading-none font-semibold">
                  {weekdayOf(selected)} {selected} December
                </span>
                <span className="text-[11.5px] text-jbj-muted">{selectedDay?.hijri} Rajab 1448</span>
              </div>
              <p className="mt-1.5 text-[12px] text-jbj-muted">
                {selected === 20
                  ? 'Year-end family gathering · 18:30, Mombasa Family Hall'
                  : selectedDay?.hasEvent
                    ? 'A family date is marked here — the committee will post details.'
                    : 'No family events on this date.'}
              </p>
            </div>
            <Button variant="ghost" size="sm" className="shrink-0">
              <CalendarPlus className="h-3 w-3" strokeWidth={1.7} /> Add to my calendar
            </Button>
          </div>
        </Card>

        <aside className="grid content-start gap-3">
          <Card className="overflow-hidden p-0">
            <div className="relative h-[96px] bg-cover bg-center" style={{ backgroundImage: "linear-gradient(180deg, rgba(15,57,45,0.02), rgba(15,57,45,0.5)), url('/images/event-eid.jpg')" }}>
              <Pill tone="gold" className="absolute top-3 left-3 z-10 bg-jbj-gold/90">Next gathering</Pill>
            </div>
            <div className="p-3.5">
              <h3 className="font-display text-[22px] leading-none font-semibold">Year-end family gathering</h3>
              <div className="mt-1 text-[11.5px] text-jbj-muted">Sunday 20 Dec · 18:30 EAT</div>
              <div className="mt-2 flex items-center gap-1.5 text-[11.5px] text-jbj-muted">
                <Pin className="h-3 w-3" strokeWidth={1.7} /> Mombasa Family Hall, Jamnagar House
              </div>
              <div className="mt-2.5 flex items-center justify-between">
                <span className="text-[11.5px] text-jbj-muted">3 confirmed · 220 places</span>
                <Button
                  variant={rsvps['evt-gathering'] ? 'secondary' : 'primary'}
                  size="sm"
                  onClick={() => setRsvps((r) => ({ ...r, 'evt-gathering': r['evt-gathering'] ? 'maybe' : 'attending' }))}
                >
                  {rsvps['evt-gathering'] ? 'Going ✓' : 'RSVP'}
                </Button>
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <CardHead title="Upcoming" action={<span className="text-[12.5px] font-bold text-jbj-emerald">All events ›</span>} />
            <div className="grid">
              {shown.map((e) => (
                <div key={e.id} className="flex items-start gap-2.5 border-b border-jbj-charcoal/8 py-2.5 last:border-0 last:pb-0">
                  <div className="flex h-[42px] w-[38px] shrink-0 flex-col items-center justify-center rounded-[10px] bg-jbj-emerald text-jbj-ivory">
                    <span className="text-[10px] tracking-[0.12em] text-jbj-sand">{e.month}</span>
                    <b className="font-display text-[19px] leading-none">{e.day}</b>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="truncate text-[14px] font-bold">{e.title}</h4>
                    <p className="mt-0.5 truncate text-[11.5px] text-jbj-muted">{e.venue} · {e.time}</p>
                    <Pill tone={e.tagTone} className="mt-1">{e.tag}</Pill>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
