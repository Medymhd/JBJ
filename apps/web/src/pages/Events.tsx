import { useMemo, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, Download, Pin, Plus } from 'lucide-react';
import { Button, Card, CardHead, PageHead, Pill, cn } from '../components/ui';
import { events } from '../data/mock';

const GREG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const HIJRI_MONTHS = ['Muharram', 'Safar', "Rabi' al-Awwal", "Rabi' al-Thani", 'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab', "Sha'ban", 'Ramadan', 'Shawwal', "Dhu al-Qa'dah", 'Dhu al-Hijjah'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Tabular Islamic calendar, anchored so 12 Dec 2026 = 2 Rajab 1448 AH.
function gregorianToJD(year: number, month: number, day: number) {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5;
}

function hijriToJD(year: number, month: number, day: number) {
  return day + Math.ceil(29.5 * (month - 1)) + (year - 1) * 354 + Math.floor((3 + 11 * year) / 30) + 1948439.5 - 1;
}

function toHijri(date: Date) {
  const jd = Math.floor(gregorianToJD(date.getFullYear(), date.getMonth() + 1, date.getDate())) + 0.5;
  const year = Math.floor((30 * (jd - 1948439.5) + 10646) / 10631);
  const month = Math.min(12, Math.ceil((jd - (29 + hijriToJD(year, 1, 1))) / 29.5) + 1);
  const day = jd - hijriToJD(year, month, 1) + 1;
  return { year, month, day };
}

const keyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

// Mock calendar anchors for December 2026. Events are only seeded in this month.
const TODAY_KEY = '2026-11-12';
const GATHERING_KEY = '2026-11-20';
const EVENT_KEYS = new Set(['2026-11-5', TODAY_KEY, '2026-11-19']);

interface CalCell {
  key: string;
  date: Date;
  greg: number;
  hijri: number;
  hijriMonth: string;
  hijriYear: number;
  muted: boolean;
  hasEvent: boolean;
  isToday: boolean;
}

function buildMonth(year: number, month: number) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const rows = Math.ceil((offset + daysInMonth) / 7);
  const cells: CalCell[] = [];

  for (let i = 0; i < rows * 7; i++) {
    const date = new Date(year, month, i - offset + 1);
    const key = keyOf(date);
    const h = toHijri(date);
    cells.push({
      key,
      date,
      greg: date.getDate(),
      hijri: h.day,
      hijriMonth: HIJRI_MONTHS[h.month - 1],
      hijriYear: h.year,
      muted: date.getMonth() !== month,
      hasEvent: EVENT_KEYS.has(key),
      isToday: key === TODAY_KEY
    });
  }

  const mid = toHijri(new Date(year, month, 15));
  return {
    cells,
    rows,
    hijriName: HIJRI_MONTHS[mid.month - 1],
    hijriYear: mid.year
  };
}

export default function Events() {
  const [view, setView] = useState({ year: 2026, month: 11 });
  const [dir, setDir] = useState<'forward' | 'back'>('forward');
  const [selected, setSelected] = useState<string | null>(GATHERING_KEY);
  const [rsvps, setRsvps] = useState<Record<string, 'attending' | 'maybe' | 'unable'>>({
    'evt-gathering': 'attending'
  });

  const shown = useMemo(() => events.slice(1), []);
  const month = useMemo(() => buildMonth(view.year, view.month), [view]);
  const selectedCell = selected ? month.cells.find((c) => c.key === selected && !c.muted) : undefined;

  const shiftMonth = (delta: number) => {
    setDir(delta > 0 ? 'forward' : 'back');
    setSelected(null);
    setView((v) => {
      const d = new Date(v.year, v.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const detailCopy = !selectedCell
    ? 'Select a day to see what is on.'
    : selectedCell.key === GATHERING_KEY
      ? 'Year-end family gathering · 18:30, Mombasa Family Hall'
      : selectedCell.hasEvent
        ? 'A family date is marked here — the committee will post details.'
        : 'No family events on this date.';

  const viewKey = `${view.year}-${view.month}`;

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
              <div key={`${viewKey}-g`} className="animate-fade-in text-[10.5px] font-extrabold tracking-[0.16em] text-jbj-bronze uppercase">
                {GREG_MONTHS[view.month]} {view.year}
              </div>
              <div key={`${viewKey}-h`} className="animate-fade-in mt-1 font-display text-[26px] leading-none font-semibold">
                {month.hijriName} {month.hijriYear} <span className="text-[15px] font-medium tracking-[0.08em] text-jbj-muted">AH</span>
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                aria-label="Previous month"
                onClick={() => shiftMonth(-1)}
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/10 bg-jbj-surface text-jbj-emerald transition hover:bg-jbj-soft"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                aria-label="Next month"
                onClick={() => shiftMonth(1)}
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/10 bg-jbj-surface text-jbj-emerald transition hover:bg-jbj-soft"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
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
          <div
            key={viewKey}
            className={cn(
              'grid flex-1 grid-cols-7 gap-y-1',
              dir === 'forward' ? 'animate-step-forward' : 'animate-step-back'
            )}
            style={{ gridTemplateRows: `repeat(${month.rows}, minmax(0, 1fr))` }}
          >
            {month.cells.map((d) => {
              const isSelected = selected === d.key;
              const isFriday = d.date.getDay() === 5;
              return (
                <button
                  key={d.key}
                  disabled={d.muted}
                  onClick={() => setSelected(d.key)}
                  aria-pressed={isSelected}
                  aria-current={d.isToday ? 'date' : undefined}
                  aria-label={`${GREG_MONTHS[view.month]} ${d.greg}, ${d.hijriMonth} ${d.hijri}`}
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
                      isSelected ? 'text-jbj-ivory' : d.isToday ? 'text-jbj-emerald' : 'text-jbj-charcoal'
                    )}
                  >
                    {d.greg}
                  </b>
                  <span className={cn('mt-1.5 tabular-nums', isSelected ? 'text-jbj-ivory/55' : 'text-jbj-muted/75')}>{d.hijri}</span>
                  {d.isToday && !isSelected ? <span className="mt-1 h-[3px] w-[3px] rounded-full bg-jbj-gold" /> : null}
                  {d.hasEvent && !isSelected && !d.isToday ? <span className="mt-1 h-[3px] w-[3px] rounded-full bg-jbj-gold/80" /> : null}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-jbj-charcoal/10 pt-3.5">
            <div key={selected ?? 'none'} className="animate-fade-in min-w-0">
              <div className="text-[10.5px] font-extrabold tracking-[0.16em] text-jbj-bronze uppercase">Selected day</div>
              {selectedCell ? (
                <>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span className="font-display text-[21px] leading-none font-semibold">
                      {WEEKDAYS[selectedCell.date.getDay()]} {selectedCell.greg} {GREG_MONTHS[view.month]}
                    </span>
                    <span className="text-[11.5px] text-jbj-muted">
                      {selectedCell.hijri} {selectedCell.hijriMonth} {selectedCell.hijriYear} AH
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] text-jbj-muted">{detailCopy}</p>
                </>
              ) : (
                <p className="mt-1.5 text-[12px] text-jbj-muted">{detailCopy}</p>
              )}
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
