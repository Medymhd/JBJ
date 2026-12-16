import { useState } from 'react';
import { Bell, CalendarDays, ChartColumn, FolderOpen, Gift, Heart, Megaphone, Sparkles } from 'lucide-react';
import { Button, Card, PageHead, cn } from '../components/ui';
import { notifications as initial } from '../data/mock';

const icons: Record<string, typeof Bell> = {
  spark: Sparkles,
  calendar: CalendarDays,
  chart: ChartColumn,
  heart: Heart,
  folder: FolderOpen,
  megaphone: Megaphone,
  gift: Gift
};

const tones: Record<string, string> = {
  membership: 'bg-jbj-emerald/10 text-jbj-emerald',
  events: 'bg-jbj-gold/15 text-[#8a5318]',
  polls: 'bg-jbj-forest/10 text-jbj-forest',
  finance: 'bg-jbj-terracotta/10 text-jbj-terracotta',
  projects: 'bg-jbj-emerald/10 text-jbj-emerald',
  announcements: 'bg-jbj-bronze/12 text-jbj-bronze',
  family: 'bg-jbj-gold/15 text-[#8a5318]'
};

export default function Notifications() {
  const [items, setItems] = useState(initial);
  const unread = items.filter((n) => n.unread).length;

  return (
    <div>
      <PageHead
        eyebrow={`${unread} unread`}
        title="Everything the Jammat"
        italic="shared with you"
        sub="Welcome to JBJ. Together, we strengthen our family, support our community and build a lasting legacy."
        actions={
          <Button variant="secondary" size="sm" onClick={() => setItems((xs) => xs.map((x) => ({ ...x, unread: false })))}>
            Mark all read
          </Button>
        }
      />

      <Card className="overflow-hidden p-0">
        {items.map((n, i) => {
          const Icon = icons[n.icon] ?? Bell;
          return (
            <button
              key={n.id}
              onClick={() => setItems((xs) => xs.map((x) => (x.id === n.id ? { ...x, unread: false } : x)))}
              className={cn(
                'flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition hover:bg-jbj-soft',
                i < items.length - 1 && 'border-b border-jbj-charcoal/8'
              )}
            >
              <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', tones[n.kind] ?? tones.family)}>
                <Icon className="h-4 w-4" strokeWidth={1.7} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <b className="truncate text-[14px]">{n.title}</b>
                  {n.unread ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-jbj-terracotta" aria-label="Unread" /> : null}
                </span>
                <span className="mt-0.5 block text-[12px] leading-relaxed text-jbj-muted">{n.body}</span>
                <span className="mt-1 block text-[10.5px] text-jbj-muted/80">{n.time}</span>
              </span>
            </button>
          );
        })}
      </Card>

      <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-jbj-gold/30 bg-jbj-gold/8 px-4 py-3">
        <Bell className="mt-px h-4 w-4 shrink-0 text-jbj-bronze" strokeWidth={1.7} />
        <p className="text-[12px] leading-relaxed text-[#6b5a3f]">
          In-app notifications are delivered to this centre. Browser push is not enabled in this deployment; your preferences still control which categories appear here.
        </p>
      </div>
    </div>
  );
}
