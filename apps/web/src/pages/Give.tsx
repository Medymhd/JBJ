import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Check,
  Copy,
  Eye,
  Heart,
  Landmark,
  Lock,
  RefreshCw,
  ShieldCheck
} from 'lucide-react';
import {
  CONTRIBUTION_FREQUENCIES,
  CONTRIBUTION_FREQUENCY_LABELS,
  CONTRIBUTION_STATUS_LABELS,
  FUND_KIND_LABELS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  apiErrorMessage,
  declineFormSchema,
  giftAmountSchema,
  paidFormSchema,
  type ContributionFrequency,
  type ContributionStatus,
  type FundKind,
  type PaymentMethod
} from '@jbj/shared';
import { Dialog, DialogContent, Field, FormAlert, Input, Select, Spinner, Textarea } from '@jbj/ui';
import { Avatar, Button, Card, CardHead, Chip, Eyebrow, Pill, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatDateTime, formatMoney, formatMoneyExact, initialsOf } from '../lib/format';
import type { Cause, Contribution, PaymentInstructions, ProjectSummary, TreasurerContribution } from '../lib/types';

type FundTab = 'zakat' | 'sadaqah' | 'project';
type FieldKey = 'cash' | 'bank' | 'gold' | 'silver' | 'investments' | 'business' | 'owed' | 'liabilities';
type Notice = { tone: 'success' | 'error'; text: string };

const FUND_BY_TAB: Record<FundTab, FundKind> = {
  zakat: 'ZAKAT',
  sadaqah: 'SADAQAH',
  project: 'PROJECT'
};

/* Nisab reference prices in GBP, kept as a transparent estimate for the concept. */
const SILVER_PER_GRAM = 1.09;
const SILVER_NISAB_GRAMS = 612.36;
const GOLD_PER_GRAM = 115.41;
const GOLD_NISAB_GRAMS = 85;
const SILVER_NISAB = SILVER_PER_GRAM * SILVER_NISAB_GRAMS;
const GOLD_NISAB = GOLD_PER_GRAM * GOLD_NISAB_GRAMS;

const fields: { key: FieldKey; label: string; hint: string }[] = [
  { key: 'cash', label: 'Cash in hand', hint: 'Notes and coins you hold' },
  { key: 'bank', label: 'Bank balances', hint: 'Current and savings accounts' },
  { key: 'gold', label: 'Gold value', hint: 'Market value of gold you own' },
  { key: 'silver', label: 'Silver value', hint: 'Market value of silver you own' },
  { key: 'investments', label: 'Investments', hint: 'Shares, funds and crypto at market value' },
  { key: 'business', label: 'Business assets', hint: 'Stock and trade assets held for sale' },
  { key: 'owed', label: 'Money owed to you', hint: 'Loans you expect to be repaid' },
  { key: 'liabilities', label: 'Deductible liabilities', hint: 'Debts and obligations due now' }
];

function parseAmount(value: string) {
  const n = Number(value.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function sanitizeAmountInput(raw: string) {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  if (rest.length === 0) return whole ?? '';
  const decimals = rest.join('').slice(0, 2);
  return `${whole ?? ''}.${decimals}`;
}

function toMinor(pounds: number) {
  return Math.round(pounds * 100);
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
  instructions,
  isLoading,
  isError,
  onRetry
}: {
  method: PaymentMethod;
  reference: string;
  instructions: PaymentInstructions | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const rows: { label: string; value: string; copy?: boolean }[] = [];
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

  const note =
    method === 'MPESA'
      ? instructions?.paybill && instructions?.till
        ? 'Use your JBJ reference as the account number for Paybill. For Till there is no account number — keep the reference for the form below.'
        : instructions?.paybill
          ? 'Use your JBJ reference as the account number.'
          : 'Keep your JBJ reference for the form below.'
      : 'Quote your JBJ reference on the transfer.';

  return (
    <div className="mt-3 rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">How to pay</span>
        <Pill tone="green">{PAYMENT_METHOD_LABELS[method]}</Pill>
      </div>

      <div className="mt-2 grid">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3 border-b border-jbj-charcoal/8 py-2">
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold tracking-[0.08em] text-jbj-muted uppercase">{row.label}</div>
              <div className="text-[14px] font-bold break-words text-jbj-charcoal tabular-nums">{row.value}</div>
            </div>
            {row.copy ? <CopyButton value={row.value} label={row.label} /> : null}
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 py-2">
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold tracking-[0.08em] text-jbj-muted uppercase">JBJ reference</div>
            <div className="text-[14px] font-bold text-jbj-charcoal tabular-nums">{reference}</div>
          </div>
          <CopyButton value={reference} label="JBJ reference" />
        </div>
      </div>

      {isLoading ? (
        <div className="mt-1 flex items-center gap-2 rounded-xl bg-jbj-surface px-3 py-2 text-[11.5px] font-semibold text-jbj-muted">
          <Spinner className="text-jbj-emerald" /> Loading payment details…
        </div>
      ) : isError ? (
        <div className="mt-1">
          <FormAlert>
            We could not load the payment details right now. Try again before sending money.
          </FormAlert>
          <Button variant="secondary" size="sm" className="mt-2" onClick={onRetry}>
            <RefreshCw className="h-3 w-3" strokeWidth={1.8} /> Try again
          </Button>
        </div>
      ) : !instructions ? null : rows.length === 0 ? (
        <p className="mt-1 rounded-xl border border-jbj-gold/30 bg-jbj-gold/10 px-3 py-2 text-[11.5px] leading-relaxed text-[#6b5a3f]">
          {method === 'MPESA'
            ? 'M-Pesa details have not been published yet. The treasurer will publish the Paybill or Till number — please check back shortly or contact the committee.'
            : 'Bank details have not been published yet. The treasurer will publish the account to pay — please check back shortly or contact the committee.'}
        </p>
      ) : (
        <p className="mt-1 text-[11px] leading-relaxed text-jbj-muted">{note}</p>
      )}
    </div>
  );
}

function SheetBody({
  contribution,
  instructions,
  instructionsLoading,
  instructionsError,
  onRetryInstructions,
  onSubmitPaid,
  paidPending,
  paidError,
  onClose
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
}) {
  const [paymentReference, setPaymentReference] = useState('');
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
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

  if (contribution.status === 'CONFIRMED') {
    const receipt = contribution.receiptNumber ?? `RCPT-${contribution.reference}`;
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
            Confirmed {formatDate(contribution.confirmedAt)} · reference {contribution.reference}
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

  if (contribution.status === 'AWAITING_CONFIRMATION') {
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

      <SheetSummary contribution={contribution} />

      <InstructionsBlock
        method={contribution.method}
        reference={contribution.reference}
        instructions={instructions}
        isLoading={instructionsLoading}
        isError={instructionsError}
        onRetry={onRetryInstructions}
      />

      <form className="mt-3 grid gap-3" onSubmit={submit} noValidate>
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
        {formError ? <FormAlert>{formError}</FormAlert> : null}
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
          This tells the treasurer you have sent the payment. Your gift shows as confirmed — with a receipt number — only after they
          match it.
        </p>
      </form>
    </>
  );
}

/* ---------------------------------- page ---------------------------------- */

export default function Give() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const isTreasurer = user?.role === 'TREASURER';

  const paramProject = params.get('project');
  const paramAmount = params.get('amount');
  const initialFund: FundTab = paramProject ? 'project' : 'zakat';
  function initialAmount(): string {
    const n = Number(paramAmount);
    if (paramAmount && Number.isFinite(n) && n >= 1) return sanitizeAmountInput(paramAmount);
    return '175';
  }

  const [fund, setFund] = useState<FundTab>(initialFund);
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
  const [amount, setAmount] = useState(initialAmount);
  const [causeId, setCauseId] = useState('');
  const [projectId, setProjectId] = useState(paramProject ?? '');
  const [frequency, setFrequency] = useState<ContributionFrequency>('ONE_OFF');
  const [method, setMethod] = useState<PaymentMethod>('MPESA');
  const [formError, setFormError] = useState<string | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);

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

  const causes = useMemo(() => causesQuery.data ?? [], [causesQuery.data]);
  const openProjects = useMemo(
    () => (projectsQuery.data ?? []).filter((p) => p.status !== 'COMPLETED'),
    [projectsQuery.data]
  );
  const myContributions = useMemo(() => mineQuery.data ?? [], [mineQuery.data]);
  const queue = useMemo(() => queueQuery.data ?? [], [queueQuery.data]);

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

  const zakat = useMemo(() => {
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

  const parsedAmount = giftAmountSchema.safeParse(amount);
  const amountError = parsedAmount.success ? null : (parsedAmount.error.issues[0]?.message ?? 'Enter a valid amount.');
  const amountMinor = parsedAmount.success ? toMinor(Number(parsedAmount.data)) : null;
  const numericAmount = parseAmount(amount);

  const selectedCause = causes.find((c) => c.id === causeId) ?? null;
  const selectedProject = openProjects.find((p) => p.id === projectId) ?? null;
  const destination =
    fund === 'zakat'
      ? 'Family Zakat fund'
      : fund === 'sadaqah'
        ? (selectedCause?.name ?? 'Choose a cause')
        : (selectedProject?.title ?? 'Choose a project');
  const destinationMissing = (fund === 'sadaqah' && !causeId) || (fund === 'project' && !projectId);
  const canSubmit = amountMinor !== null && !destinationMissing;

  const upsertMine = (row: Contribution) => {
    queryClient.setQueryData<Contribution[]>(['giving', 'mine'], (old) => {
      const list = old ?? [];
      return list.some((c) => c.id === row.id) ? list.map((c) => (c.id === row.id ? row : c)) : [row, ...list];
    });
  };

  const create = useMutation({
    mutationFn: async (body: {
      fundKind: FundKind;
      causeId?: string;
      projectId?: string;
      amountMinor: number;
      frequency: ContributionFrequency;
      method: PaymentMethod;
    }): Promise<Contribution> => unwrap(await api.POST('/api/giving/contributions', { body })),
    onSuccess: (created) => {
      setFormError(null);
      markPaid.reset();
      upsertMine(created);
      void queryClient.invalidateQueries({ queryKey: ['giving', 'mine'] });
      void queryClient.invalidateQueries({ queryKey: ['giving', 'queue'] });
      setSheetId(created.id);
    },
    onError: (error) => {
      setFormError(apiErrorMessage(error, 'We could not start this gift. Try again in a moment.'));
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
    },
    onError: (error) => {
      setReviewError(apiErrorMessage(error, 'That review action could not be saved. Try again in a moment.'));
    }
  });

  const sheet = sheetId ? (myContributions.find((c) => c.id === sheetId) ?? null) : null;
  const paidError = markPaid.isError
    ? apiErrorMessage(markPaid.error, 'We could not submit your payment. Try again in a moment.')
    : null;

  const openSheet = (id: string) => {
    markPaid.reset();
    setSheetId(id);
  };

  const submitContribution = () => {
    if (!canSubmit || amountMinor === null || create.isPending) return;
    setFormError(null);
    create.mutate({
      fundKind: FUND_BY_TAB[fund],
      ...(fund === 'sadaqah' ? { causeId } : {}),
      ...(fund === 'project' ? { projectId } : {}),
      amountMinor,
      frequency,
      method
    });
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

  const estimateLabel = fund === 'zakat' ? formatMoney(toMinor(zakat.payable), 'GBP') : formatMoney(toMinor(numericAmount), 'GBP');
  const sheetTitle =
    sheet?.status === 'CONFIRMED'
      ? 'Gift confirmed'
      : sheet?.status === 'AWAITING_CONFIRMATION'
        ? 'Payment submitted'
        : 'Complete your gift';
  const sheetDescription = sheet
    ? `${formatMoneyExact(sheet.amountMinor, sheet.currency)} · ${FUND_KIND_LABELS[sheet.fundKind]} · ${contributionDestination(sheet)}`
    : undefined;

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
                {queue.length} waiting {queue.length === 1 ? 'for review' : 'for review'}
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
              No payments are waiting for confirmation. When a member marks a gift as paid, it lands here for you to match.
            </p>
          ) : (
            <div className="grid gap-2.5">
              {queue.map((row) => (
                <div key={row.id} className="rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft p-3.5">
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

      <div className="grid items-start gap-3.5 min-[900px]:grid-cols-[1.45fr_0.75fr]">
        <div className="grid gap-3">
          {fund === 'zakat' ? (
            <Card className="p-4">
              <CardHead
                title="Your zakatable wealth"
                action={
                  <Pill tone="green">
                    {basis === 'silver' ? 'Silver' : 'Gold'} nisab · {formatMoneyExact(toMinor(zakat.nisab), 'GBP')}
                  </Pill>
                }
              />
              <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2">
                {fields.map((f) => (
                  <label key={f.key} className="block">
                    <span className="mb-1 block text-[10px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">{f.label}</span>
                    <span className="flex items-center gap-1.5 rounded-[10px] border border-jbj-charcoal/12 bg-jbj-soft px-2.5 py-2 focus-within:ring-2 focus-within:ring-jbj-gold/50">
                      <span className="text-[12.5px] text-jbj-muted">£</span>
                      <input
                        value={values[f.key]}
                        onChange={(e) => setValues((v) => ({ ...v, [f.key]: sanitizeAmountInput(e.target.value) }))}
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
                <span className="text-[11.5px] text-jbj-muted">
                  Estimate: 2.5% of net wealth above nisab. Silver nisab uses 612.36 g at £{SILVER_PER_GRAM.toFixed(2)}/g.
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setValues({ cash: '', bank: '', gold: '', silver: '', investments: '', business: '', owed: '', liabilities: '' })
                  }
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
                            {formatMoney(p.raisedMinor, p.currency)} of {formatMoney(p.targetMinor, p.currency)} · {pct}% funded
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
                {fund === 'zakat' && zakat.payable >= 1 ? (
                  <button
                    type="button"
                    onClick={() => setAmount(zakat.payable.toFixed(2))}
                    className="cursor-pointer rounded-full border border-jbj-sand/40 bg-jbj-ivory/10 px-3 py-1.5 text-[11.5px] font-bold text-jbj-sand transition hover:bg-jbj-ivory/20"
                  >
                    Use {formatMoney(toMinor(zakat.payable), 'GBP')}
                  </button>
                ) : null}
              </div>
              <p className="mt-1 text-[12.5px] text-jbj-ivory/70">
                {fund === 'zakat'
                  ? zakat.reached
                    ? `2.5% of ${formatMoney(toMinor(zakat.net), 'GBP')} net zakatable wealth · nisab reached`
                    : `Below nisab — ${formatMoney(toMinor(Math.max(0, zakat.nisab - zakat.net)), 'GBP')} more to reach the threshold`
                  : `${destination} · ${CONTRIBUTION_FREQUENCY_LABELS[frequency]}`}
              </p>
              {fund === 'zakat' ? (
                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5">
                  {[
                    ['Assets', formatMoney(toMinor(zakat.assets), 'GBP')],
                    ['Liabilities', `− ${formatMoney(toMinor(zakat.liabilities), 'GBP')}`],
                    ['Net wealth', formatMoney(toMinor(zakat.net), 'GBP')]
                  ].map(([k, v]) => (
                    <div key={k}>
                      <div className="text-[10px] tracking-[0.12em] text-jbj-ivory/45 uppercase">{k}</div>
                      <b className="text-[14px] text-jbj-sand">{v}</b>
                    </div>
                  ))}
                  <div className="ml-auto flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBasis('silver')}
                      aria-pressed={basis === 'silver'}
                      className={cn(
                        'cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-extrabold tracking-wide uppercase transition',
                        basis === 'silver' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-ivory/10 text-jbj-ivory/70 hover:bg-jbj-ivory/20'
                      )}
                    >
                      Silver nisab
                    </button>
                    <button
                      type="button"
                      onClick={() => setBasis('gold')}
                      aria-pressed={basis === 'gold'}
                      className={cn(
                        'cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-extrabold tracking-wide uppercase transition',
                        basis === 'gold' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-ivory/10 text-jbj-ivory/70 hover:bg-jbj-ivory/20'
                      )}
                    >
                      Gold nisab
                    </button>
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
                          <div className="mt-0.5 text-[11.5px] font-semibold text-jbj-emerald">Receipt {c.receiptNumber}</div>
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
                        <Button
                          variant={actionable ? 'primary' : 'secondary'}
                          size="sm"
                          onClick={() => openSheet(c.id)}
                        >
                          {c.status === 'AWAITING_PAYMENT'
                            ? 'I have paid'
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
              action={<Pill tone="green">GBP</Pill>}
            />
            <label className="block">
              <span className="mb-1 block text-[10px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">Amount (GBP)</span>
              <span
                className={cn(
                  'flex items-center gap-1.5 rounded-[10px] border bg-jbj-soft px-3 py-2.5 focus-within:ring-2 focus-within:ring-jbj-gold/50',
                  amountError ? 'border-jbj-terracotta/40' : 'border-jbj-charcoal/12'
                )}
              >
                <span className="text-jbj-muted">£</span>
                <input
                  value={amount}
                  onChange={(e) => {
                    setAmount(sanitizeAmountInput(e.target.value));
                    if (formError) setFormError(null);
                  }}
                  inputMode="decimal"
                  aria-label="Amount in pounds"
                  aria-invalid={Boolean(amountError)}
                  className="w-full bg-transparent text-[15px] font-bold outline-none"
                />
              </span>
            </label>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {[25, 50, 100, 250].map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => {
                    setAmount(String(a));
                    if (formError) setFormError(null);
                  }}
                  className={cn(
                    'cursor-pointer rounded-lg border px-1 py-1.5 text-[12.5px] font-bold transition',
                    numericAmount === a
                      ? 'border-jbj-emerald bg-jbj-emerald text-jbj-ivory'
                      : 'border-jbj-charcoal/12 bg-jbj-soft text-jbj-emerald hover:border-jbj-bronze/40'
                  )}
                >
                  £{a}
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
              <div className="grid grid-cols-2 gap-1.5">
                {PAYMENT_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    aria-pressed={method === m}
                    className={cn(
                      'cursor-pointer rounded-[10px] border px-2 py-2 text-[11.5px] font-bold transition',
                      method === m
                        ? 'border-jbj-emerald bg-jbj-emerald/5 text-jbj-emerald ring-1 ring-jbj-emerald/30'
                        : 'border-jbj-charcoal/12 bg-jbj-soft hover:border-jbj-bronze/40'
                    )}
                  >
                    {PAYMENT_METHOD_LABELS[m]}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-jbj-muted">
                {method === 'MPESA'
                  ? 'Pay by M-Pesa Paybill or Till, then tell us the confirmation code. The treasurer matches it and confirms your gift.'
                  : 'Transfer to the Jammat bank account, then share the transfer reference. The treasurer matches it and confirms your gift.'}
              </p>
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
              {create.isPending ? <Spinner /> : null} Continue{amountMinor !== null ? ` · ${formatMoney(amountMinor, 'GBP')}` : ''}{' '}
              <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
            </Button>
            {destinationMissing ? (
              <p className="mt-1.5 text-center text-[11px] text-jbj-terracotta">
                {fund === 'sadaqah' ? 'Choose a Sadaqah cause first.' : 'Choose a project first.'}
              </p>
            ) : (
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-jbj-muted">
                <Lock className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> Receipt issued in-app when the treasurer confirms ·
                Zakat stays separate
              </div>
            )}
          </Card>

          <Card className="p-4">
            <CardHead title="How it is used" />
            <p className="text-[12px] leading-relaxed text-[#3d3f37]">
              {fund === 'zakat'
                ? 'Zakat is distributed only to the eight categories named in the Qur’an. It is never used for project costs or administration.'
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
                <Landmark className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> Manual Paybill/Till/bank giving at v1
              </span>
            </div>
          </Card>

          <Card className="border-jbj-gold/25 bg-jbj-soft p-4">
            <Eyebrow>A quiet habit</Eyebrow>
            <p className="font-display text-[19px] leading-[1.15] font-medium">“Charity does not decrease wealth.”</p>
            <div className="mt-1.5 text-[11.5px] text-jbj-muted">Sahih Muslim 2588</div>
          </Card>
        </aside>
      </div>

      <Dialog
        open={sheet !== null}
        onOpenChange={(open) => {
          if (!open && !markPaid.isPending) setSheetId(null);
        }}
      >
        {sheet ? (
          <DialogContent title={sheetTitle} description={sheetDescription} className="max-w-[460px]">
            <SheetBody
              key={`${sheet.id}:${sheet.status}`}
              contribution={sheet}
              instructions={instructionsQuery.data}
              instructionsLoading={instructionsQuery.isPending}
              instructionsError={instructionsQuery.isError && !instructionsQuery.data}
              onRetryInstructions={() => void instructionsQuery.refetch()}
              onSubmitPaid={(values) => markPaid.mutate({ id: sheet.id, ...values })}
              paidPending={markPaid.isPending}
              paidError={paidError}
              onClose={() => {
                if (!markPaid.isPending) setSheetId(null);
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}
