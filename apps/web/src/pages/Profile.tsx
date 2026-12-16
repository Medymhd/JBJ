import { BadgeCheck, Home, Mail, MapPin, MessageCircle, Share2, Shield, Users } from 'lucide-react';
import { Avatar, Button, Card, Eyebrow } from '../components/ui';
import { currentMember } from '../data/mock';

const rows = [
  { icon: Home, label: 'Household', value: currentMember.household },
  { icon: Users, label: 'Household branch', value: currentMember.branch },
  { icon: Shield, label: 'Committee role', value: currentMember.committeeRole },
  { icon: BadgeCheck, label: 'Membership', value: 'Verified · active' }
];

export default function Profile() {
  return (
    <div className="mx-auto max-w-[720px]">
      <div
        className="relative h-[150px] overflow-hidden rounded-[20px] bg-cover bg-center"
        style={{ backgroundImage: "url('/images/heritage.jpg')" }}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-jbj-deep/45" />
      </div>

      <div className="relative z-10 px-4">
        <div className="-mt-9">
          <Avatar initials={currentMember.initials} tone="bg-jbj-gold text-[#3a2613]" size="lg" className="border-[3px] border-jbj-ivory shadow-[0_6px_18px_rgba(0,0,0,0.12)]" />
        </div>
        <div className="mt-2.5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-[30px] leading-none font-semibold">{currentMember.name}</h1>
            <p className="mt-1 text-[12.5px] text-jbj-muted">
              {currentMember.branch} · {currentMember.household}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 pb-1 text-[11.5px] font-extrabold tracking-wide text-jbj-emerald uppercase">
            <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.8} /> Verified member
          </span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 px-1">
        {[
          ['£1,240', 'Given'],
          ['4', 'Projects'],
          ['6', 'Events']
        ].map(([v, l]) => (
          <div key={l} className="rounded-xl border border-jbj-charcoal/10 bg-jbj-surface px-2 py-2.5 text-center shadow-[0_12px_30px_rgba(37,40,32,0.06)]">
            <b className="block font-display text-[21px] leading-none font-semibold">{v}</b>
            <span className="mt-1 block text-[10px] font-bold tracking-[0.1em] text-jbj-muted uppercase">{l}</span>
          </div>
        ))}
      </div>

      <Card className="mt-3 p-4">
        <Eyebrow>About</Eyebrow>
        <p className="text-[13px] leading-relaxed text-[#3d3f37]">
          Teacher at the coastal madrasa. I help with the youth programme and the annual school kit appeal. Based in {currentMember.branch}, originally from {currentMember.household}.
        </p>
        <div className="my-3 h-px bg-jbj-charcoal/10" />
        <div className="flex items-center gap-2 text-[12px] text-jbj-muted">
          <MapPin className="h-3.5 w-3.5 text-jbj-bronze" strokeWidth={1.7} /> {currentMember.branch}, Kenya
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-[12px] text-jbj-muted">
          <Mail className="h-3.5 w-3.5 text-jbj-bronze" strokeWidth={1.7} /> Contact details shared with the committee only
        </div>
      </Card>

      <div className="mt-3 flex gap-2">
        <Button variant="primary" className="flex-1 py-2.5">
          <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.7} /> Message
        </Button>
        <Button variant="secondary" className="flex-1 py-2.5">
          Share profile <Share2 className="h-3 w-3" strokeWidth={1.7} />
        </Button>
      </div>

      <div className="mt-4 mb-2 flex items-center justify-between px-1">
        <Eyebrow className="mb-0">My giving</Eyebrow>
        <span className="text-[11.5px] font-bold text-jbj-emerald">History ›</span>
      </div>
      <Card className="p-4">
        {[
          ['Clean Water for Mtwapa', 'Project contribution · 12 Nov', '£50', 'bg-jbj-emerald text-jbj-ivory'],
          ['Family welfare', 'Sadaqah · 4 Nov', '£25', 'bg-jbj-gold text-[#3a2613]']
        ].map(([t, s, v, tone], i) => (
          <div key={t} className={i === 0 ? 'flex items-center gap-2.5 border-b border-jbj-charcoal/8 pb-2.5' : 'flex items-center gap-2.5 pt-2.5'}>
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full font-display text-[14px] font-bold ${tone}`}>£</span>
            <div className="flex-1">
              <div className="text-[12.5px] font-bold">{t}</div>
              <div className="text-[10.5px] text-jbj-muted">{s}</div>
            </div>
            <b className="text-[14px] text-jbj-emerald">{v}</b>
          </div>
        ))}
      </Card>
      <p className="mt-2 text-center text-[11px] text-jbj-muted">Your giving is private. Only you and the treasurer can see the detail.</p>

      <Card className="mt-3 p-4">
        <Eyebrow>Family &amp; roles</Eyebrow>
        <div>
          {rows.map((r) => {
            const Icon = r.icon;
            return (
              <div key={r.label} className="flex items-center gap-2 border-b border-jbj-charcoal/8 py-2 text-[12.5px] last:border-0">
                <Icon className="h-3.5 w-3.5 text-jbj-emerald" strokeWidth={1.7} />
                <span className="flex-1">{r.label}</span>
                <span className="text-[11.5px] text-jbj-muted">{r.value}</span>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
