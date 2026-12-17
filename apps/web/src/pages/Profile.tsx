import { Link, useNavigate } from 'react-router-dom';
import { BadgeCheck, CalendarDays, Gift, Home, LogOut, Mail, MapPin, Phone, Shield, Users } from 'lucide-react';
import { ROLE_LABELS, canManageMembers, prettyPhone } from '@jbj/shared';
import { Avatar, Button, Card, Eyebrow } from '../components/ui';
import { useAuth } from '../lib/auth';
import { formatDate } from '../lib/format';

export default function Profile() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  const handleSignOut = async () => {
    await signOut();
    navigate('/signin', { replace: true });
  };

  const rows = [
    { icon: Home, label: 'Household', value: user.household ?? 'Not added yet' },
    { icon: Users, label: 'Branch', value: user.branch?.name ?? 'Not assigned yet' },
    { icon: Shield, label: 'Role', value: ROLE_LABELS[user.role] },
    { icon: Phone, label: 'Phone', value: prettyPhone(user.phone) },
    { icon: Mail, label: 'Email', value: user.email ?? 'Not added' },
    { icon: CalendarDays, label: 'Member since', value: formatDate(user.joinedAt) },
    { icon: BadgeCheck, label: 'Membership', value: user.phoneVerified ? 'Phone verified · Active' : 'Active' }
  ];

  const joinedShort = new Date(user.joinedAt).toLocaleDateString('en-KE', { month: 'short', year: 'numeric' });
  const place = [user.location, user.branch?.name].filter(Boolean).join(', ');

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
          <Avatar
            initials={user.initials}
            tone="bg-jbj-gold text-[#3a2613]"
            size="lg"
            className="border-[3px] border-jbj-ivory shadow-[0_6px_18px_rgba(0,0,0,0.12)]"
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-[30px] leading-none font-semibold">{user.fullName}</h1>
            <p className="mt-1 text-[12.5px] text-jbj-muted">
              {[user.branch?.name, user.household].filter(Boolean).join(' · ') || 'Jamnagar Baloch Jammat'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 pb-1 text-[11.5px] font-extrabold tracking-wide text-jbj-emerald uppercase">
            <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.8} /> Verified member
          </span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 px-1">
        {[
          [joinedShort, 'Joined'],
          [user.branch?.name ?? '—', 'Branch'],
          [ROLE_LABELS[user.role], 'Role']
        ].map(([value, label]) => (
          <div
            key={label}
            className="rounded-xl border border-jbj-charcoal/10 bg-jbj-surface px-2 py-2.5 text-center shadow-[0_12px_30px_rgba(37,40,32,0.06)]"
          >
            <b className="block truncate font-display text-[21px] leading-none font-semibold">{value}</b>
            <span className="mt-1 block text-[10px] font-bold tracking-[0.1em] text-jbj-muted uppercase">{label}</span>
          </div>
        ))}
      </div>

      <Card className="mt-3 p-4">
        <Eyebrow>About</Eyebrow>
        <p className="text-[13px] leading-relaxed text-[#3d3f37]">
          {user.bio?.trim() ||
            'A member of the Jamnagar Baloch Jammat family. This space will grow to hold a short introduction, your household and the work you help with.'}
        </p>
        <div className="my-3 h-px bg-jbj-charcoal/10" />
        <div className="flex items-center gap-2 text-[12px] text-jbj-muted">
          <MapPin className="h-3.5 w-3.5 text-jbj-bronze" strokeWidth={1.7} /> {place || 'Kenya'}
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-[12px] text-jbj-muted">
          <Mail className="h-3.5 w-3.5 text-jbj-bronze" strokeWidth={1.7} />{' '}
          {user.email ?? 'No email on file — the committee can reach you by phone'}
        </div>
      </Card>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" className="flex-1 py-2.5" onClick={() => void handleSignOut()}>
          <LogOut className="h-3.5 w-3.5" strokeWidth={1.7} /> Sign out
        </Button>
        {canManageMembers(user.role) ? (
          <Link
            to="/admin"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-jbj-bronze/30 bg-jbj-surface px-4 py-2.5 text-[14px] font-bold text-jbj-emerald transition hover:bg-jbj-soft"
          >
            <Shield className="h-3.5 w-3.5" strokeWidth={1.7} /> Committee desk
          </Link>
        ) : null}
      </div>

      <div className="mt-4 mb-2 flex items-center justify-between px-1">
        <Eyebrow className="mb-0">My giving</Eyebrow>
      </div>
      <Card className="p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
            <Gift className="h-4 w-4" strokeWidth={1.7} />
          </span>
          <div>
            <div className="font-display text-[19px] leading-none font-semibold">Your giving record will live here</div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-jbj-muted">
              Once the giving ledger is switched on, your contributions, Zakat and receipts will be listed here — visible only
              to you and the treasurer.
            </p>
          </div>
        </div>
      </Card>
      <p className="mt-2 text-center text-[11px] text-jbj-muted">Your giving is private. Only you and the treasurer can see the detail.</p>

      <Card className="mt-3 p-4">
        <Eyebrow>Family &amp; membership</Eyebrow>
        <div>
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <div key={row.label} className="flex items-center gap-2 border-b border-jbj-charcoal/8 py-2 text-[12.5px] last:border-0">
                <Icon className="h-3.5 w-3.5 shrink-0 text-jbj-emerald" strokeWidth={1.7} />
                <span className="flex-1">{row.label}</span>
                <span className="text-right text-[11.5px] text-jbj-muted">{row.value}</span>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
