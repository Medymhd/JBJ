import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Check,
  Copy,
  CreditCard,
  Eye,
  Heart,
  Landmark,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone
} from 'lucide-react';
import {
  CONTRIBUTION_FREQUENCIES,
  CONTRIBUTION_FREQUENCY_LABELS,
  CONTRIBUTION_STATUS_LABELS,
  CURRENCY_CHOICES,
  CURRENCY_LABELS,
  FUND_KIND_LABELS,
  GIVING_CURRENCY,
  PAYMENT_METHOD_LABELS,
  apiErrorMessage,
  declineFormSchema,
  giftAmountSchemaFor,
  minContributionMinor,
  paidFormSchema,
  quickAmountsFor,
  ZAKAT_HAWL_DAYS,
  ZAKAT_MADHHABS,
  ZAKAT_MADHHAB_LABELS,
  ZAKAT_RATE,
  calculateZakat,
  type ContributionFrequency,
  type ContributionStatus,
  type FundKind,
  type PaymentMethod,
  type ZakatCashBasis,
  type ZakatFigures,
  type ZakatMadhhab
} from '@jbj/shared';
import { Dialog, DialogContent, Field, FormAlert, Input, Select, Spinner, Textarea } from '@jbj/ui';
import { Avatar, Button, Card, CardHead, Chip, Eyebrow, Pill, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { CURRENCIES_KEY, convertMinor, currencySymbol, displayKes, useCurrencies } from '../lib/currencies';
import { NAIROBI_TZ, formatDate, formatDateTime, formatMoney, formatMoneyExact, initialsOf } from '../lib/format';
import type {
  Cause,
  Contribution,
  ContributionDetail,
  Currencies,
  GivingChannels,
  GivingReview,
  MarketPriceQuote,
  MarketPrices,
  MarketRefreshResult,
  PaymentInstructions,
  PaymentSummary,
  ProjectSummary,
  StartedPayment,
  TreasurerContribution
} from '../lib/types';

type FundTab = 'zakat' | 'sadaqah' | 'project';
type PayWith = 'mpesa' | 'card' | 'bank';
type Notice = { tone: 'success' | 'error'; text: string };
type AutoChannel = 'STRIPE' | 'DARAJA';
type ZakatFigureKey = keyof ZakatFigures;
type ZakatFigureStrings = Record<ZakatFigureKey, string>;

const FUND_BY_TAB: Record<FundTab, FundKind> = {
  zakat: 'ZAKAT',
  sadaqah: 'SADAQAH',
  project: 'PROJECT'
};

const MARKET_PRICES_KEY = ['market', 'prices'] as const;

const marketPricesQuery = {
  queryKey: MARKET_PRICES_KEY,
  queryFn: async (): Promise<MarketPrices> => unwrap(await api.GET('/api/market-prices')),
  staleTime: 60_000
};

/**
 * The Zakat calculator starts empty on purpose: no sample wealth and no
 * pre-filled gift amount. Gold and silver prices come from the server's daily
 * market snapshot; the member only enters what they own.
 */
const EMPTY_ZAKAT_FIGURES: ZakatFigureStrings = {
  cash: '',
  bank: '',
  goldGrams: '',
  silverGrams: '',
  goldJewelryGrams: '',
  silverJewelryGrams: '',
  longTermShares: '',
  tradingShares: '',
  businessInventory: '',
  owed: '',
  debtsDue: ''
};

const ZAKAT_INPUTS: {
  key: ZakatFigureKey;
  label: string;
  hint: string;
  modes?: ZakatMadhhab[];
  unit: 'money' | 'grams';
}[] = [
  { key: 'cash', label: 'Cash in hand', hint: 'Notes and coins you hold', unit: 'money' },
  { key: 'bank', label: 'Bank balances', hint: 'Current and savings accounts', unit: 'money' },
  {
    key: 'goldGrams',
    label: 'Gold (grams)',
    hint: 'Total fine grams you own (24k equivalent); valued at the daily gold price above. Hanafi: jewelry is included.',
    unit: 'grams'
  },
  {
    key: 'silverGrams',
    label: 'Silver (grams)',
    hint: 'Total fine grams you own; valued at the daily silver price above. Hanafi: jewelry is included.',
    unit: 'grams'
  },
  {
    key: 'longTermShares',
    label: 'Long-term shares & funds (zakatable value)',
    hint: 'Shares held for income: enter your share of the company’s zakatable assets (cash, receivables, inventory), not full market value. Ask the imam if unknown.',
    unit: 'money'
  },
  {
    key: 'tradingShares',
    label: 'Shares, crypto & stock bought to resell (market value)',
    hint: 'Held for resale: full market value today',
    unit: 'money'
  },
  {
    key: 'businessInventory',
    label: 'Business goods for sale (market value)',
    hint: 'Stock held for sale; fixed assets such as equipment are not included',
    unit: 'money'
  },
  { key: 'owed', label: 'Money owed to you', hint: 'Amounts you expect to be repaid (receivables)', unit: 'money' },
  {
    key: 'debtsDue',
    label: 'Debts due now (deducted)',
    hint: 'Hanafi: debts payable now reduce zakatable wealth — not long-term instalments. Nisab is tested at the start and end of the hawl.',
    modes: ['HANAFI'],
    unit: 'money'
  },
  {
    key: 'goldJewelryGrams',
    label: 'Gold jewelry worn regularly (grams, exempt)',
    hint: 'Shafi‘i: customary jewelry you wear is exempt, so enter those grams to leave them out. Excessive or hoarded jewelry stays included.',
    modes: ['SHAFII'],
    unit: 'grams'
  },
  {
    key: 'silverJewelryGrams',
    label: 'Silver jewelry worn regularly (grams, exempt)',
    hint: 'Shafi‘i: same rule as gold jewelry — customary worn pieces are exempt within limits.',
    modes: ['SHAFII'],
    unit: 'grams'
  }
];

function parseAmount(value: string) {
  const n = Number(value.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function sanitizeDecimalInput(raw: string, decimals: number) {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  if (rest.length === 0) return whole ?? '';
  return `${whole ?? ''}.${rest.join('').slice(0, decimals)}`;
}

function sanitizeAmountInput(raw: string) {
  return sanitizeDecimalInput(raw, 2);
}

function toZakatFigures(values: ZakatFigureStrings): ZakatFigures {
  return {
    cash: parseAmount(values.cash),
    bank: parseAmount(values.bank),
    goldGrams: parseAmount(values.goldGrams),
    silverGrams: parseAmount(values.silverGrams),
    goldJewelryGrams: parseAmount(values.goldJewelryGrams),
    silverJewelryGrams: parseAmount(values.silverJewelryGrams),
    longTermShares: parseAmount(values.longTermShares),
    tradingShares: parseAmount(values.tradingShares),
    businessInventory: parseAmount(values.businessInventory),
    owed: parseAmount(values.owed),
    debtsDue: parseAmount(values.debtsDue)
  };
}

/** The hawl is a lunar year (about 354 days) from the day wealth first reached nisab. */
function hawlCompletionKey(startKey: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startKey)) return null;
  const date = new Date(`${startKey}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + ZAKAT_HAWL_DAYS);
  return date.toISOString().slice(0, 10);
}

function toMinor(shillings: number) {
  return Math.round(shillings * 100);
}

/** 0712 ••• ••• 678 — enough for the member to recognise their own number. */
function maskPhone(phone: string | null | undefined) {
  if (!phone) return null;
  const local = phone.startsWith('+254') ? `0${phone.slice(4)}` : phone;
  const digits = local.replace(/\D/g, '');
  if (digits.length < 7) return local;
  return `${digits.slice(0, 4)} ••• ••• ${digits.slice(-3)}`;
}

function contributionDestination(c: Pick<Contribution, 'fundKind' | 'cause' | 'project'>) {
  if (c.fundKind === 'ZAKAT') return 'Family Zakat fund';
  if (c.fundKind === 'SADAQAH') return c.cause?.name ?? 'Sadaqah';
  return c.project?.title ?? 'Family project';
}

function statusTone(status: ContributionStatus): 'green' | 'terracotta' | 'gold' | 'plain' {
  if (status === 'CONFIRMED') return 'green';
  if (status === 'DECLINED') return 'terracotta';
  if (status === 'AWAITING_CONFIRMATION') return 'gold';
  return 'plain';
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

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    try {
      void navigator.clipboard
        ?.writeText(value)
        .then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        })
        .catch(() => {
          /* clipboard permission refused: the value stays readable on screen */
        });
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-jbj-charcoal/12 bg-jbj-surface px-2.5 py-1 text-[11px] font-bold text-jbj-emerald transition hover:border-jbj-bronze/40 focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
    >
      {copied ? <Check className="h-3 w-3" strokeWidth={2.2} /> : <Copy className="h-3 w-3" strokeWidth={1.8} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function SheetSummary({ contribution }: { contribution: Contribution }) {
  const rows: [string, string][] = [
    ['Amount', formatMoneyExact(contribution.amountMinor, contribution.currency)],
    ['Fund', FUND_KIND_LABELS[contribution.fundKind]],
    ['Destination', contributionDestination(contribution)],
    ['Frequency', CONTRIBUTION_FREQUENCY_LABELS[contribution.frequency]]
  ];
  return (
    <dl className="mt-3 grid gap-1.5 text-[12.5px]">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-start justify-between gap-3 border-b border-jbj-charcoal/8 pb-1.5 last:border-0 last:pb-0">
          <dt className="shrink-0 text-jbj-muted">{k}</dt>
          <dd className="text-right font-bold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function InstructionsBlock({
  method,
  reference,
  accountNumber,
  instructions,
  isLoading,
  isError,
  onRetry
}: {
  method: PaymentMethod;
  reference: string;
  accountNumber: string | null | undefined;
  instructions: PaymentInstructions | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const rows: { label: string; value: string; copy?: boolean }[] = [];
  const mpesaAccount = method === 'MPESA' ? (accountNumber ?? reference) : null;
  if (instructions) {
    if (method === 'MPESA') {
      if (instructions.paybill) rows.push({ label: 'M-Pesa Paybill', value: instructions.paybill, copy: true });
      if (instructions.till) rows.push({ label: 'M-Pesa Till (Buy Goods)', value: instructions.till, copy: true });
    } else {
      if (instructions.bankName) rows.push({ label: 'Bank', value: instructions.bankName });
      if (instructions.bankAccountName) rows.push({ label: 'Account name', value: instructions.bankAccountName });
      if (instructions.bankAccountNumber) rows.push({ label: 'Account number', value: instructions.bankAccountNumber, copy: true });
      if (instructions.bankBranch) rows.push({ label: 'Branch', value: instructions.bankBranch });
      if (instructions.bankSwift) rows.push({ label: 'SWIFT', value: instructions.bankSwift, copy: true });
    }
  }
  if (mpesaAccount) rows.push({ label: 'M-Pesa account number', value: mpesaAccount, copy: true });
  rows.push({ label: 'JBJ reference', value: reference, copy: true });

  const note =
    method === 'MPESA'
      ? instructions?.paybill && instructions?.till
        ? 'Use your M-Pesa account number as the Paybill account number. For Till there is no account number — keep your JBJ reference for the form below.'
        : instructions?.paybill
          ? 'Use your M-Pesa account number as the Paybill account number.'
          : 'Keep your M-Pesa account number and JBJ reference for the form below.'
      : 'Quote your JBJ reference on the transfer.';

  return (
    <div className="mt-3 rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">How to pay</span>
        <Pill tone="green">{PAYMENT_METHOD_LABELS[method]}</Pill>
      </div>

      <div className="mt-2 grid">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3 border-b border-jbj-charcoal/8 py-2 last:border-0">
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold tracking-[0.08em] text-jbj-muted uppercase">{row.label}</div>
              <div className="text-[14px] font-bold break-words text-jbj-charcoal tabular-nums">{row.value}</div>
            </div>
            {row.copy ? <CopyButton value={row.value} label={row.label} /> : null}
          </div>
        ))}
      </div>

      {isLoading ? (
        <div className="mt-1 flex items-center gap-2 rounded-xl bg-jbj-surface px-3 py-2 text-[11.5px] font-semibold text-jbj-muted">
          <Spinner className="text-jbj-emerald" /> Loading payment details…
        </div>
      ) : isError ? (
        <div className="mt-1">
          <FormAlert>We could not load the payment details right now. Try again before sending money.</FormAlert>
          <Button variant="secondary" size="sm" className="mt-2" onClick={onRetry}>
            <RefreshCw className="h-3 w-3" strokeWidth={1.8} /> Try again
          </Button>
        </div>
      ) : !instructions ? null : rows.length <= 2 ? (
        // Only our own reference rows exist: the committee has not published details yet.
        <p className="mt-2 rounded-xl border border-jbj-gold/30 bg-jbj-gold/10 px-3 py-2 text-[11.5px] leading-relaxed text-[#6b5a3f]">
          {method === 'MPESA'
            ? 'Paybill and Till details have not been published yet. You can still pay to the Jammat’s M-Pesa number and enter the code below — or wait for the details to appear here.'
            : 'Bank details have not been published yet. You can still transfer to the Jammat’s account and enter the reference below — or wait for the details to appear here.'}
        </p>
      ) : (
        <p className="mt-2 text-[11px] leading-relaxed text-jbj-muted">{note}</p>
      )}
    </div>
  );
}

/* ----------------------------- manual ("I have paid") ----------------------------- */

function ManualPayForm({
  contributionId,
  onSubmitPaid,
  paidPending,
  paidError,
  onClose
}: {
  contributionId: string;
  onSubmitPaid: (values: { paymentReference: string; note?: string }) => void;
  paidPending: boolean;
  paidError: string | null;
  onClose: () => void;
}) {
  const [paymentReference, setPaymentReference] = useState('');
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (paidPending) return;
    const parsed = paidFormSchema.safeParse({ paymentReference, note });
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!errors[key]) errors[key] = issue.message;
      }
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    onSubmitPaid({
      paymentReference: parsed.data.paymentReference,
      ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {})
    });
  };

  return (
    <form className="mt-3 grid gap-3" onSubmit={submit} noValidate key={contributionId}>
      <Field
        label="Payment reference"
        htmlFor="give-paid-reference"
        hint="The M-Pesa confirmation code or the reference from your bank transfer."
        error={fieldErrors.paymentReference}
      >
        <Input
          id="give-paid-reference"
          value={paymentReference}
          onChange={(e) => setPaymentReference(e.target.value)}
          placeholder="e.g. SJ12AB34CD"
          maxLength={80}
          autoComplete="off"
          invalid={Boolean(fieldErrors.paymentReference)}
        />
      </Field>
      <Field label="Note for the treasurer" htmlFor="give-paid-note" error={fieldErrors.note} optional>
        <Textarea
          id="give-paid-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Anything that helps match your payment."
          maxLength={280}
          invalid={Boolean(fieldErrors.note)}
        />
      </Field>
      {paidError ? <FormAlert>{paidError}</FormAlert> : null}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={paidPending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" className="flex-1" disabled={paidPending}>
          {paidPending ? <Spinner /> : <Check className="h-3 w-3" strokeWidth={2.2} />} I have paid
        </Button>
      </div>
      <p className="text-[11px] leading-relaxed text-jbj-muted">
        This tells the treasurer you have sent the payment. Your gift shows as confirmed — with a receipt number — only after they match
        it.
      </p>
    </form>
  );
}

function ManualPaymentView({
  contribution,
  instructions,
  instructionsLoading,
  instructionsError,
  onRetryInstructions,
  onSubmitPaid,
  paidPending,
  paidError,
  onClose,
  promptStillOpen
}: {
  contribution: Contribution;
  instructions: PaymentInstructions | undefined;
  instructionsLoading: boolean;
  instructionsError: boolean;
  onRetryInstructions: () => void;
  onSubmitPaid: (values: { paymentReference: string; note?: string }) => void;
  paidPending: boolean;
  paidError: string | null;
  onClose: () => void;
  promptStillOpen: boolean;
}) {
  return (
    <>
      {contribution.status === 'DECLINED' ? (
        <div className="mt-3">
          <FormAlert>
            The treasurer could not match your last payment
            {contribution.declineReason ? `: ${contribution.declineReason}` : '.'} Check your M-Pesa or bank reference and submit it
            again below.
          </FormAlert>
        </div>
      ) : null}
      {promptStillOpen ? (
        <div className="mt-3">
          <FormAlert tone="info">
            An M-Pesa prompt is still open on your phone. If you pay through Paybill, Till or your bank instead, cancel that prompt.
          </FormAlert>
        </div>
      ) : null}

      <SheetSummary contribution={contribution} />

      <InstructionsBlock
        method={contribution.method}
        reference={contribution.reference}
        accountNumber={contribution.paymentCode}
        instructions={instructions}
        isLoading={instructionsLoading}
        isError={instructionsError}
        onRetry={onRetryInstructions}
      />

      <ManualPayForm
        key={`${contribution.id}:${contribution.status}`}
        contributionId={contribution.id}
        onSubmitPaid={onSubmitPaid}
        paidPending={paidPending}
        paidError={paidError}
        onClose={onClose}
      />
    </>
  );
}

/* --------------------------------- confirmed -------------------------------- */

function ConfirmedView({ contribution, onClose }: { contribution: Contribution; onClose: () => void }) {
  const receipt = contribution.receiptNumber ?? `RCPT-${contribution.reference}`;
  const how =
    contribution.channel === 'DARAJA'
      ? 'M-Pesa'
      : contribution.channel === 'STRIPE'
        ? 'Card'
        : contribution.method === 'BANK'
          ? 'Bank transfer'
          : 'M-Pesa';
  return (
    <>
      <div className="mt-4 grid place-items-center">
        <GiftSeal />
      </div>
      <p className="mt-3 text-center text-[12.5px] leading-relaxed text-jbj-muted">
        Your {formatMoneyExact(contribution.amountMinor, contribution.currency)} gift to{' '}
        <b className="text-jbj-charcoal">{contributionDestination(contribution)}</b> is confirmed and recorded in the ledger.
      </p>
      <div className="mt-3 rounded-2xl border border-jbj-emerald/25 bg-jbj-emerald/6 px-3.5 py-3 text-center">
        <div className="text-[10px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">Receipt number</div>
        <b className="mt-1 block text-[16px] tracking-wide text-jbj-charcoal tabular-nums">{receipt}</b>
        <span className="mt-1 block text-[11px] text-jbj-muted">
          Confirmed {formatDate(contribution.confirmedAt)} · {how}
          {contribution.channel === 'MANUAL' ? ' · treasurer confirmed' : ' · confirmed automatically'} · ref {contribution.reference}
        </span>
      </div>
      <p className="mt-2.5 text-center text-[11px] leading-relaxed text-jbj-muted">
        This receipt number is your in-app receipt. Email delivery is not connected in the concept yet.
      </p>
      <Button variant="primary" className="mt-3 w-full" onClick={onClose}>
        Done
      </Button>
    </>
  );
}

function SubmittedView({ contribution, onClose }: { contribution: Contribution; onClose: () => void }) {
  return (
    <>
      <div className="mt-4 grid place-items-center">
        <GiftSeal />
      </div>
      <div className="mt-3 text-center">
        <h3 className="font-display text-[24px] leading-none font-semibold">JazakumAllahu Khairan</h3>
        <p className="mx-auto mt-1.5 max-w-[360px] text-[12.5px] leading-relaxed text-jbj-muted">
          We have told the treasurer you paid{' '}
          <b className="text-jbj-charcoal">{formatMoneyExact(contribution.amountMinor, contribution.currency)}</b>. They will match
          reference <b className="text-jbj-charcoal">{contribution.paymentReference}</b> and confirm your receipt — you will be
          notified here.
        </p>
      </div>
      <SheetSummary contribution={contribution} />
      <div className="mt-3 rounded-2xl bg-jbj-soft px-3.5 py-2.5 text-[11.5px] leading-relaxed text-jbj-muted">
        JBJ reference <b className="text-jbj-charcoal">{contribution.reference}</b>
        {contribution.paidAt ? ` · marked paid ${formatDateTime(contribution.paidAt)}` : ''}
      </div>
      <Button variant="primary" className="mt-3 w-full" onClick={onClose}>
        Done
      </Button>
    </>
  );
}

/* ------------------------------- card (Stripe) ------------------------------- */

function CardPayView({
  contribution,
  payment,
  cardMode,
  confirming,
  paymentPending,
  paymentError,
  onStart,
  onClose
}: {
  contribution: Contribution;
  payment: PaymentSummary | null;
  cardMode: GivingChannels['card'];
  confirming: boolean;
  paymentPending: boolean;
  paymentError: string | null;
  onStart: (channel: AutoChannel) => void;
  onClose: () => void;
}) {
  const failed =
    payment?.channel === 'STRIPE' && (payment.status === 'FAILED' || payment.status === 'EXPIRED' || payment.status === 'NEEDS_REVIEW')
      ? payment
      : null;

  if (confirming && !failed) {
    return (
      <>
        <div className="mt-4 grid place-items-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
            <Spinner className="h-5 w-5" />
          </span>
        </div>
        <div className="mt-3 text-center">
          <h3 className="font-display text-[24px] leading-none font-semibold">Confirming your payment</h3>
          <p className="mx-auto mt-1.5 max-w-[330px] text-[12.5px] leading-relaxed text-jbj-muted">
            Stripe has your card payment and we are waiting for its confirmation. This usually takes a few seconds — you can close
            this and we will notify you.
          </p>
        </div>
        <SheetSummary contribution={contribution} />
        <Button variant="secondary" className="mt-3 w-full" onClick={onClose}>
          Close
        </Button>
      </>
    );
  }

  return (
    <>
      <SheetSummary contribution={contribution} />
      {failed ? (
        <div className="mt-3">
          <FormAlert>{failed.failureReason ?? 'That card payment did not complete.'}</FormAlert>
        </div>
      ) : null}
      {paymentError ? (
        <div className="mt-3">
          <FormAlert>{paymentError}</FormAlert>
        </div>
      ) : null}
      <div className="mt-3 rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">Pay by card</span>
          {cardMode === 'test' ? <Pill tone="gold">Test mode</Pill> : <Pill tone="green">Stripe</Pill>}
        </div>
        <p className="mt-1.5 text-[12px] leading-relaxed text-[#3d3f37]">
          Visa, Mastercard, Apple Pay and Google Pay on Stripe’s secure page. JBJ never sees your card details.
          {cardMode === 'test' ? ' Test keys are in use, so no real card is charged.' : ''}
        </p>
      </div>
      <div className="mt-3 grid gap-2">
        <Button variant="primary" className="w-full py-3" disabled={paymentPending} onClick={() => onStart('STRIPE')}>
          {paymentPending ? <Spinner /> : <CreditCard className="h-3.5 w-3.5" strokeWidth={1.8} />}
          {failed ? 'Try the card payment again' : 'Continue to secure card payment'}
        </Button>
        <Button variant="ghost" className="w-full" onClick={onClose} disabled={paymentPending}>
          Cancel
        </Button>
      </div>
      <p className="mt-2 text-center text-[11px] leading-relaxed text-jbj-muted">
        Your gift confirms automatically as soon as Stripe confirms the payment.
      </p>
    </>
  );
}

/* ------------------------------ M-Pesa prompt (Daraja) ------------------------------ */

function MpesaPromptView({
  contribution,
  payment,
  phone,
  paymentPending,
  paymentError,
  onStart,
  onFallback,
  onClose
}: {
  contribution: Contribution;
  payment: PaymentSummary | null;
  phone: string | null;
  paymentPending: boolean;
  paymentError: string | null;
  onStart: (channel: AutoChannel) => void;
  onFallback: () => void;
  onClose: () => void;
}) {
  const pending = payment?.channel === 'DARAJA' && payment.status === 'PENDING' ? payment : null;
  const failed = payment?.channel === 'DARAJA' && (payment.status === 'FAILED' || payment.status === 'EXPIRED') ? payment : null;
  const masked = maskPhone(phone);

  if (pending || paymentPending) {
    return (
      <>
        <div className="mt-5 grid place-items-center">
          <span className="grid h-16 w-16 place-items-center rounded-full border border-jbj-emerald/25 bg-jbj-emerald/6 text-jbj-emerald">
            <Smartphone className="h-6 w-6" strokeWidth={1.6} />
          </span>
        </div>
        <div className="mt-3 text-center">
          <h3 className="font-display text-[25px] leading-none font-semibold">Check your phone</h3>
          <p className="mx-auto mt-2 max-w-[330px] text-[12.5px] leading-relaxed text-jbj-muted">
            Enter your M-Pesa PIN for{' '}
            <b className="text-jbj-charcoal">{formatMoneyExact(contribution.amountMinor, contribution.currency)}</b> on{' '}
            <b className="whitespace-nowrap text-jbj-charcoal">{masked ?? 'the M-Pesa number registered to your profile'}</b>.
          </p>
          <span className="mt-2.5 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-jbj-muted">
            <Spinner className="h-3.5 w-3.5 text-jbj-emerald" />
            {pending ? 'Waiting for M-Pesa…' : 'Sending the M-Pesa prompt…'}
          </span>
        </div>
        <SheetSummary contribution={contribution} />
        {paymentError ? (
          <div className="mt-3">
            <FormAlert>{paymentError}</FormAlert>
          </div>
        ) : null}
        <div className="mt-3 grid gap-2">
          <Button variant="secondary" className="w-full" onClick={onFallback}>
            Pay via Paybill or Till instead
          </Button>
          <Button variant="ghost" className="w-full" onClick={onClose}>
            Close
          </Button>
        </div>
        <p className="mt-2 text-center text-[11px] leading-relaxed text-jbj-muted">
          As soon as you enter your PIN, this page confirms your gift and issues the receipt by itself. You can also close it — we
          will notify you.
        </p>
      </>
    );
  }

  if (failed) {
    return (
      <>
        <div className="mt-4 grid place-items-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-jbj-terracotta/10 text-jbj-terracotta">
            <Smartphone className="h-5 w-5" strokeWidth={1.6} />
          </span>
        </div>
        <div className="mt-3 text-center">
          <h3 className="font-display text-[24px] leading-none font-semibold">The M-Pesa prompt was not completed</h3>
          <p className="mx-auto mt-1.5 max-w-[330px] text-[12.5px] leading-relaxed text-jbj-muted">
            {failed.failureReason ?? 'M-Pesa did not complete the payment. Try again.'}
          </p>
        </div>
        <SheetSummary contribution={contribution} />
        {paymentError ? (
          <div className="mt-3">
            <FormAlert>{paymentError}</FormAlert>
          </div>
        ) : null}
        <div className="mt-3 grid gap-2">
          <Button variant="primary" className="w-full py-3" disabled={paymentPending} onClick={() => onStart('DARAJA')}>
            {paymentPending ? <Spinner /> : <Smartphone className="h-3.5 w-3.5" strokeWidth={1.8} />} Send the prompt again
          </Button>
          <Button variant="secondary" className="w-full" onClick={onFallback} disabled={paymentPending}>
            Pay via Paybill or Till instead
          </Button>
          <Button variant="ghost" className="w-full" onClick={onClose} disabled={paymentPending}>
            Close
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <SheetSummary contribution={contribution} />
      {paymentError ? (
        <div className="mt-3">
          <FormAlert>{paymentError}</FormAlert>
        </div>
      ) : null}
      <div className="mt-3 rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">Pay with M-Pesa</span>
          <Pill tone="green">M-Pesa</Pill>
        </div>
        <p className="mt-1.5 text-[12px] leading-relaxed text-[#3d3f37]">
          We send a payment prompt to <b className="whitespace-nowrap text-jbj-charcoal">{masked ?? 'the M-Pesa number on your profile'}</b>.
          Enter your M-Pesa PIN and your gift confirms itself — no code to copy.
        </p>
      </div>
      <div className="mt-3 grid gap-2">
        <Button variant="primary" className="w-full py-3" disabled={paymentPending} onClick={() => onStart('DARAJA')}>
          {paymentPending ? <Spinner /> : <Smartphone className="h-3.5 w-3.5" strokeWidth={1.8} />} Send M-Pesa prompt
        </Button>
        <Button variant="secondary" className="w-full" onClick={onFallback} disabled={paymentPending}>
          Pay via Paybill or Till instead
        </Button>
        <Button variant="ghost" className="w-full" onClick={onClose} disabled={paymentPending}>
          Cancel
        </Button>
      </div>
    </>
  );
}

/* --------------------------------- sheet body --------------------------------- */

function SheetBody({
  contribution,
  payment,
  channels,
  returnedFromCheckout,
  autoStart,
  paymentPending,
  paymentError,
  instructions,
  instructionsLoading,
  instructionsError,
  onRetryInstructions,
  onStartPayment,
  onSubmitPaid,
  paidPending,
  paidError,
  onClose,
  profilePhone
}: {
  contribution: Contribution;
  payment: PaymentSummary | null;
  channels: GivingChannels;
  returnedFromCheckout: boolean;
  autoStart: boolean;
  paymentPending: boolean;
  paymentError: string | null;
  instructions: PaymentInstructions | undefined;
  instructionsLoading: boolean;
  instructionsError: boolean;
  onRetryInstructions: () => void;
  onStartPayment: (channel: AutoChannel) => void;
  onSubmitPaid: (values: { paymentReference: string; note?: string }) => void;
  paidPending: boolean;
  paidError: string | null;
  onClose: () => void;
  profilePhone: string | null;
}) {
  const [manualFallback, setManualFallback] = useState(false);
  const autoStarted = useRef(false);

  // A freshly created M-Pesa gift sends one prompt straight away; retries are always a tap.
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    if (contribution.status !== 'AWAITING_PAYMENT') return;
    autoStarted.current = true;
    onStartPayment('DARAJA');
    // Only the mount of a fresh sheet should fire the prompt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  if (contribution.status === 'CONFIRMED') return <ConfirmedView contribution={contribution} onClose={onClose} />;
  if (contribution.status === 'AWAITING_CONFIRMATION') return <SubmittedView contribution={contribution} onClose={onClose} />;

  const promptAvailable = channels.mpesa !== 'off';
  const manualMethod =
    contribution.method === 'BANK' || (contribution.method === 'MPESA' && (!promptAvailable || manualFallback));

  if (manualMethod) {
    return (
      <ManualPaymentView
        contribution={contribution}
        instructions={instructions}
        instructionsLoading={instructionsLoading}
        instructionsError={instructionsError}
        onRetryInstructions={onRetryInstructions}
        onSubmitPaid={onSubmitPaid}
        paidPending={paidPending}
        paidError={paidError}
        onClose={onClose}
        promptStillOpen={contribution.method === 'MPESA' && promptAvailable && payment?.channel === 'DARAJA' && payment.status === 'PENDING'}
      />
    );
  }

  if (contribution.method === 'CARD') {
    return (
      <CardPayView
        contribution={contribution}
        payment={payment}
        cardMode={channels.card}
        confirming={returnedFromCheckout}
        paymentPending={paymentPending}
        paymentError={paymentError}
        onStart={onStartPayment}
        onClose={onClose}
      />
    );
  }

  return (
    <MpesaPromptView
      contribution={contribution}
      payment={payment}
      phone={profilePhone}
      paymentPending={paymentPending}
      paymentError={paymentError}
      onStart={onStartPayment}
      onFallback={() => setManualFallback(true)}
      onClose={onClose}
    />
  );
}

/* ----------------------------- treasurer: prices ----------------------------- */

function formatSourceDay(value: string | Date | null | undefined) {
  if (!value) return '';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone: NAIROBI_TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

function formatSourceMoment(value: string | Date | null | undefined) {
  if (!value) return '';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  const text = new Intl.DateTimeFormat('en-GB', {
    timeZone: NAIROBI_TZ,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(date);
  return `${text} EAT`;
}

function quoteLine(quote: MarketPriceQuote) {
  if (!quote.available) {
    return quote.kind === 'METAL' ? 'Waiting for the daily snapshot' : 'Not offered right now';
  }
  if (quote.source === 'TREASURER') {
    return `Treasurer indicative price${quote.note ? ` · ${quote.note}` : ''} · ${formatSourceDay(quote.fetchedAt)}`;
  }
  if (quote.source === 'LEGACY') return `Treasurer-published rate · ${formatSourceDay(quote.fetchedAt)}`;
  if (quote.kind === 'FX') {
    return `CBK indicative${quote.stale ? ' · last known' : ''} · ${formatSourceDay(quote.sourceDate)}`;
  }
  return `International spot, 24k equivalent${quote.stale ? ' · last known' : ''} · ${formatSourceMoment(quote.sourceDate)}`;
}

function formatPerGram(value: number) {
  return new Intl.NumberFormat('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function formatPerUnit(value: number) {
  const decimals = value < 10 ? 4 : 2;
  return new Intl.NumberFormat('en-KE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
}

function MarketPricesPanel() {
  const queryClient = useQueryClient();
  const prices = useQuery(marketPricesQuery);
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const applyPrices = (data: MarketPrices) => {
    queryClient.setQueryData(MARKET_PRICES_KEY, data);
    void queryClient.invalidateQueries({ queryKey: MARKET_PRICES_KEY });
    void queryClient.invalidateQueries({ queryKey: CURRENCIES_KEY });
  };

  const refresh = useMutation({
    mutationFn: async (): Promise<MarketRefreshResult> => unwrap(await api.POST('/api/market-prices/refresh')),
    onSuccess: (data) => {
      applyPrices(data.prices);
      setWarnings(data.warnings);
      setError(null);
      setNotice(data.warnings.length === 0 ? 'Prices refreshed from the daily sources.' : null);
    },
    onError: (err) => {
      setWarnings([]);
      setNotice(null);
      setError(apiErrorMessage(err, 'Could not refresh prices. Try again in a moment.'));
    }
  });

  const saveOverride = useMutation({
    mutationFn: async (input: { asset: string; amount: number; why?: string }): Promise<MarketPrices> =>
      unwrap(
        await api.PUT('/api/market-prices/overrides/{asset}', {
          params: { path: { asset: input.asset } },
          body: { value: input.amount, note: input.why }
        })
      ),
    onSuccess: (data, input) => {
      applyPrices(data);
      setEditing(null);
      setWarnings([]);
      setError(null);
      setNotice(`Indicative price saved for ${input.asset}. It applies until cleared.`);
    },
    onError: (err) => {
      setNotice(null);
      setError(apiErrorMessage(err, 'Could not save that indicative price. Check the value and try again.'));
    }
  });

  const clearOverride = useMutation({
    mutationFn: async (asset: string): Promise<MarketPrices> =>
      unwrap(await api.DELETE('/api/market-prices/overrides/{asset}', { params: { path: { asset } } })),
    onSuccess: (data, asset) => {
      applyPrices(data);
      setWarnings([]);
      setError(null);
      setNotice(`Override cleared for ${asset}. Automatic prices apply again.`);
    },
    onError: (err) => {
      setNotice(null);
      setError(apiErrorMessage(err, 'Could not clear that override. Try again in a moment.'));
    }
  });

  const data = prices.data;
  const assets = data ? [data.gold, data.silver, ...data.fx] : [];
  const busy = saveOverride.isPending || clearOverride.isPending;

  const startEdit = (quote: MarketPriceQuote) => {
    setEditing(quote.asset);
    setValue(quote.value == null ? '' : String(quote.value));
    setNote(quote.isOverride ? quote.note ?? '' : '');
    setError(null);
    setNotice(null);
  };

  const submitOverride = (quote: MarketPriceQuote) => {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a positive price.');
      return;
    }
    saveOverride.mutate({ asset: quote.asset, amount, why: note.trim() || undefined });
  };

  return (
    <Card className="mb-3.5 p-4">
      <CardHead
        title="Market prices"
        action={
          <div className="flex items-center gap-2">
            <span className="hidden text-[11.5px] text-jbj-muted sm:inline">
              {data ? `Checked ${formatSourceMoment(data.computedAt)}` : ''}
            </span>
            <Button variant="secondary" size="sm" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
              {refresh.isPending ? <Spinner /> : <RefreshCw className="h-3 w-3" strokeWidth={1.9} />}
              Refresh now
            </Button>
          </div>
        }
      />
      <p className="text-[12px] leading-relaxed text-jbj-muted">
        Gold and silver spot prices refresh twice a day (about 08:00 and 15:30 EAT); CBK indicative exchange rates refresh once each
        business day (about 09:00 EAT). Members never type a price. You can set an indicative price for anything here; it overrides
        the automatic price until you clear it, and every change is audited.
      </p>

      {prices.isPending ? (
        <div className="mt-3 flex items-center gap-2 text-[12px] font-semibold text-jbj-muted" role="status">
          <Spinner className="text-jbj-emerald" /> Loading market prices?
        </div>
      ) : prices.isError && !data ? (
        <div className="mt-3 grid gap-2">
          <FormAlert>{apiErrorMessage(prices.error, 'We could not load market prices. Try again shortly.')}</FormAlert>
          <div>
            <Button variant="secondary" size="sm" onClick={() => void prices.refetch()}>
              Try again
            </Button>
          </div>
        </div>
      ) : (
        <>
          {error ? (
            <div className="mt-2.5">
              <FormAlert>{error}</FormAlert>
            </div>
          ) : null}
          {notice ? (
            <div className="mt-2.5">
              <FormAlert tone="success">{notice}</FormAlert>
            </div>
          ) : null}
          {warnings.length > 0 ? (
            <div className="mt-2.5 rounded-xl border border-jbj-gold/35 bg-jbj-gold/10 px-3 py-2 text-[11.5px] leading-relaxed text-[#6b5a3f]">
              {warnings.map((warning) => (
                <div key={warning} className="flex gap-1.5">
                  <span aria-hidden>•</span>
                  <span>{warning}</span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="mt-2">
            {assets.map((quote) => {
              const meta = quote.kind === 'METAL' ? 'Metal' : quote.asset;
              const unit = quote.kind === 'METAL' ? 'KES per gram' : `KES per 1 ${quote.asset}`;
              const shown =
                quote.value == null
                  ? '—'
                  : quote.kind === 'METAL'
                    ? `KSh ${formatPerGram(quote.value)} / g`
                    : `KSh ${formatPerUnit(quote.value)}`;
              return (
                <div key={quote.asset} className="border-b border-jbj-charcoal/8 py-2.5 last:border-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-[160px] flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-bold">
                        {quote.label}
                        <span className="font-semibold text-jbj-muted">{quote.kind === 'METAL' ? 'Spot' : meta}</span>
                        {quote.isOverride ? <Pill tone="gold">Override</Pill> : null}
                        {!quote.isOverride && quote.stale ? <Pill tone="terracotta">Last known</Pill> : null}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-jbj-muted">{quoteLine(quote)}</div>
                    </div>
                    <div className="text-right text-[12.5px] font-bold tabular-nums whitespace-nowrap">
                      {shown}
                      <span className="block text-[10.5px] font-semibold text-jbj-muted">{unit}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {quote.isOverride ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => clearOverride.mutate(quote.asset)}
                        >
                          {clearOverride.isPending && clearOverride.variables === quote.asset ? <Spinner /> : null}
                          Use automatic
                        </Button>
                      ) : null}
                      <Button variant="ghost" size="sm" disabled={busy} onClick={() => startEdit(quote)}>
                        {quote.isOverride ? 'Edit' : 'Set indicative'}
                      </Button>
                    </div>
                  </div>
                  {editing === quote.asset ? (
                    <div className="mt-2 flex flex-wrap items-end gap-2 rounded-xl border border-jbj-charcoal/10 bg-jbj-soft/70 p-2.5">
                      <label className="min-w-[130px] flex-1">
                        <span className="mb-1 block text-[11px] font-bold text-jbj-charcoal">
                          {quote.kind === 'METAL' ? `${quote.label} in KES per gram` : `1 ${quote.asset} in KES`}
                        </span>
                        <input
                          value={value}
                          onChange={(event) => setValue(event.target.value.replace(/[^0-9.]/g, ''))}
                          inputMode="decimal"
                          aria-label={quote.kind === 'METAL' ? `${quote.label} indicative price in KES per gram` : `Indicative price for 1 ${quote.asset} in KES`}
                          className="h-9 w-full rounded-[10px] border border-jbj-charcoal/12 bg-jbj-surface px-2.5 text-[13px] font-bold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-jbj-gold"
                        />
                      </label>
                      <label className="min-w-[170px] flex-[2]">
                        <span className="mb-1 block text-[11px] font-bold text-jbj-charcoal">Note (optional)</span>
                        <input
                          value={note}
                          onChange={(event) => setNote(event.target.value)}
                          maxLength={200}
                          placeholder="e.g. Local 22k dealer price, 20 Dec"
                          aria-label={`Note for the ${quote.label} indicative price`}
                          className="h-9 w-full rounded-[10px] border border-jbj-charcoal/12 bg-jbj-surface px-2.5 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-jbj-gold"
                        />
                      </label>
                      <div className="flex gap-1.5">
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => setEditing(null)}>
                          Cancel
                        </Button>
                        <Button variant="primary" size="sm" disabled={busy} onClick={() => submitOverride(quote)}>
                          {saveOverride.isPending ? <Spinner /> : <Check className="h-3 w-3" strokeWidth={2.2} />}
                          Save override
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          <p className="mt-2.5 border-t border-jbj-charcoal/8 pt-2.5 text-[11px] leading-relaxed text-jbj-muted">
            Gold and silver are international spot per troy ounce converted to KES per gram using the effective USD/KES rate — 24k
            equivalent, not a local dealer or 21/22k jewellery price. CBK rates are daily indicative rates and may be dated the last
            business day on weekends. Removing an override returns to the latest automatic snapshot.
            {[data?.gold, data?.silver].some((quote) => quote?.provider?.includes('goldprice.dev')) ? (
              <>
                {' '}Spot data from{' '}
                <a
                  href="https://goldprice.dev"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-jbj-emerald underline decoration-jbj-bronze/40 underline-offset-2 hover:text-jbj-charcoal"
                >
                  goldprice.dev
                </a>
                .
              </>
            ) : null}
          </p>
        </>
      )}
    </Card>
  );
}

/* ---------------------------------- page ---------------------------------- */

export default function Give() {
  const { user, setUser } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const isTreasurer = user?.role === 'TREASURER';

  const paramProject = params.get('project');
  const paramAmount = params.get('amount');
  const initialFund: FundTab = paramProject ? 'project' : 'zakat';
  const hasParamAmount = (() => {
    const n = Number(paramAmount);
    return Boolean(paramAmount) && Number.isFinite(n) && n > 0;
  })();
  function initialAmount(): string {
    if (hasParamAmount && paramAmount) return sanitizeAmountInput(paramAmount);
    return '';
  }

  const [fund, setFund] = useState<FundTab>(initialFund);
  const [zakatMode, setZakatMode] = useState<ZakatMadhhab>('HANAFI');
  const [cashBasis, setCashBasis] = useState<ZakatCashBasis>('silver');
  const [figures, setFigures] = useState<ZakatFigureStrings>({ ...EMPTY_ZAKAT_FIGURES });
  const [hawlStart, setHawlStart] = useState('');
  const [amount, setAmount] = useState(initialAmount);
  const paramQueue = params.get('queue');
  const [queueHighlight, setQueueHighlight] = useState<string | null>(paramQueue);
  // null until the member's currencies load; then the effective preferred currency.
  const [currency, setCurrency] = useState<string | null>(null);
  const [causeId, setCauseId] = useState('');
  const [projectId, setProjectId] = useState(paramProject ?? '');
  const [frequency, setFrequency] = useState<ContributionFrequency>('ONE_OFF');
  const [payWith, setPayWith] = useState<PayWith>('mpesa');
  const [formError, setFormError] = useState<string | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [sheetAutoStart, setSheetAutoStart] = useState(false);
  const [returnedFromCheckout, setReturnedFromCheckout] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const [reviewNotice, setReviewNotice] = useState<Notice | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [declineError, setDeclineError] = useState<string | null>(null);

  const causesQuery = useQuery({
    queryKey: ['giving', 'causes'] as const,
    queryFn: async (): Promise<Cause[]> => (await unwrap(await api.GET('/api/giving/causes'))).causes
  });
  const projectsQuery = useQuery({
    queryKey: ['projects'] as const,
    queryFn: async (): Promise<ProjectSummary[]> => (await unwrap(await api.GET('/api/projects'))).projects
  });
  const channelsQuery = useQuery({
    queryKey: ['giving', 'channels'] as const,
    queryFn: async (): Promise<GivingChannels> => unwrap(await api.GET('/api/giving/channels')),
    staleTime: 60_000
  });
  const instructionsQuery = useQuery({
    queryKey: ['giving', 'instructions'] as const,
    queryFn: async (): Promise<PaymentInstructions> => unwrap(await api.GET('/api/giving/instructions')),
    staleTime: 60_000
  });
  const mineQuery = useQuery({
    queryKey: ['giving', 'mine'] as const,
    queryFn: async (): Promise<Contribution[]> => (await unwrap(await api.GET('/api/giving/contributions/mine'))).contributions
  });
  const queueQuery = useQuery({
    queryKey: ['giving', 'queue'] as const,
    queryFn: async (): Promise<TreasurerContribution[]> => (await unwrap(await api.GET('/api/giving/queue'))).contributions,
    enabled: isTreasurer,
    refetchInterval: isTreasurer ? 20_000 : false
  });
  const reviewQuery = useQuery({
    queryKey: ['giving', 'review'] as const,
    queryFn: async (): Promise<GivingReview> => unwrap(await api.GET('/api/giving/review')),
    enabled: isTreasurer,
    refetchInterval: isTreasurer ? 20_000 : false
  });

  const currenciesQuery = useCurrencies();
  const marketQuery = useQuery({
    ...marketPricesQuery,
    refetchInterval: (query) => {
      const quote = query.state.data;
      return quote && quote.gold.available && quote.silver.available ? false : 20_000;
    }
  });
  const currencies = currenciesQuery.data;
  const rates = currencies?.rates;
  const supportedCurrencies = currencies?.supported ?? [GIVING_CURRENCY];
  const effectivePreferred = currencies?.preferred ?? GIVING_CURRENCY;
  const pageCurrency = currency ?? effectivePreferred;
  const market = marketQuery.data;

  const channels: GivingChannels = channelsQuery.data ?? { mpesa: 'off', card: 'off' };
  const mpesaAuto = channels.mpesa !== 'off';
  const cardOn = channels.card !== 'off';
  const causes = useMemo(() => causesQuery.data ?? [], [causesQuery.data]);
  const openProjects = useMemo(
    () => (projectsQuery.data ?? []).filter((p) => p.status !== 'COMPLETED'),
    [projectsQuery.data]
  );
  const myContributions = useMemo(() => mineQuery.data ?? [], [mineQuery.data]);
  const queue = useMemo(() => queueQuery.data ?? [], [queueQuery.data]);
  const flagged = useMemo(() => reviewQuery.data?.payments ?? [], [reviewQuery.data]);

  // A treasurer's "Gift waiting for confirmation" notification points at the queue item (/give?queue=…).
  useEffect(() => {
    if (!queueHighlight) return;
    if (!queue.some((row) => row.id === queueHighlight)) return;
    const flashId = queueHighlight;
    const timer = window.setTimeout(() => {
      const element = document.getElementById(`queue-${flashId}`);
      element?.scrollIntoView({
        block: 'center',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
      });
    }, 150);
    const clear = window.setTimeout(() => setQueueHighlight((current) => (current === flashId ? null : current)), 3600);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clear);
    };
  }, [queueHighlight, queue]);

  // First load of the member's currencies: view the calculator and gift in their own currency.
  const defaultsApplied = useRef(false);
  useEffect(() => {
    if (defaultsApplied.current || !currenciesQuery.data) return;
    defaultsApplied.current = true;
    setCurrency(currenciesQuery.data.preferred);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currenciesQuery.data]);

  const patchCurrency = useMutation({
    mutationFn: async (next: string) => unwrap(await api.PATCH('/api/me', { body: { preferredCurrency: next } }))
  });

  /** Moves the calculator figures and the amount from one currency to another at the published rates. */
  const convertGiftState = (from: string, to: string) => {
    const convertField = (raw: string) => {
      if (!raw.trim()) return '';
      const out = convertMinor(toMinor(parseAmount(raw)), from, to, rates);
      return out === null ? raw : String(Math.round(out / 100));
    };
    // Currency conversion only touches what the member typed; daily metal prices come from the server in KES and are converted below.
    setFigures((v) => ({
      ...v,
      cash: convertField(v.cash),
      bank: convertField(v.bank),
      longTermShares: convertField(v.longTermShares),
      tradingShares: convertField(v.tradingShares),
      businessInventory: convertField(v.businessInventory),
      owed: convertField(v.owed),
      debtsDue: convertField(v.debtsDue)
    }));
    if (amount.trim()) {
      const out = convertMinor(toMinor(parseAmount(amount)), from, to, rates);
      if (out !== null) setAmount(String(Math.round(out) / 100));
    }
  };

  /** The currency selector: switches the page, converts what is on it, and saves the preference to the member's profile. */
  const changeCurrency = (next: string) => {
    if (next === pageCurrency || patchCurrency.isPending) return;
    const previous = pageCurrency;
    convertGiftState(previous, next);
    setCurrency(next);
    setFormError(null);
    patchCurrency.mutate(next, {
      onSuccess: (profile) => {
        setUser(profile);
        void queryClient.invalidateQueries({ queryKey: CURRENCIES_KEY });
      },
      onError: (error) => {
        convertGiftState(next, previous);
        setCurrency(previous);
        setFormError(apiErrorMessage(error, 'We could not save your currency. Try again in a moment.'));
      }
    });
  };

  // A card link opened from a webhook-less state or an old page: if cards were turned off, fall back to M-Pesa.
  useEffect(() => {
    if (channelsQuery.data && channelsQuery.data.card === 'off' && payWith === 'card') setPayWith('mpesa');
  }, [channelsQuery.data, payWith]);

  // Returning from Stripe: open the gift's sheet and confirm from the server. The URL is cleaned so a refresh does not re-trigger it.
  const handledReturn = useRef(false);
  useEffect(() => {
    if (handledReturn.current) return;
    const paid = params.get('paid');
    const cancelled = params.get('cancelled');
    const target = paid ?? cancelled;
    if (!target) return;
    handledReturn.current = true;
    setSheetId(target);
    setReturnedFromCheckout(Boolean(paid));
    setSheetAutoStart(false);
    setPaymentError(null);
    const next = new URLSearchParams(params);
    next.delete('paid');
    next.delete('cancelled');
    next.delete('session_id');
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A gift notification links straight to the gift (/give?gift=…): open its sheet once, then tidy the URL.
  const handledGiftParam = useRef(false);
  useEffect(() => {
    if (handledGiftParam.current) return;
    const gift = params.get('gift');
    if (!gift || params.get('paid') || params.get('cancelled')) return;
    handledGiftParam.current = true;
    setSheetId(gift);
    setReturnedFromCheckout(false);
    setSheetAutoStart(false);
    setPaymentError(null);
    const next = new URLSearchParams(params);
    next.delete('gift');
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep a valid destination selected as the lists load or change.
  useEffect(() => {
    if (causes.length === 0) {
      if (causeId) setCauseId('');
      return;
    }
    if (!causes.some((c) => c.id === causeId)) setCauseId(causes[0]!.id);
  }, [causes, causeId]);

  useEffect(() => {
    if (openProjects.length === 0) {
      if (projectId) setProjectId('');
      return;
    }
    if (!openProjects.some((p) => p.id === projectId)) setProjectId(openProjects[0]!.id);
  }, [openProjects, projectId]);

  const detailQuery = useQuery({
    queryKey: ['giving', 'contribution', sheetId] as const,
    queryFn: async (): Promise<ContributionDetail> =>
      unwrap(await api.GET('/api/giving/contributions/{id}', { params: { path: { id: sheetId ?? '' } } })),
    enabled: Boolean(sheetId),
    refetchInterval: (query) => {
      const data = query.state.data as ContributionDetail | undefined;
      const c = data?.contribution;
      if (!c) return sheetId ? 2000 : false;
      if (c.status !== 'AWAITING_PAYMENT') return false;
      if (c.method === 'CARD') return 2500;
      if (c.method === 'MPESA' && mpesaAuto) return 2000;
      return false;
    }
  });

  const upsertMine = (row: Contribution) => {
    queryClient.setQueryData<Contribution[]>(['giving', 'mine'], (old) => {
      const list = old ?? [];
      return list.some((c) => c.id === row.id) ? list.map((c) => (c.id === row.id ? row : c)) : [row, ...list];
    });
  };

  // When the sheet's own detail changes (confirmed, declined, payment succeeded), keep the history list and totals in step.
  const syncedDetail = useRef('');
  useEffect(() => {
    const data = detailQuery.data;
    if (!data) return;
    const c = data.contribution;
    const key = `${c.id}:${c.status}:${c.receiptNumber ?? ''}:${data.payment?.status ?? ''}`;
    if (syncedDetail.current === key) return;
    syncedDetail.current = key;
    upsertMine(c);
    if (c.status === 'CONFIRMED') {
      void queryClient.invalidateQueries({ queryKey: ['giving', 'mine'] });
      void queryClient.invalidateQueries({ queryKey: ['giving', 'queue'] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      if (c.project) void queryClient.invalidateQueries({ queryKey: ['projects', c.project.id] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailQuery.data]);

  // Daily metal prices arrive in KES per gram; show them in the member's page currency at the effective KES rate.
  const pageRate = pageCurrency === GIVING_CURRENCY ? 1 : rates?.[pageCurrency];
  const goldKes = market?.gold.value;
  const silverKes = market?.silver.value;
  const goldPerGram = market?.gold.available && goldKes != null && pageRate ? goldKes / pageRate : 0;
  const silverPerGram = market?.silver.available && silverKes != null && pageRate ? silverKes / pageRate : 0;
  const dailyPricesReady = Boolean(market?.gold.available && market?.silver.available);
  const usesGoldpriceDev = Boolean(
    market?.gold.provider?.includes('goldprice.dev') || market?.silver.provider?.includes('goldprice.dev')
  );

  const zakat = useMemo(
    () =>
      calculateZakat({
        madhhab: zakatMode,
        cashBasis,
        figures: toZakatFigures(figures),
        prices: { goldPerGram, silverPerGram }
      }),
    [zakatMode, cashBasis, figures, goldPerGram, silverPerGram]
  );
  const hawlEndsKey = hawlCompletionKey(hawlStart);
  const visibleZakatInputs = ZAKAT_INPUTS.filter((item) => !item.modes || item.modes.includes(zakatMode));

  const amountSchema = useMemo(() => giftAmountSchemaFor(pageCurrency), [pageCurrency]);
  const parsedAmount = amountSchema.safeParse(amount);
  const amountError =
    amount.trim() === ''
      ? null
      : parsedAmount.success
        ? null
        : (parsedAmount.error.issues[0]?.message ?? 'Enter a valid amount.');
  // The gift amount as entered, in the page currency.
  const amountMinor = parsedAmount.success ? toMinor(Number(parsedAmount.data)) : null;
  const numericAmount = parseAmount(amount);
  const minMinor = minContributionMinor(pageCurrency);

  const selectedCause = causes.find((c) => c.id === causeId) ?? null;
  const selectedProject = openProjects.find((p) => p.id === projectId) ?? null;
  const destination =
    fund === 'zakat'
      ? 'Family Zakat fund'
      : fund === 'sadaqah'
        ? (selectedCause?.name ?? 'Choose a cause')
        : (selectedProject?.title ?? 'Choose a project');
  const destinationMissing = (fund === 'sadaqah' && !causeId) || (fund === 'project' && !projectId);

  // What the chosen rail actually charges. Card charges the page currency;
  // M-Pesa and bank transfer are KES rails, so a foreign amount is converted
  // to whole shillings at the published rate and the member sees both figures.
  const railCurrency = payWith === 'card' ? pageCurrency : GIVING_CURRENCY;
  let chargeMinor: number | null = null;
  if (amountMinor !== null) {
    if (railCurrency === pageCurrency) chargeMinor = amountMinor;
    else {
      const converted = convertMinor(amountMinor, pageCurrency, railCurrency, rates);
      if (converted !== null) chargeMinor = Math.max(100, Math.round(converted / 100) * 100);
    }
  }
  const convertingRail = railCurrency !== pageCurrency;
  const needsWholeShillings = payWith === 'mpesa' && mpesaAuto && chargeMinor !== null && chargeMinor % 100 !== 0;
  const canSubmit =
    amountMinor !== null &&
    chargeMinor !== null &&
    !destinationMissing &&
    !needsWholeShillings &&
    !channelsQuery.isPending &&
    !currenciesQuery.isPending &&
    !patchCurrency.isPending;

  const create = useMutation({
    mutationFn: async (): Promise<{ created: Contribution; redirectUrl: string | null }> => {
      if (chargeMinor === null) throw new Error('Enter a valid amount.');
      const method: PaymentMethod = payWith === 'mpesa' ? 'MPESA' : payWith === 'card' ? 'CARD' : 'BANK';
      const created = await unwrap(
        await api.POST('/api/giving/contributions', {
          body: {
            fundKind: FUND_BY_TAB[fund],
            ...(fund === 'sadaqah' ? { causeId } : {}),
            ...(fund === 'project' ? { projectId } : {}),
            amountMinor: chargeMinor,
            currency: railCurrency,
            frequency,
            method
          }
        })
      );
      if (method === 'CARD') {
        const started = await unwrap(
          await api.POST('/api/giving/contributions/{id}/payments', {
            params: { path: { id: created.id } },
            body: { channel: 'STRIPE' }
          })
        );
        return { created, redirectUrl: started.redirectUrl ?? null };
      }
      return { created, redirectUrl: null };
    },
    onSuccess: ({ created, redirectUrl }) => {
      setFormError(null);
      markPaid.reset();
      upsertMine(created);
      void queryClient.invalidateQueries({ queryKey: ['giving', 'mine'] });
      void queryClient.invalidateQueries({ queryKey: ['giving', 'queue'] });
      if (redirectUrl) {
        // Leave for Stripe's hosted Checkout page; the gift's sheet reopens on return.
        window.location.assign(redirectUrl);
        return;
      }
      setReturnedFromCheckout(false);
      setPaymentError(null);
      setSheetAutoStart(created.method === 'MPESA' && mpesaAuto);
      setSheetId(created.id);
    },
    onError: (error) => {
      setFormError(apiErrorMessage(error, 'We could not start this gift. Check your connection and try again.'));
    }
  });

  const startPayment = useMutation({
    mutationFn: async ({ id, channel }: { id: string; channel: AutoChannel }): Promise<StartedPayment> =>
      unwrap(
        await api.POST('/api/giving/contributions/{id}/payments', {
          params: { path: { id } },
          body: { channel }
        })
      ),
    onMutate: () => setPaymentError(null),
    onSuccess: (started, vars) => {
      if (started.redirectUrl) {
        window.location.assign(started.redirectUrl);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ['giving', 'contribution', vars.id] });
    },
    onError: (error, vars) => {
      setPaymentError(apiErrorMessage(error, 'That payment could not be started. Try again in a moment.'));
      void queryClient.invalidateQueries({ queryKey: ['giving', 'contribution', vars.id] });
    }
  });

  const markPaid = useMutation({
    mutationFn: async ({
      id,
      paymentReference,
      note
    }: {
      id: string;
      paymentReference: string;
      note?: string;
    }): Promise<Contribution> =>
      unwrap(
        await api.POST('/api/giving/contributions/{id}/paid', {
          params: { path: { id } },
          body: { paymentReference, ...(note !== undefined ? { note } : {}) }
        })
      ),
    onSuccess: (updated) => {
      upsertMine(updated);
      void queryClient.invalidateQueries({ queryKey: ['giving', 'mine'] });
      void queryClient.invalidateQueries({ queryKey: ['giving', 'queue'] });
      void queryClient.invalidateQueries({ queryKey: ['giving', 'contribution', updated.id] });
    }
  });

  const review = useMutation({
    mutationFn: async ({
      id,
      action,
      reason
    }: {
      id: string;
      action: 'confirm' | 'decline';
      reason?: string;
    }): Promise<Contribution> => {
      if (action === 'confirm') {
        return unwrap(await api.POST('/api/giving/contributions/{id}/confirm', { params: { path: { id } } }));
      }
      return unwrap(
        await api.POST('/api/giving/contributions/{id}/decline', {
          params: { path: { id } },
          body: reason !== undefined ? { reason } : {}
        })
      );
    },
    onMutate: () => {
      setReviewError(null);
      setDeclineError(null);
    },
    onSuccess: (row, vars) => {
      setReviewNotice({
        tone: 'success',
        text:
          vars.action === 'confirm'
            ? `Gift confirmed · ${row.receiptNumber ?? row.reference}. ${FUND_KIND_LABELS[row.fundKind]} recorded; the giver has been notified.`
            : `Gift ${row.reference} declined. The giver has been notified to check the reference and try again.`
      });
      setDecliningId(null);
      setDeclineReason('');
      void queryClient.invalidateQueries({ queryKey: ['giving', 'queue'] });
      void queryClient.invalidateQueries({ queryKey: ['giving', 'mine'] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
    onError: (error) => {
      setReviewError(apiErrorMessage(error, 'That review action could not be saved. Try again in a moment.'));
    }
  });

  const sheet = sheetId ? (myContributions.find((c) => c.id === sheetId) ?? null) : null;
  const sheetContribution = detailQuery.data && detailQuery.data.contribution.id === sheetId ? detailQuery.data.contribution : sheet;
  const sheetPayment = detailQuery.data && detailQuery.data.contribution.id === sheetId ? (detailQuery.data.payment ?? null) : null;
  const paidError = markPaid.isError
    ? apiErrorMessage(markPaid.error, 'We could not submit your payment. Check your connection and try again.')
    : null;

  const openSheet = (id: string) => {
    markPaid.reset();
    setPaymentError(null);
    setReturnedFromCheckout(false);
    setSheetAutoStart(false);
    setSheetId(id);
  };

  const closeSheet = () => {
    if (create.isPending || markPaid.isPending || startPayment.isPending) return;
    setSheetId(null);
    setSheetAutoStart(false);
    setReturnedFromCheckout(false);
  };

  const submitContribution = () => {
    if (!canSubmit || amountMinor === null || create.isPending) return;
    setFormError(null);
    create.mutate();
  };

  const beginDecline = (id: string) => {
    setReviewNotice(null);
    setReviewError(null);
    setDecliningId(id);
    setDeclineReason('');
    setDeclineError(null);
  };

  const submitDecline = (id: string) => {
    const parsed = declineFormSchema.safeParse({ reason: declineReason });
    if (!parsed.success) {
      setDeclineError(parsed.error.issues[0]?.message ?? 'Keep the reason under 280 characters.');
      return;
    }
    setDeclineError(null);
    review.mutate({ id, action: 'decline', reason: parsed.data.reason });
  };

  const estimateLabel =
    fund === 'zakat'
      ? zakat.ready
        ? formatMoney(toMinor(zakat.payable), pageCurrency)
        : '—'
      : formatMoney(toMinor(numericAmount), pageCurrency);
  const railRate = pageCurrency !== GIVING_CURRENCY ? rates?.[pageCurrency] : undefined;
  const sheetTitle =
    sheetContribution?.status === 'CONFIRMED'
      ? 'Gift confirmed'
      : sheetContribution?.status === 'AWAITING_CONFIRMATION'
        ? 'Payment submitted'
        : 'Complete your gift';
  const sheetDescription = sheetContribution
    ? `${formatMoneyExact(sheetContribution.amountMinor, sheetContribution.currency)} · ${FUND_KIND_LABELS[sheetContribution.fundKind]} · ${contributionDestination(sheetContribution)}`
    : undefined;

  const payOptions: { id: PayWith; label: string }[] = [
    { id: 'mpesa', label: 'M-Pesa' },
    ...(cardOn ? [{ id: 'card' as const, label: 'Card' }] : []),
    { id: 'bank', label: 'Bank transfer' }
  ];
  const payHint =
    payWith === 'mpesa'
      ? mpesaAuto
        ? 'We send a prompt to your registered M-Pesa number. Enter your PIN and your gift confirms itself — or pay via Paybill or Till instead.'
        : 'Pay by M-Pesa Paybill or Till, then tell us the confirmation code. The treasurer matches it and confirms your gift.'
      : payWith === 'card'
        ? channels.card === 'test'
          ? 'Test mode — no real card is charged. Visa, Mastercard, Apple Pay and Google Pay on Stripe’s secure page.'
          : 'Visa, Mastercard, Apple Pay and Google Pay on Stripe’s secure page. Your gift confirms as soon as the card payment completes.'
        : 'Transfer to the Jammat bank account, then share the transfer reference. The treasurer matches it and confirms your gift.';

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
        <div className="flex flex-wrap gap-1.5">
          <Chip
            active={fund === 'zakat'}
            onClick={() => {
              setFund('zakat');
              setFormError(null);
            }}
          >
            Zakat
          </Chip>
          <Chip
            active={fund === 'sadaqah'}
            onClick={() => {
              setFund('sadaqah');
              setFormError(null);
            }}
          >
            Sadaqah
          </Chip>
          <Chip
            active={fund === 'project'}
            onClick={() => {
              setFund('project');
              setFormError(null);
            }}
          >
            Projects
          </Chip>
        </div>
      </div>

      {isTreasurer ? (
        <Card className="mb-3.5 border-jbj-emerald/20 p-4">
          <CardHead
            title="Treasurer’s queue"
            action={
              <span className="text-[11.5px] font-bold text-jbj-emerald">
                {queue.length} waiting for review
              </span>
            }
          />

          {reviewNotice ? (
            <div className="mb-3">
              <FormAlert tone={reviewNotice.tone}>{reviewNotice.text}</FormAlert>
            </div>
          ) : null}
          {reviewError ? (
            <div className="mb-3">
              <FormAlert>{reviewError}</FormAlert>
            </div>
          ) : null}

          {queueQuery.isPending ? (
            <div className="flex items-center gap-2 py-3 text-[12.5px] font-semibold text-jbj-muted">
              <Spinner className="text-jbj-emerald" /> Loading the treasurer’s queue…
            </div>
          ) : queueQuery.isError && !queueQuery.data ? (
            <>
              <FormAlert>{apiErrorMessage(queueQuery.error, 'We could not load the review queue. Try again in a moment.')}</FormAlert>
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => void queueQuery.refetch()}>
                Try again
              </Button>
            </>
          ) : queue.length === 0 ? (
            <p className="text-[12.5px] leading-relaxed text-jbj-muted">
              No payments are waiting for confirmation. When a member marks a gift as paid, it lands here for you to match. M-Pesa
              prompt and card gifts confirm themselves and never need matching.
            </p>
          ) : (
            <div className="grid gap-2.5">
              {queue.map((row) => (
                <div
                  key={row.id}
                  id={`queue-${row.id}`}
                  className={cn(
                    'rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft p-3.5',
                    queueHighlight === row.id && 'community-comment-flash ring-1 ring-jbj-gold/40'
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <Avatar initials={initialsOf(row.giver.fullName)} size="sm" />
                      <div className="min-w-0">
                        <b className="block truncate text-[13.5px]">{row.giver.fullName}</b>
                        <span className="block truncate text-[11.5px] text-jbj-muted">
                          {row.giver.phone}
                          {row.giver.branch ? ` · ${row.giver.branch}` : ''}
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <b className="font-display text-[22px] leading-none text-jbj-emerald tabular-nums">
                        {formatMoneyExact(row.amountMinor, row.currency)}
                      </b>
                      <span className="mt-1 block text-[11px] text-jbj-muted">
                        {PAYMENT_METHOD_LABELS[row.method]} · {CONTRIBUTION_FREQUENCY_LABELS[row.frequency]}
                      </span>
                    </div>
                  </div>

                  <dl className="mt-2.5 grid gap-x-4 gap-y-1.5 text-[12px] sm:grid-cols-2">
                    <div>
                      <dt className="text-[10px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">Fund · destination</dt>
                      <dd className="mt-0.5 font-semibold">
                        {FUND_KIND_LABELS[row.fundKind]} · {contributionDestination(row)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">Payment reference</dt>
                      <dd className="mt-0.5 font-semibold break-all tabular-nums">{row.paymentReference ?? '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">Gift reference</dt>
                      <dd className="mt-0.5 font-semibold tabular-nums">{row.reference}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">Member marked paid</dt>
                      <dd className="mt-0.5 font-semibold">{formatDateTime(row.paidAt)}</dd>
                    </div>
                  </dl>

                  {row.note ? (
                    <p className="mt-2 rounded-xl border border-jbj-charcoal/8 bg-jbj-surface px-2.5 py-2 text-[11.5px] leading-relaxed text-jbj-muted">
                      <span className="font-bold text-jbj-charcoal">Member note:</span> {row.note}
                    </p>
                  ) : null}

                  {decliningId === row.id ? (
                    <div className="mt-3 rounded-xl border border-jbj-terracotta/25 bg-jbj-surface p-2.5">
                      <label htmlFor={`decline-${row.id}`} className="block text-[11.5px] font-bold text-jbj-charcoal">
                        Why could this payment not be matched? (optional)
                      </label>
                      <Input
                        id={`decline-${row.id}`}
                        className="mt-1.5"
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                        placeholder="e.g. No payment with that code was received."
                        maxLength={280}
                        invalid={Boolean(declineError)}
                      />
                      {declineError ? <p className="mt-1 text-[11.5px] font-semibold text-jbj-terracotta">{declineError}</p> : null}
                      <div className="mt-2 flex justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setDecliningId(null);
                            setDeclineError(null);
                          }}
                          disabled={review.isPending}
                        >
                          Back
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          className="bg-jbj-terracotta shadow-none hover:bg-[#a3402a]"
                          onClick={() => submitDecline(row.id)}
                          disabled={review.isPending}
                        >
                          {review.isPending ? <Spinner /> : null} Decline gift
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="border-jbj-terracotta/30 text-jbj-terracotta hover:bg-jbj-terracotta/5"
                        onClick={() => beginDecline(row.id)}
                        disabled={review.isPending}
                      >
                        Decline
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => review.mutate({ id: row.id, action: 'confirm' })}
                        disabled={review.isPending}
                      >
                        {review.isPending && review.variables?.id === row.id && review.variables.action === 'confirm' ? (
                          <Spinner />
                        ) : (
                          <Check className="h-3 w-3" strokeWidth={2.2} />
                        )}
                        Confirm receipt
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-jbj-muted">
            <ShieldCheck className="mt-px h-3 w-3 shrink-0 text-jbj-emerald" strokeWidth={1.7} />
            Confirm only after matching the payment reference to the Jammat account. Zakat gifts here are visible only to the giver and
            the treasurer.
          </p>
        </Card>
      ) : null}

      {isTreasurer && (flagged.length > 0 || (reviewQuery.isError && !reviewQuery.data)) ? (
        <Card className="mb-3.5 border-jbj-terracotta/25 p-4">
          <CardHead
            title="Needs attention"
            action={<span className="text-[11.5px] font-bold text-jbj-terracotta">{flagged.length} flagged</span>}
          />
          {reviewQuery.isError && !reviewQuery.data ? (
            <>
              <FormAlert>{apiErrorMessage(reviewQuery.error, 'We could not load the flagged payments. Try again in a moment.')}</FormAlert>
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => void reviewQuery.refetch()}>
                Try again
              </Button>
            </>
          ) : (
            <div className="grid gap-2.5">
              {flagged.map((p) => (
                <div key={p.id} className="rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <Avatar initials={initialsOf(p.contribution.giver.fullName)} size="sm" />
                      <div className="min-w-0">
                        <b className="block truncate text-[13.5px]">{p.contribution.giver.fullName}</b>
                        <span className="block truncate text-[11.5px] text-jbj-muted">
                          {p.contribution.giver.phone}
                          {p.contribution.giver.branch ? ` · ${p.contribution.giver.branch}` : ''} ·{' '}
                          {p.channel === 'STRIPE' ? 'Card' : 'M-Pesa'} · {formatDateTime(p.createdAt)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <b className="font-display text-[21px] leading-none text-jbj-terracotta tabular-nums">
                        {formatMoneyExact(p.amountMinor, p.currency)}
                      </b>
                      <span className="mt-1 block text-[11px] text-jbj-muted">
                        {FUND_KIND_LABELS[p.contribution.fundKind]} · {contributionDestination(p.contribution)} · gift {p.contribution.reference}
                      </span>
                    </div>
                  </div>
                  <p className="mt-2 rounded-xl border border-jbj-terracotta/20 bg-jbj-surface px-2.5 py-2 text-[11.5px] leading-relaxed text-[#7a4533]">
                    {p.failureReason ?? 'This payment needs a person to look at it.'}
                  </p>
                  {p.providerRef ? (
                    <div className="mt-1.5 text-[11px] text-jbj-muted">
                      Provider reference <b className="text-jbj-charcoal tabular-nums">{p.providerRef}</b> · gift expected{' '}
                      {formatMoneyExact(p.contribution.amountMinor, p.contribution.currency)} · gift status{' '}
                      {p.contribution.status === 'AWAITING_PAYMENT' ? 'awaiting payment' : p.contribution.status === 'CONFIRMED' ? 'already confirmed' : p.contribution.status.toLowerCase()}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-jbj-muted">
            <ShieldCheck className="mt-px h-3 w-3 shrink-0 text-jbj-emerald" strokeWidth={1.7} />
            Nothing here has touched the ledger. Check the payment in Stripe or the M-Pesa statement, then refund or allocate it with the
            member — these payments wait for a person.
          </p>
        </Card>
      ) : null}

      {isTreasurer ? <MarketPricesPanel /> : null}

      <div className="grid items-start gap-3.5 min-[900px]:grid-cols-[1.45fr_0.75fr]">
        <div className="grid gap-3">
          {fund === 'zakat' ? (
            <Card className="p-4">
              <CardHead
                title="Your zakatable wealth"
                action={
                  <Pill tone={zakat.ready ? 'green' : 'gold'}>
                    {zakat.ready
                      ? zakatMode === 'HANAFI'
                        ? 'Hanafi · lower nisab'
                        : 'Shafi‘i · separate nisab'
                      : 'Waiting for daily prices'}
                  </Pill>
                }
              />

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Madhhab (school of fiqh)"
                  className="inline-flex rounded-full border border-jbj-charcoal/10 bg-jbj-soft p-0.5 text-[11.5px] font-bold"
                >
                  {ZAKAT_MADHHABS.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={zakatMode === mode}
                      onClick={() => setZakatMode(mode)}
                      className={cn(
                        'h-8 cursor-pointer rounded-full px-3.5 transition',
                        zakatMode === mode
                          ? 'bg-jbj-surface text-jbj-emerald shadow-sm'
                          : 'text-jbj-muted hover:text-jbj-charcoal'
                      )}
                    >
                      {ZAKAT_MADHHAB_LABELS[mode]}
                    </button>
                  ))}
                </div>
                <span className="min-w-[200px] flex-1 text-[11px] leading-relaxed text-jbj-muted">
                  The committee has not yet confirmed a madhhab for this calculator. Choose the school you follow; this is an
                  estimate — ask the imam for your case.
                </span>
              </div>

              <p className="mt-2 rounded-xl border border-jbj-gold/30 bg-jbj-gold/8 px-3 py-2 text-[11.5px] leading-relaxed text-[#6b5a3f]">
                {zakatMode === 'HANAFI'
                  ? 'Hanafi: gold, silver (including jewelry) and cash or trade wealth are combined; debts due now are deducted; nisab is tested at the start and end of the hawl.'
                  : 'Shafi‘i: gold, silver and cash or trade wealth are assessed separately; debts are not deducted (the relied-upon view); wealth must stay above nisab through the hawl. Customary jewelry worn regularly is exempt.'}
              </p>

              <div className="mt-3 rounded-xl border border-jbj-charcoal/10 bg-jbj-surface px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[10px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">
                    Daily metal prices ({pageCurrency})
                  </div>
                  <span className="text-[10.5px] text-jbj-muted">Set automatically · no need to type a price</span>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {([market?.gold, market?.silver] as Array<MarketPriceQuote | undefined>).map((quote, index) => {
                    const label = index === 0 ? 'Gold' : 'Silver';
                    const perGram = index === 0 ? goldPerGram : silverPerGram;
                    const showPrice = quote?.available && perGram > 0;
                    const display = showPrice
                      ? new Intl.NumberFormat('en-KE', {
                          style: 'currency',
                          currency: pageCurrency,
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2
                        }).format(perGram)
                      : '—';
                    return (
                      <div key={label} className="rounded-[12px] border border-jbj-charcoal/8 bg-jbj-soft/70 px-3 py-2">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[11.5px] font-bold text-jbj-charcoal">
                            {label} <span className="font-semibold text-jbj-muted">per gram</span>
                          </span>
                          <b className="text-[15px] font-semibold tabular-nums text-jbj-emerald">{display}</b>
                        </div>
                        <div className="mt-1 text-[10.5px] leading-snug text-jbj-muted">
                          {quote ? quoteLine(quote) : marketQuery.isPending ? 'Loading the daily price…' : 'Waiting for the daily snapshot'}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {!dailyPricesReady ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] leading-relaxed text-jbj-muted">
                      {marketQuery.isError
                        ? 'We could not load the daily prices right now.'
                        : 'The daily prices are on their way from the server. This only needs a moment.'}
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => void marketQuery.refetch()} disabled={marketQuery.isFetching}>
                      {marketQuery.isFetching ? <Spinner /> : null}
                      Retry
                    </Button>
                  </div>
                ) : null}
                <p className="mt-2 text-[10.5px] leading-relaxed text-jbj-muted">
                  Prices come from the Jammat’s scheduled daily snapshot (international spot, 24k equivalent) and are converted at
                  the effective KES rate. The treasurer can replace a snapshot with a dated indicative price; ask the imam if your
                  local dealer or jewellery price differs.
                  {usesGoldpriceDev ? (
                    <>
                      {' '}Spot data by{' '}
                      <a
                        href="https://goldprice.dev"
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-jbj-emerald underline decoration-jbj-bronze/40 underline-offset-2 hover:text-jbj-charcoal"
                      >
                        goldprice.dev
                      </a>
                      .
                    </>
                  ) : null}
                </p>
              </div>

              <div className="mt-3 grid gap-2 rounded-xl border border-jbj-charcoal/10 bg-jbj-surface px-3 py-2.5 sm:grid-cols-[minmax(0,200px)_1fr] sm:items-center">
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-bold text-jbj-charcoal">Wealth reached nisab on (optional)</span>
                  <input
                    type="date"
                    value={hawlStart}
                    onChange={(e) => setHawlStart(e.target.value)}
                    aria-label="Date your wealth first reached nisab (hawl start)"
                    className="h-11 w-full rounded-[10px] border border-jbj-charcoal/12 bg-jbj-soft px-2.5 text-base font-semibold text-jbj-charcoal outline-none focus:ring-2 focus:ring-jbj-gold/50"
                  />
                </label>
                <p className="text-[11.5px] leading-relaxed text-jbj-muted">
                  {hawlEndsKey ? (
                    <>
                      <b className="font-semibold text-jbj-charcoal">Hawl completes around {formatDate(hawlEndsKey)}</b> (one lunar
                      year, about {ZAKAT_HAWL_DAYS} days).{' '}
                      {zakatMode === 'HANAFI'
                        ? 'Zakat is due then if your wealth meets nisab at the start and end of the year.'
                        : 'Zakat is due then if your wealth stayed at or above nisab throughout the year.'}
                    </>
                  ) : (
                    'Zakat is due after one lunar year (hawl) of holding wealth at or above nisab. Add the date your wealth first reached nisab to see when it completes.'
                  )}
                </p>
              </div>

              <div className="mt-3 grid gap-x-3 gap-y-2.5 sm:grid-cols-2">
                {visibleZakatInputs.map((item) => (
                  <label key={item.key} className="block">
                    <span className="mb-1 block text-[11px] font-bold text-jbj-charcoal">{item.label}</span>
                    <span className="flex h-11 items-center gap-1.5 rounded-[10px] border border-jbj-charcoal/12 bg-jbj-soft px-3 focus-within:ring-2 focus-within:ring-jbj-gold/50">
                      {item.unit === 'money' ? (
                        <span className="text-[12px] font-bold text-jbj-muted">{currencySymbol(pageCurrency)}</span>
                      ) : null}
                      <input
                        value={figures[item.key]}
                        onChange={(e) =>
                          setFigures((v) => ({
                            ...v,
                            [item.key]: sanitizeDecimalInput(e.target.value, item.unit === 'grams' ? 3 : 2)
                          }))
                        }
                        inputMode="decimal"
                        placeholder="0"
                        aria-label={item.label}
                        className="w-full bg-transparent text-base font-semibold outline-none placeholder:text-jbj-muted"
                      />
                      {item.unit === 'grams' ? <span className="text-[11px] font-semibold text-jbj-muted">g</span> : null}
                    </span>
                    <span className="mt-1 block text-[11px] leading-relaxed text-jbj-muted">{item.hint}</span>
                  </label>
                ))}
              </div>

              {zakatMode === 'SHAFII' ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-jbj-charcoal/10 bg-jbj-soft/70 px-3 py-2.5">
                  <span className="text-[11.5px] font-bold text-jbj-charcoal">Cash &amp; trade follow which nisab?</span>
                  <div
                    role="group"
                    aria-label="Cash nisab basis"
                    className="inline-flex rounded-full border border-jbj-charcoal/10 bg-jbj-surface p-0.5 text-[11px] font-bold"
                  >
                    <button
                      type="button"
                      aria-pressed={cashBasis === 'silver'}
                      onClick={() => setCashBasis('silver')}
                      className={cn(
                        'h-8 cursor-pointer rounded-full px-3 transition',
                        cashBasis === 'silver' ? 'bg-jbj-emerald text-jbj-ivory' : 'text-jbj-muted hover:text-jbj-charcoal'
                      )}
                    >
                      Silver (595 g)
                    </button>
                    <button
                      type="button"
                      aria-pressed={cashBasis === 'gold'}
                      onClick={() => setCashBasis('gold')}
                      className={cn(
                        'h-8 cursor-pointer rounded-full px-3 transition',
                        cashBasis === 'gold' ? 'bg-jbj-emerald text-jbj-ivory' : 'text-jbj-muted hover:text-jbj-charcoal'
                      )}
                    >
                      Gold (85 g)
                    </button>
                  </div>
                  <span className="min-w-[200px] flex-1 text-[11px] leading-relaxed text-jbj-muted">
                    Contemporary Shafi‘i scholars differ on this. Silver gives the lower threshold and includes more wealth for
                    the poor.
                  </span>
                </div>
              ) : null}

              {zakat.ready && zakatMode === 'SHAFII' ? (
                <div className="mt-3 overflow-x-auto rounded-xl border border-jbj-charcoal/10">
                  <table className="w-full min-w-[440px] text-left text-[11.5px]">
                    <thead className="bg-jbj-soft text-[10px] font-extrabold tracking-[0.1em] text-jbj-bronze uppercase">
                      <tr>
                        <th className="px-3 py-2">Pot (assessed separately)</th>
                        <th className="px-3 py-2 text-right">Value</th>
                        <th className="px-3 py-2 text-right">Nisab</th>
                        <th className="px-3 py-2 text-right">Zakat</th>
                      </tr>
                    </thead>
                    <tbody>
                      {zakat.pots.map((p) => (
                        <tr key={p.key} className="border-t border-jbj-charcoal/8">
                          <td className="px-3 py-2">
                            <b className="block text-jbj-charcoal">{p.label}</b>
                            <span className="text-[10.5px] text-jbj-muted">{p.basis}</span>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatMoney(toMinor(p.subject), pageCurrency)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-jbj-muted">
                            {formatMoney(toMinor(p.nisab), pageCurrency)}
                          </td>
                          <td
                            className={cn(
                              'px-3 py-2 text-right font-bold tabular-nums',
                              p.reached ? 'text-jbj-emerald' : 'text-jbj-muted'
                            )}
                          >
                            {p.reached ? formatMoney(toMinor(p.due), pageCurrency) : 'Below nisab'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {!zakat.ready && zakat.problems.length > 0 ? (
                <p className="mt-2 text-[11px] leading-relaxed text-jbj-muted" role="status">
                  {zakat.problems.join(' ')}
                </p>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="max-w-[560px] text-[11px] leading-relaxed text-jbj-muted">
                  An estimate, not a fatwa: {Math.round(ZAKAT_RATE * 1000) / 10}% of zakatable wealth that reaches nisab. Not
                  covered here: pension schemes, crops and livestock, or the exact zakatable assets behind a company — ask the
                  imam. Gold and silver use the daily market snapshot shown above, not a live trading price.
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFigures({ ...EMPTY_ZAKAT_FIGURES });
                    setHawlStart('');
                  }}
                >
                  Reset calculator
                </Button>
              </div>
            </Card>
          ) : fund === 'sadaqah' ? (
            <Card className="p-4">
              <CardHead title="Choose a cause" action={<Pill tone="gold">Voluntary charity</Pill>} />
              {causesQuery.isPending ? (
                <div className="flex items-center gap-2 py-3 text-[12.5px] font-semibold text-jbj-muted">
                  <Spinner className="text-jbj-emerald" /> Loading causes…
                </div>
              ) : causesQuery.isError && !causesQuery.data ? (
                <>
                  <FormAlert>{apiErrorMessage(causesQuery.error, 'We could not load the causes. Try again in a moment.')}</FormAlert>
                  <Button variant="secondary" size="sm" className="mt-3" onClick={() => void causesQuery.refetch()}>
                    Try again
                  </Button>
                </>
              ) : causes.length === 0 ? (
                <p className="text-[12.5px] leading-relaxed text-jbj-muted">
                  No Sadaqah causes are open right now. The committee will publish them here.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {causes.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setCauseId(c.id);
                        setFormError(null);
                      }}
                      aria-pressed={causeId === c.id}
                      className={cn(
                        'cursor-pointer rounded-[14px] border p-3 text-left transition focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none',
                        causeId === c.id
                          ? 'border-jbj-emerald bg-jbj-emerald/5 ring-1 ring-jbj-emerald/30'
                          : 'border-jbj-charcoal/12 bg-jbj-soft hover:border-jbj-bronze/40'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <b className="text-[14px]">{c.name}</b>
                        {causeId === c.id ? <Check className="h-4 w-4 shrink-0 text-jbj-emerald" strokeWidth={2} /> : null}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-jbj-muted">{c.description}</p>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          ) : (
            <Card className="p-4">
              <CardHead title="Choose a project" action={<Pill tone="green">Fundraising</Pill>} />
              {projectsQuery.isPending ? (
                <div className="flex items-center gap-2 py-3 text-[12.5px] font-semibold text-jbj-muted">
                  <Spinner className="text-jbj-emerald" /> Loading projects…
                </div>
              ) : projectsQuery.isError && !projectsQuery.data ? (
                <>
                  <FormAlert>{apiErrorMessage(projectsQuery.error, 'We could not load the projects. Try again in a moment.')}</FormAlert>
                  <Button variant="secondary" size="sm" className="mt-3" onClick={() => void projectsQuery.refetch()}>
                    Try again
                  </Button>
                </>
              ) : openProjects.length === 0 ? (
                <p className="text-[12.5px] leading-relaxed text-jbj-muted">
                  There are no projects open for gifts right now. Completed projects stay in the archive.
                </p>
              ) : (
                <div className="grid gap-2">
                  {openProjects.map((p) => {
                    const pct = p.targetMinor > 0 ? Math.round((p.raisedMinor / p.targetMinor) * 100) : 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setProjectId(p.id);
                          setFormError(null);
                        }}
                        aria-pressed={projectId === p.id}
                        className={cn(
                          'flex cursor-pointer items-center gap-3 rounded-[14px] border p-2.5 text-left transition focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none',
                          projectId === p.id
                            ? 'border-jbj-emerald bg-jbj-emerald/5 ring-1 ring-jbj-emerald/30'
                            : 'border-jbj-charcoal/12 bg-jbj-soft hover:border-jbj-bronze/40'
                        )}
                      >
                        <span
                          className="h-11 w-14 shrink-0 rounded-lg bg-jbj-soft bg-cover bg-center"
                          style={{ backgroundImage: `url(${p.imageUrl ?? '/images/heritage.jpg'})` }}
                        />
                        <span className="min-w-0 flex-1">
                          <b className="block truncate text-[14px]">{p.title}</b>
                          <span className="block truncate text-[11px] text-jbj-muted">
                            {displayKes(p.raisedMinor, currencies, { approx: true })} of {displayKes(p.targetMinor, currencies, { approx: true })} · {pct}% funded
                          </span>
                        </span>
                        {projectId === p.id ? <Check className="h-4 w-4 shrink-0 text-jbj-emerald" strokeWidth={2} /> : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

          <section className="relative overflow-hidden rounded-[20px] bg-gradient-to-br from-jbj-deep via-jbj-emerald to-jbj-forest p-5 text-jbj-ivory">
            <div className="relative">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-sand uppercase">Your estimate</div>
                  <div className="mt-1 font-display text-[48px] leading-[0.9] font-semibold">{estimateLabel}</div>
                </div>
                {fund === 'zakat' && zakat.ready && zakat.payable >= minMinor / 100 ? (
                  <button
                    type="button"
                    onClick={() => setAmount(zakat.payable.toFixed(2))}
                    className="cursor-pointer rounded-full border border-jbj-sand/40 bg-jbj-ivory/10 px-3.5 py-2 text-[12px] font-bold text-jbj-sand transition hover:bg-jbj-ivory/20"
                  >
                    Use this estimate
                  </button>
                ) : null}
              </div>
              <p className="mt-1.5 max-w-[540px] text-[12.5px] leading-relaxed text-jbj-ivory/75">
                {fund === 'zakat'
                  ? !zakat.ready
                    ? (zakat.problems[0] ?? 'Waiting for the daily gold and silver prices.')
                    : zakatMode === 'HANAFI'
                      ? zakat.reached
                        ? `2.5% of ${formatMoney(toMinor(zakat.net), pageCurrency)} net zakatable wealth · nisab ${formatMoney(toMinor(zakat.nisab), pageCurrency)}`
                        : `Below nisab — ${formatMoney(toMinor(Math.max(0, zakat.nisab - zakat.net)), pageCurrency)} more to reach ${formatMoney(toMinor(zakat.nisab), pageCurrency)}`
                      : zakat.payable > 0
                        ? `2.5% of the ${zakat.pots.filter((p) => p.reached).length === 1 ? 'pot' : 'pots'} that reached nisab; each pot is assessed separately.`
                        : 'Below nisab in every pot — no Zakat is due on these figures.'
                  : `${destination} · ${CONTRIBUTION_FREQUENCY_LABELS[frequency]}`}
              </p>
              {fund === 'zakat' && zakat.ready ? (
                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5">
                  {(zakatMode === 'HANAFI'
                    ? [
                        ['Zakatable assets', formatMoney(toMinor(zakat.assets), pageCurrency)],
                        ['Debts due now', `− ${formatMoney(toMinor(zakat.liabilities), pageCurrency)}`],
                        ['Net wealth', formatMoney(toMinor(zakat.net), pageCurrency)]
                      ]
                    : [
                        ['Zakatable assets', formatMoney(toMinor(zakat.assets), pageCurrency)],
                        ['Debts', 'Not deducted'],
                        ['Zakat due', formatMoney(toMinor(zakat.payable), pageCurrency)]
                      ]
                  ).map(([k, v]) => (
                    <div key={k}>
                      <div className="text-[10px] tracking-[0.12em] text-jbj-ivory/45 uppercase">{k}</div>
                      <b className="text-[14px] text-jbj-sand">{v}</b>
                    </div>
                  ))}
                  <div className="ml-auto flex items-end pb-0.5">
                    <span className="text-[10px] tracking-[0.1em] text-jbj-ivory/50 uppercase">{zakat.nisabLabel}</span>
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          <Card className="p-4">
            <CardHead
              title="Your giving history"
              action={
                <span className="text-[11.5px] text-jbj-muted">
                  {myContributions.length} {myContributions.length === 1 ? 'gift' : 'gifts'}
                </span>
              }
            />
            {mineQuery.isPending ? (
              <div className="flex items-center gap-2 py-3 text-[12.5px] font-semibold text-jbj-muted">
                <Spinner className="text-jbj-emerald" /> Loading your gifts…
              </div>
            ) : mineQuery.isError && !mineQuery.data ? (
              <>
                <FormAlert>{apiErrorMessage(mineQuery.error, 'We could not load your giving history. Try again in a moment.')}</FormAlert>
                <Button variant="secondary" size="sm" className="mt-3" onClick={() => void mineQuery.refetch()}>
                  Try again
                </Button>
              </>
            ) : myContributions.length === 0 ? (
              <p className="text-[12.5px] leading-relaxed text-jbj-muted">
                No gifts yet. Your Zakat, Sadaqah and project gifts will appear here with their status and receipts. Only you and the
                treasurer can see them.
              </p>
            ) : (
              <div className="grid gap-2.5">
                {myContributions.map((c) => {
                  const actionable = c.status === 'AWAITING_PAYMENT' || c.status === 'DECLINED';
                  const awaitingCard = c.status === 'AWAITING_PAYMENT' && c.method === 'CARD';
                  const awaitingPrompt = c.status === 'AWAITING_PAYMENT' && c.method === 'MPESA' && mpesaAuto;
                  return (
                    <div key={c.id} className="flex flex-wrap items-start gap-3 rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft p-3.5">
                      <span
                        className={cn(
                          'grid h-9 w-9 shrink-0 place-items-center rounded-full',
                          c.fundKind === 'ZAKAT'
                            ? 'bg-jbj-emerald/10 text-jbj-emerald'
                            : c.status === 'DECLINED'
                              ? 'bg-jbj-terracotta/10 text-jbj-terracotta'
                              : 'bg-jbj-gold/15 text-[#8a5318]'
                        )}
                      >
                        {c.fundKind === 'ZAKAT' ? (
                          <Landmark className="h-4 w-4" strokeWidth={1.7} />
                        ) : c.method === 'CARD' ? (
                          <CreditCard className="h-4 w-4" strokeWidth={1.7} />
                        ) : (
                          <Heart className="h-4 w-4" strokeWidth={1.7} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <b className="text-[13.5px]">{contributionDestination(c)}</b>
                          <Pill tone={statusTone(c.status)}>{CONTRIBUTION_STATUS_LABELS[c.status]}</Pill>
                        </div>
                        <div className="mt-0.5 text-[11.5px] leading-relaxed text-jbj-muted">
                          {FUND_KIND_LABELS[c.fundKind]} · {formatDate(c.createdAt)} · {PAYMENT_METHOD_LABELS[c.method]} · Ref{' '}
                          <span className="tabular-nums">{c.reference}</span>
                        </div>
                        {c.status === 'AWAITING_CONFIRMATION' ? (
                          <div className="mt-0.5 text-[11.5px] text-jbj-muted">
                            Payment ref <b className="text-jbj-charcoal">{c.paymentReference}</b> · waiting for the treasurer
                          </div>
                        ) : null}
                        {c.status === 'CONFIRMED' && c.receiptNumber ? (
                          <div className="mt-0.5 text-[11.5px] font-semibold text-jbj-emerald">
                            Receipt {c.receiptNumber} · {c.channel === 'MANUAL' ? 'confirmed by the treasurer' : 'confirmed automatically'}
                          </div>
                        ) : null}
                        {c.status === 'DECLINED' ? (
                          <div className="mt-0.5 text-[11.5px] leading-relaxed text-jbj-terracotta">
                            Could not be matched{c.declineReason ? `: ${c.declineReason}` : '. Check the reference and submit again.'}
                          </div>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <b className="font-display text-[20px] leading-none tabular-nums">
                          {formatMoneyExact(c.amountMinor, c.currency)}
                        </b>
                        <Button variant={actionable ? 'primary' : 'secondary'} size="sm" onClick={() => openSheet(c.id)}>
                          {c.status === 'AWAITING_PAYMENT'
                            ? awaitingCard
                              ? 'Pay by card'
                              : awaitingPrompt
                                ? 'Pay with M-Pesa'
                                : 'I have paid'
                            : c.status === 'DECLINED'
                              ? 'Submit reference'
                              : c.status === 'AWAITING_CONFIRMATION'
                                ? 'View'
                                : 'Receipt'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-jbj-muted">
              <Eye className="mt-px h-3 w-3 shrink-0 text-jbj-emerald" strokeWidth={1.7} />
              Private to you and the treasurer. No public amounts, no leaderboards.
            </p>
          </Card>
        </div>

        <aside className="grid content-start gap-3">
          <Card className="p-4">
            <CardHead
              title={fund === 'zakat' ? 'Pay Zakat now' : fund === 'sadaqah' ? 'Give Sadaqah' : 'Contribute'}
              action={
                supportedCurrencies.length > 1 ? (
                  <select
                    aria-label="Currency"
                    value={pageCurrency}
                    onChange={(e) => changeCurrency(e.target.value)}
                    disabled={patchCurrency.isPending}
                    className="cursor-pointer rounded-full border border-jbj-emerald/20 bg-jbj-emerald/8 px-2.5 py-1 text-[10.5px] font-extrabold tracking-[0.07em] text-jbj-emerald uppercase outline-none focus-visible:ring-2 focus-visible:ring-jbj-gold disabled:cursor-wait"
                  >
                    {supportedCurrencies.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Pill tone="green">{pageCurrency}</Pill>
                )
              }
            />
            <label className="block">
              <span className="mb-1 block text-[10px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">
                Amount ({pageCurrency})
              </span>
              <span
                className={cn(
                  'flex items-center gap-1.5 rounded-[10px] border bg-jbj-soft px-3 py-2.5 focus-within:ring-2 focus-within:ring-jbj-gold/50',
                  amountError ? 'border-jbj-terracotta/40' : 'border-jbj-charcoal/12'
                )}
              >
                <span className="text-[13px] font-bold text-jbj-muted">{currencySymbol(pageCurrency)}</span>
                <input
                  value={amount}
                  onChange={(e) => {
                    setAmount(sanitizeAmountInput(e.target.value));
                    if (formError) setFormError(null);
                  }}
                  inputMode="decimal"
                  aria-label={`Amount in ${CURRENCY_LABELS[pageCurrency] ?? pageCurrency}`}
                  aria-invalid={Boolean(amountError)}
                  className="w-full bg-transparent text-[15px] font-bold outline-none"
                />
              </span>
            </label>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {quickAmountsFor(pageCurrency).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => {
                    setAmount(String(a));
                    if (formError) setFormError(null);
                  }}
                  className={cn(
                    'cursor-pointer rounded-lg border px-1 py-1.5 text-[12px] font-bold transition',
                    numericAmount === a
                      ? 'border-jbj-emerald bg-jbj-emerald text-jbj-ivory'
                      : 'border-jbj-charcoal/12 bg-jbj-soft text-jbj-emerald hover:border-jbj-bronze/40'
                  )}
                >
                  {a.toLocaleString('en-KE')}
                </button>
              ))}
            </div>
            {amountError ? <p className="mt-1.5 text-[11px] font-semibold text-jbj-terracotta">{amountError}</p> : null}

            <div className="mt-3">
              <Field label="Frequency" htmlFor="give-frequency">
                <Select
                  id="give-frequency"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as ContributionFrequency)}
                >
                  {CONTRIBUTION_FREQUENCIES.map((f) => (
                    <option key={f} value={f}>
                      {CONTRIBUTION_FREQUENCY_LABELS[f]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="mt-3">
              <div className="mb-1 text-[10px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">Pay with</div>
              <div className={cn('grid gap-1.5', payOptions.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
                {payOptions.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setPayWith(m.id);
                      if (formError) setFormError(null);
                    }}
                    aria-pressed={payWith === m.id}
                    className={cn(
                      'cursor-pointer rounded-[10px] border px-1.5 py-2 text-[11.5px] font-bold transition',
                      payWith === m.id
                        ? 'border-jbj-emerald bg-jbj-emerald/5 text-jbj-emerald ring-1 ring-jbj-emerald/30'
                        : 'border-jbj-charcoal/12 bg-jbj-soft hover:border-jbj-bronze/40'
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-jbj-muted">{payHint}</p>
              {payWith === 'card' && channels.card === 'test' ? (
                <p className="mt-1 text-[11px] leading-relaxed text-[#8a5318]">
                  Stripe test mode is on. Use card 4242 4242 4242 4242 with any future date and any CVC; no money moves.
                </p>
              ) : null}
              {convertingRail && chargeMinor !== null && amountMinor !== null ? (
                <p className="mt-1.5 flex items-start gap-1.5 rounded-[10px] border border-jbj-gold/30 bg-jbj-gold/10 px-2.5 py-2 text-[11px] leading-relaxed text-[#6b5a3f]">
                  <RefreshCw className="mt-px h-3 w-3 shrink-0" strokeWidth={1.8} />
                  <span>
                    {payWith === 'mpesa' ? 'M-Pesa' : 'Bank transfer'} is in Kenyan shillings. You will pay{' '}
                    <b className="text-jbj-charcoal">{formatMoney(chargeMinor, GIVING_CURRENCY)}</b> (≈{' '}
                    {formatMoneyExact(amountMinor, pageCurrency)} at KES {railRate}/{pageCurrency}).
                  </span>
                </p>
              ) : null}
            </div>

            {formError ? (
              <div className="mt-3">
                <FormAlert>{formError}</FormAlert>
              </div>
            ) : null}

            <Button
              variant="primary"
              className="mt-3 w-full py-3"
              disabled={!canSubmit || create.isPending}
              onClick={submitContribution}
            >
              {create.isPending ? <Spinner /> : null} Continue{chargeMinor !== null ? ` · ${formatMoney(chargeMinor, railCurrency)}` : ''}{' '}
              <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
            </Button>
            {paymentError && !sheetId ? (
              <p className="mt-1.5 text-center text-[11px] text-jbj-terracotta">{paymentError}</p>
            ) : null}
            {destinationMissing ? (
              <p className="mt-1.5 text-center text-[11px] text-jbj-terracotta">
                {fund === 'sadaqah' ? 'Choose a Sadaqah cause first.' : 'Choose a project first.'}
              </p>
            ) : needsWholeShillings ? (
              <p className="mt-1.5 text-center text-[11px] text-jbj-terracotta">
                M-Pesa prompts are in whole shillings. Round the amount, or pay by card or bank transfer.
              </p>
            ) : payWith === 'card' && create.isPending ? (
              <p className="mt-2.5 text-center text-[11px] text-jbj-muted">Opening Stripe’s secure card page…</p>
            ) : (
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-jbj-muted">
                <Lock className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> Receipt issued in-app when the gift is confirmed · Zakat
                stays separate
              </div>
            )}
          </Card>

          <Card className="p-4">
            <CardHead title="How it is used" />
            <p className="text-[12px] leading-relaxed text-[#3d3f37]">
              {fund === 'zakat'
                ? 'Zakat is distributed only to the eight categories named in the Qur’an (Sūrah At-Tawbah 9:60). It is never used for project costs or administration.'
                : 'Every gift is recorded against its destination with a receipt. Only you and the treasurer can see the detail.'}
            </p>
            <div className="mt-2.5 grid gap-1.5 text-[11.5px] text-jbj-muted">
              <span className="flex items-center gap-1.5">
                <Eye className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> Visible only to you and the treasurer
              </span>
              <span className="flex items-center gap-1.5">
                <Heart className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> No public amounts, no leaderboards
              </span>
              <span className="flex items-center gap-1.5">
                <Landmark className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} />
                {mpesaAuto && cardOn
                  ? 'M-Pesa prompt, card and bank · manual Paybill/Till always available'
                  : cardOn
                    ? 'Card and manual M-Pesa or bank · confirmed by card or the treasurer'
                    : mpesaAuto
                      ? 'M-Pesa prompt and manual Paybill or bank'
                      : 'M-Pesa and bank transfer · confirmed by the treasurer'}
              </span>
            </div>
          </Card>

          <Card className="border-jbj-gold/25 bg-jbj-soft p-4">
            <Eyebrow>A quiet habit</Eyebrow>
            <p className="font-display text-[19px] leading-[1.15] font-medium">“Charity does not decrease wealth…”</p>
            <div className="mt-1.5 text-[11.5px] text-jbj-muted">The Prophet ﷺ · Sahih Muslim 2588</div>
          </Card>
        </aside>
      </div>

      <Dialog
        open={sheetContribution !== null}
        onOpenChange={(open) => {
          if (!open) closeSheet();
        }}
      >
        {sheetContribution ? (
          <DialogContent title={sheetTitle} description={sheetDescription} className="max-w-[470px]">
            <SheetBody
              key={sheetContribution.id}
              contribution={sheetContribution}
              payment={sheetPayment}
              channels={channels}
              returnedFromCheckout={returnedFromCheckout}
              autoStart={sheetAutoStart}
              paymentPending={startPayment.isPending}
              paymentError={paymentError}
              instructions={instructionsQuery.data}
              instructionsLoading={instructionsQuery.isPending}
              instructionsError={instructionsQuery.isError && !instructionsQuery.data}
              onRetryInstructions={() => void instructionsQuery.refetch()}
              onStartPayment={(channel) => {
                if (startPayment.isPending || !sheetContribution) return;
                startPayment.mutate({ id: sheetContribution.id, channel });
              }}
              onSubmitPaid={(values) => {
                if (!sheetContribution) return;
                markPaid.mutate({ id: sheetContribution.id, ...values });
              }}
              paidPending={markPaid.isPending}
              paidError={paidError}
              onClose={closeSheet}
              profilePhone={user?.phone ?? null}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}
