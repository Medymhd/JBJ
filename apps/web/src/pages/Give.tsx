import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Eye, Heart, Landmark, Lock, X } from 'lucide-react';
import { Button, Card, CardHead, Chip, Eyebrow, Pill, cn } from '../components/ui';
import { causes, gbp, projects } from '../data/mock';

type Fund = 'zakat' | 'sadaqah' | 'project';

const SILVER_PER_GRAM = 1.09;
const NISAB_GRAMS = 612.36;
const SILVER_NISAB = SILVER_PER_GRAM * NISAB_GRAMS;
const GOLD_NISAB = 9000 * 1.09;

const fields = [
  { key: 'cash', label: 'Cash in hand', hint: 'Notes and coins you hold' },
  { key: 'bank', label: 'Bank balances', hint: 'Current and savings accounts' },
  { key: 'gold', label: 'Gold value', hint: 'Market value of gold you own' },
  { key: 'silver', label: 'Silver value', hint: 'Market value of silver you own' },
  { key: 'investments', label: 'Investments', hint: 'Shares, funds and crypto at market value' },
  { key: 'business', label: 'Business assets', hint: 'Stock and trade assets held for sale' },
  { key: 'owed', label: 'Money owed to you', hint: 'Loans you expect to be repaid' },
  { key: 'liabilities', label: 'Deductible liabilities', hint: 'Debts and obligations due now' }
] as const;

type FieldKey = (typeof fields)[number]['key'];

function parseAmount(v: string) {
  const n = Number(v.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function GiftSeal() {
  return (
    <div className="relative grid h-16 w-16 place-items-center">
      <span aria-hidden className="animate-seal-ring absolute inset-0 rounded-full border border-jbj-emerald/40" />
      <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className="relative h-16 w-16">
        <circle cx="32" cy="32" r="29.5" stroke="currentColor" strokeWidth="1.4" className="text-jbj-emerald/15" />
        <circle
          cx="32"
          cy="32"
          r="29.5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray="186"
          transform="rotate(-90 32 32)"
          className="animate-ring-draw text-jbj-emerald"
        />
        <path
          d="M20.5 33.5l7.8 7.8 15.6-16.6"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="40"
          style={{ animationDelay: '250ms' }}
          className="animate-check-draw text-jbj-emerald"
        />
      </svg>
    </div>
  );
}

export default function Give() {
  const [params] = useSearchParams();
  const [fund, setFund] = useState<Fund>('zakat');
  const [values, setValues] = useState<Record<FieldKey, string>>({
    cash: '1000',
    bank: '5000',
    gold: '',
    silver: '',
    investments: '',
    business: '2000',
    owed: '',
    liabilities: '1000'
  });
  const [basis, setBasis] = useState<'silver' | 'gold'>('silver');
  const [amount, setAmount] = useState('175');
  const [causeId, setCauseId] = useState(causes[0].id);
  const [projectId, setProjectId] = useState(params.get('project') ?? projects[0].id);
  const [frequency, setFrequency] = useState('One-off gift');
  const [method, setMethod] = useState<'M-Pesa' | 'Card' | 'Bank'>('M-Pesa');
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [dir, setDir] = useState<'forward' | 'back'>('forward');
  const [closing, setClosing] = useState(false);
  const [reference, setReference] = useState('');

  const calc = useMemo(() => {
    const assets =
      parseAmount(values.cash) +
      parseAmount(values.bank) +
      parseAmount(values.gold) +
      parseAmount(values.silver) +
      parseAmount(values.investments) +
      parseAmount(values.business) +
      parseAmount(values.owed);
    const liabilities = parseAmount(values.liabilities);
    const net = Math.max(0, assets - liabilities);
    const nisab = basis === 'silver' ? SILVER_NISAB : GOLD_NISAB;
    return { assets, liabilities, net, nisab, payable: net >= nisab ? net * 0.025 : 0, reached: net >= nisab };
  }, [values, basis]);

  const fundLabel = fund === 'zakat' ? 'Zakat — separate fund' : fund === 'sadaqah' ? 'Sadaqah' : 'Project donation';
  const destination =
    fund === 'project'
      ? (projects.find((p) => p.id === projectId)?.title ?? 'Project')
      : fund === 'sadaqah'
        ? (causes.find((c) => c.id === causeId)?.name ?? 'Sadaqah')
        : 'Family Zakat fund';

  const numericAmount = parseAmount(amount);
  const canReview = numericAmount >= 1;

  const openReview = () => {
    if (!canReview) return;
    setDir('forward');
    setClosing(false);
    setStep(1);
    setReference(`JBJ-${fund.toUpperCase()}-${Math.floor(100000 + Math.random() * 900000)}`);
  };

  const goBack = () => {
    if (closing) return;
    setDir('back');
    setClosing(true);
    window.setTimeout(() => {
      setClosing(false);
      setStep(0);
    }, 180);
  };

  const confirm = () => {
    setDir('forward');
    setStep(2);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Third pillar of Islam</Eyebrow>
          <h1 className="font-display text-[37px] leading-[0.95] font-semibold sm:text-[42px]">
            Give with <em className="text-jbj-emerald italic">intention</em>
          </h1>
          <p className="mt-1.5 max-w-[500px] text-[14px] leading-relaxed text-jbj-muted">
            Calculate your Zakat, give Sadaqah, or support a family project. Every fund stays separate.
          </p>
        </div>
        <div className="flex gap-1.5">
          <Chip active={fund === 'zakat'} onClick={() => { setFund('zakat'); setStep(0); }}>Zakat</Chip>
          <Chip active={fund === 'sadaqah'} onClick={() => { setFund('sadaqah'); setStep(0); }}>Sadaqah</Chip>
          <Chip active={fund === 'project'} onClick={() => { setFund('project'); setStep(0); }}>Projects</Chip>
        </div>
      </div>

      <div className="grid items-start gap-3.5 min-[900px]:grid-cols-[1.45fr_0.75fr]">
        <div className="grid gap-3">
          {fund === 'zakat' ? (
            <Card className="p-4">
              <CardHead
                title="Your zakatable wealth"
                action={<Pill tone="green">{basis === 'silver' ? 'Silver' : 'Gold'} nisab · £{calc.nisab.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Pill>}
              />
              <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2">
                {fields.map((f) => (
                  <label key={f.key} className="block">
                    <span className="mb-1 block text-[10px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">{f.label}</span>
                    <span className="flex items-center gap-1.5 rounded-[10px] border border-jbj-charcoal/12 bg-jbj-soft px-2.5 py-2 focus-within:ring-2 focus-within:ring-jbj-gold/50">
                      <span className="text-[12.5px] text-jbj-muted">£</span>
                      <input
                        value={values[f.key]}
                        onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                        inputMode="decimal"
                        placeholder="0"
                        aria-label={f.label}
                        className="w-full bg-transparent text-[13px] font-semibold outline-none placeholder:text-jbj-muted"
                      />
                    </span>
                    <span className="mt-1 block text-[11.5px] text-jbj-muted">{f.hint}</span>
                  </label>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] text-jbj-muted">Live nisab from silver · £1.09/g · 612.36 g · 12 Dec 2026</span>
                <Button variant="ghost" size="sm" onClick={() => setValues({ cash: '', bank: '', gold: '', silver: '', investments: '', business: '', owed: '', liabilities: '' })}>
                  Reset calculator
                </Button>
              </div>
            </Card>
          ) : fund === 'sadaqah' ? (
            <Card className="p-4">
              <CardHead title="Choose a cause" action={<Pill tone="gold">Voluntary charity</Pill>} />
              <div className="grid gap-2 sm:grid-cols-2">
                {causes.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCauseId(c.id)}
                    aria-pressed={causeId === c.id}
                    className={cn(
                      'cursor-pointer rounded-[14px] border p-3 text-left transition',
                      causeId === c.id
                        ? 'border-jbj-emerald bg-jbj-emerald/5 ring-1 ring-jbj-emerald/30'
                        : 'border-jbj-charcoal/12 bg-jbj-soft hover:border-jbj-bronze/40'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <b className="text-[14px]">{c.name}</b>
                      <span className="text-[11.5px] font-bold text-jbj-emerald">{gbp(c.raised)}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-jbj-muted">{c.description}</p>
                  </button>
                ))}
              </div>
            </Card>
          ) : (
            <Card className="p-4">
              <CardHead title="Choose a project" action={<Pill tone="green">Fundraising</Pill>} />
              <div className="grid gap-2">
                {projects.filter((p) => p.status !== 'completed').map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setProjectId(p.id)}
                    aria-pressed={projectId === p.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-[14px] border p-2.5 text-left transition',
                      projectId === p.id
                        ? 'border-jbj-emerald bg-jbj-emerald/5 ring-1 ring-jbj-emerald/30'
                        : 'border-jbj-charcoal/12 bg-jbj-soft hover:border-jbj-bronze/40'
                    )}
                  >
                    <span className="h-11 w-14 shrink-0 rounded-lg bg-cover bg-center" style={{ backgroundImage: `url(${p.image})` }} />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[14px]">{p.title}</b>
                      <span className="block text-[11px] text-jbj-muted">
                        {gbp(p.raised)} of {gbp(p.target)} · {p.target ? Math.round((p.raised / p.target) * 100) : 0}% funded
                      </span>
                    </span>
                    {projectId === p.id ? <Check className="h-4 w-4 shrink-0 text-jbj-emerald" strokeWidth={2} /> : null}
                  </button>
                ))}
              </div>
            </Card>
          )}

          <section className="relative overflow-hidden rounded-[20px] bg-gradient-to-br from-jbj-deep via-jbj-emerald to-jbj-forest p-5 text-jbj-ivory">
            <div className="relative">
              <div className="text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-sand uppercase">Your estimate</div>
              <div className="mt-1 font-display text-[48px] leading-[0.9] font-semibold">
                {fund === 'zakat' ? gbp(Math.round(calc.payable)) : gbp(Math.round(numericAmount))}
              </div>
              <p className="mt-1 text-[12.5px] text-jbj-ivory/70">
                {fund === 'zakat'
                  ? calc.reached
                    ? `2.5% of ${gbp(calc.net)} net zakatable wealth · nisab reached`
                    : `Below nisab — ${gbp(Math.max(0, Math.round(calc.nisab - calc.net)))} more to reach the threshold`
                  : `${destination} · ${frequency}`}
              </p>
              {fund === 'zakat' ? (
                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5">
                  {[
                    ['Assets', gbp(calc.assets)],
                    ['Liabilities', `− ${gbp(calc.liabilities)}`],
                    ['Net wealth', gbp(calc.net)]
                  ].map(([k, v]) => (
                    <div key={k}>
                      <div className="text-[10px] tracking-[0.12em] text-jbj-ivory/45 uppercase">{k}</div>
                      <b className="text-[14px] text-jbj-sand">{v}</b>
                    </div>
                  ))}
                  <div className="ml-auto flex gap-1.5">
                    <button onClick={() => setBasis('silver')} className={cn('cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-extrabold tracking-wide uppercase transition', basis === 'silver' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-ivory/10 text-jbj-ivory/70 hover:bg-jbj-ivory/20')}>Silver nisab</button>
                    <button onClick={() => setBasis('gold')} className={cn('cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-extrabold tracking-wide uppercase transition', basis === 'gold' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-ivory/10 text-jbj-ivory/70 hover:bg-jbj-ivory/20')}>Gold nisab</button>
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        </div>

        <aside className="grid content-start gap-3">
          <Card className="p-4">
            <CardHead title={fund === 'zakat' ? 'Pay Zakat now' : fund === 'sadaqah' ? 'Give Sadaqah' : 'Contribute'} action={<Pill tone="green">Secure</Pill>} />
            <label className="block">
              <span className="mb-1 block text-[10px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">Amount (GBP)</span>
              <span className="flex items-center gap-1.5 rounded-[10px] border border-jbj-charcoal/12 bg-jbj-soft px-3 py-2.5 focus-within:ring-2 focus-within:ring-jbj-gold/50">
                <span className="text-jbj-muted">£</span>
                <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-label="Amount in pounds" className="w-full bg-transparent text-[15px] font-bold outline-none" />
              </span>
            </label>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {[25, 50, 100, 250].map((a) => (
                <button
                  key={a}
                  onClick={() => setAmount(String(a))}
                  className={cn(
                    'cursor-pointer rounded-lg border px-1 py-1.5 text-[12.5px] font-bold transition',
                    numericAmount === a ? 'border-jbj-emerald bg-jbj-emerald text-jbj-ivory' : 'border-jbj-charcoal/12 bg-jbj-soft text-jbj-emerald hover:border-jbj-bronze/40'
                  )}
                >
                  £{a}
                </button>
              ))}
            </div>

            <label className="mt-3 block">
              <span className="mb-1 block text-[10px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">Frequency</span>
              <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className="w-full cursor-pointer rounded-[10px] border border-jbj-charcoal/12 bg-jbj-soft px-2.5 py-2.5 text-[14px] font-semibold outline-none focus:ring-2 focus:ring-jbj-gold/50">
                <option>One-off gift</option>
                <option>Weekly</option>
                <option>Monthly</option>
              </select>
            </label>

            <div className="mt-3">
              <div className="mb-1 text-[10px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">Pay with</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['M-Pesa', 'Card', 'Bank'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMethod(m)}
                    aria-pressed={method === m}
                    className={cn(
                      'cursor-pointer rounded-[10px] border px-2 py-2 text-[11.5px] font-bold transition',
                      method === m ? 'border-jbj-emerald bg-jbj-emerald/5 text-jbj-emerald ring-1 ring-jbj-emerald/30' : 'border-jbj-charcoal/12 bg-jbj-soft hover:border-jbj-bronze/40'
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-jbj-muted">
                {method === 'M-Pesa' && 'STK push to your phone. You will confirm with your PIN.'}
                {method === 'Card' && 'Visa / Mastercard via secure checkout. Card details never touch JBJ.'}
                {method === 'Bank' && 'Paybill, till and bank details shown on the next step for manual transfer.'}
              </p>
            </div>

            <Button variant="primary" className="mt-3 w-full py-3" disabled={!canReview} onClick={openReview}>
              {fund === 'zakat' ? `Pay ${gbp(Math.round(numericAmount))}` : `Give ${gbp(Math.round(numericAmount))}`} <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
            </Button>
            {!canReview ? <p className="mt-1.5 text-center text-[11px] text-jbj-terracotta">Minimum gift is £1.</p> : null}
            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-jbj-muted">
              <Lock className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> Receipt by email · Zakat kept in a separate fund
            </div>
          </Card>

          <Card className="p-4">
            <CardHead title="How it is used" />
            <p className="text-[12px] leading-relaxed text-[#3d3f37]">
              {fund === 'zakat'
                ? 'Zakat is distributed only to the eight categories named in the Qur’an. It is never used for project costs or administration.'
                : 'Every gift is recorded against its destination with a receipt. Only you and the treasurer can see the detail.'}
            </p>
            <div className="mt-2.5 grid gap-1.5 text-[11.5px] text-jbj-muted">
              <span className="flex items-center gap-1.5"><Eye className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> Visible only to you and the treasurer</span>
              <span className="flex items-center gap-1.5"><Heart className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> No public amounts, no leaderboards</span>
              <span className="flex items-center gap-1.5"><Landmark className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> Manual Paybill/Till/bank mode available at v1</span>
            </div>
          </Card>

          <Card className="border-jbj-gold/25 bg-jbj-soft p-4">
            <Eyebrow>A quiet habit</Eyebrow>
            <p className="font-display text-[19px] leading-[1.15] font-medium">“Charity does not decrease wealth.”</p>
            <div className="mt-1.5 text-[11.5px] text-jbj-muted">Sahih Muslim 2588</div>
          </Card>
        </aside>
      </div>

      {step > 0 ? (
        <div className={cn('fixed inset-0 z-50 grid place-items-center bg-jbj-deep/45 p-4 backdrop-blur-[2px]', closing && 'animate-fade-out')} role="dialog" aria-modal="true" aria-label="Review contribution">
          <div className={cn('animate-sheet-up w-full max-w-[420px] rounded-[20px] border border-jbj-charcoal/12 bg-jbj-surface p-5 shadow-[0_24px_60px_rgba(15,57,45,0.25)]', closing && 'animate-sheet-down')}>
            <div className="flex items-start justify-between">
              <div>
                <Eyebrow>{step === 1 ? 'Review' : 'Confirmed'}</Eyebrow>
                <h2 className="font-display text-[26px] leading-none font-semibold">
                  {step === 1 ? 'Review contribution' : 'JazakumAllahu Khairan'}
                </h2>
              </div>
              <button onClick={goBack} aria-label="Close" className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/12 bg-jbj-soft text-jbj-muted hover:text-jbj-charcoal">
                <X className="h-3.5 w-3.5" strokeWidth={1.7} />
              </button>
            </div>

            <div key={step} className={dir === 'forward' ? 'animate-step-forward' : 'animate-step-back'}>
            {step === 1 ? (
              <>
                <div className="mt-3 grid gap-2 text-[12.5px]">
                  {[
                    ['Destination', destination],
                    ['Fund', fundLabel],
                    ['Amount', gbp(Math.round(numericAmount))],
                    ['Frequency', frequency],
                    ['Payment method', method],
                    ['Reference', reference]
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between border-b border-jbj-charcoal/8 pb-2 last:border-0">
                      <span className="text-jbj-muted">{k}</span>
                      <b className="text-right">{v}</b>
                    </div>
                  ))}
                </div>
                <p className="mt-3 rounded-xl bg-jbj-soft px-3 py-2.5 text-[11.5px] leading-relaxed text-jbj-muted">
                  Demo scaffold — no payment is taken here. In production this step opens the M-Pesa STK push or card checkout and confirms only on the provider webhook.
                </p>
                <div className="mt-3 flex gap-2">
                  <Button variant="secondary" className="flex-1" onClick={goBack}>Back</Button>
                  <Button variant="primary" className="flex-1" onClick={confirm}>
                    Confirm {gbp(Math.round(numericAmount))}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="mt-4 grid place-items-center">
                  <GiftSeal />
                </div>
                <p className="mt-3 text-center text-[12.5px] leading-relaxed text-jbj-muted">
                  Your {gbp(Math.round(numericAmount))} {fund} gift to {destination} is recorded.
                  Receipt <b className="text-jbj-charcoal">{reference}</b> will be emailed to you.
                </p>
                <Button variant="primary" className="mt-4 w-full" onClick={goBack}>
                  Done
                </Button>
              </>
            )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
