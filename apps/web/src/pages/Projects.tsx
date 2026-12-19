import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Plus, Trash2, X } from 'lucide-react';
import {
  PROPOSAL_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
  apiErrorMessage,
  projectProposalSchema,
  proposalNoteSchema
} from '@jbj/shared';
import { Button, Dialog, DialogClose, DialogContent, FormAlert, Spinner, Textarea } from '@jbj/ui';
import { Avatar, Card, Chip, PageHead, Pill, Progress, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { displayKes, useCurrencies } from '../lib/currencies';
import { timeAgo } from '../lib/format';
import type { ProjectProposal, ProjectProposalList, ProjectSummary, Role } from '../lib/types';

const filters = [
  { id: 'all', label: 'All projects' },
  { id: 'FUNDRAISING', label: 'Fundraising' },
  { id: 'IN_PROGRESS', label: 'In progress' },
  { id: 'PROPOSED', label: 'Proposed' },
  { id: 'COMPLETED', label: 'Completed' }
] as const;
type ProjectFilter = (typeof filters)[number]['id'];

const FALLBACK_IMAGE = '/images/heritage.jpg';
const PROPOSALS_KEY = ['project-proposals'] as const;

type Notice = { tone: 'success' | 'error'; text: string };

function roleTone(role: Role) {
  return role === 'MEMBER' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-emerald text-jbj-ivory';
}

function proposalTone(status: ProjectProposal['status']): 'green' | 'gold' | 'terracotta' | 'plain' {
  if (status === 'PUBLISHED') return 'green';
  if (status === 'SUBMITTED' || status === 'COMMITTEE_APPROVED' || status === 'TREASURER_APPROVED' || status === 'HELD') {
    return 'gold';
  }
  if (status === 'REJECTED' || status === 'BUDGET_DECLINED') return 'terracotta';
  return 'plain';
}

function proposalStatusLine(proposal: ProjectProposal): string {
  switch (proposal.status) {
    case 'SUBMITTED':
      if (proposal.votes.cast.length === 0) {
        return proposal.votes.committeeSize === 1
          ? 'Waiting for the committee member to vote.'
          : `Waiting for the committee to vote — ${proposal.votes.required} of ${proposal.votes.committeeSize} approvals needed.`;
      }
      return `${proposal.votes.approve} approve · ${proposal.votes.reject} reject — ${proposal.votes.required} of ${proposal.votes.committeeSize} needed.`;
    case 'COMMITTEE_APPROVED':
      return 'Approved by the committee — waiting for the treasurer to confirm the budget.';
    case 'BUDGET_DECLINED':
      return `The treasurer declined the budget${proposal.budgetNote ? `: “${proposal.budgetNote}”` : '.'}`;
    case 'TREASURER_APPROVED':
      return 'Budget confirmed by the treasurer — waiting for a super admin to publish.';
    case 'PUBLISHED':
      return 'Published as a live fundraising project.';
    case 'REJECTED':
      return 'The committee did not approve this proposal.';
    case 'WITHDRAWN':
      return 'Withdrawn by the proposer.';
    case 'HELD':
      return `On hold by ${proposal.heldBy?.fullName ?? 'a super admin'}: “${proposal.holdReason ?? ''}”. Override votes: ${proposal.override.count} of ${proposal.override.required} needed.`;
  }
}

/* ------------------------------------------------------------------ */
/* Project card                                                         */
/* ------------------------------------------------------------------ */

export function ProjectCard({ project }: { project: ProjectSummary }) {
  const currencies = useCurrencies().data;
  const pct = project.targetMinor > 0 ? Math.round((project.raisedMinor / project.targetMinor) * 100) : 0;
  const tone = project.status === 'COMPLETED' ? 'green' : project.status === 'PROPOSED' ? 'plain' : 'gold';
  const open = project.status !== 'COMPLETED';

  return (
    <Card className="flex flex-col overflow-hidden p-0">
      <div className="relative h-[110px] bg-jbj-soft bg-cover bg-center" style={{ backgroundImage: `url(${project.imageUrl ?? FALLBACK_IMAGE})` }}>
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-jbj-deep/25" />
        <Pill tone={tone} className="absolute top-2.5 left-2.5 z-10 bg-jbj-surface/90">
          {PROJECT_STATUS_LABELS[project.status]}
        </Pill>
      </div>
      <div className="flex flex-1 flex-col p-3.5">
        <div className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">{project.category}</div>
        <h3 className="mt-1 font-display text-[20px] leading-[1.05] font-semibold">{project.title}</h3>
        <p className="mt-1.5 line-clamp-2 min-h-[28px] text-[12px] leading-relaxed text-jbj-muted">{project.description}</p>
        <div className="mt-2 flex items-baseline justify-between text-[11.5px]">
          <span>
            <b className="text-[13px] text-jbj-emerald">{displayKes(project.raisedMinor, currencies, { approx: true })}</b>{' '}
            <span className="text-jbj-muted">of {displayKes(project.targetMinor, currencies, { approx: true })}</span>
          </span>
          <b className="font-display text-[16px] text-jbj-emerald tabular-nums">{pct}%</b>
        </div>
        <Progress value={pct} className="mt-1" />
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-jbj-muted">
          <span>Budget {displayKes(project.budgetMinor, currencies, { approx: true })}</span>
          <span>
            {project.contributors} contributor{project.contributors === 1 ? '' : 's'}
          </span>
        </div>
        <div className="mt-2.5 flex items-center gap-2 pt-0.5">
          <Link to={`/projects/${project.id}`} className={open ? 'flex-1' : 'w-full'}>
            <Button variant="secondary" size="sm" className="min-h-11 w-full">
              View project
            </Button>
          </Link>
          {open ? (
            <Link to={`/give?project=${project.id}`} className="flex-1">
              <Button variant="primary" size="sm" className="min-h-11 w-full">
                Contribute <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
              </Button>
            </Link>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

function SkeletonCard() {
  return (
    <div aria-hidden className="overflow-hidden rounded-[20px] border border-jbj-charcoal/12 bg-jbj-surface shadow-card">
      <div className="h-[110px] animate-pulse bg-jbj-soft" />
      <div className="space-y-2 p-3.5">
        <div className="h-2.5 w-1/3 animate-pulse rounded-full bg-jbj-soft" />
        <div className="h-4 w-4/5 animate-pulse rounded-full bg-jbj-soft" />
        <div className="h-2.5 w-full animate-pulse rounded-full bg-jbj-soft" />
        <div className="h-2.5 w-2/3 animate-pulse rounded-full bg-jbj-soft" />
        <div className="mt-3 h-8 w-full animate-pulse rounded-full bg-jbj-soft" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Proposal form helpers                                                */
/* ------------------------------------------------------------------ */

function sanitizeMoneyInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  if (rest.length === 0) return whole ?? '';
  return `${whole ?? ''}.${rest.join('').slice(0, 2)}`;
}

function toMinorValue(raw: string): number {
  const value = Number(raw.replace(/[^0-9.]/g, ''));
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : 0;
}

interface BudgetRow {
  key: number;
  label: string;
  amount: string;
}

function ProposalDialog({
  open,
  onOpenChange,
  onCreated
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (proposal: ProjectProposal) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [target, setTarget] = useState('');
  const [rows, setRows] = useState<BudgetRow[]>([
    { key: 1, label: '', amount: '' },
    { key: 2, label: '', amount: '' }
  ]);
  const nextKey = useRef(3);
  const [problem, setProblem] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: async (input: {
      title: string;
      category: string;
      summary: string;
      description: string;
      targetMinor: number;
      budgetItems: { label: string; amountMinor: number }[];
    }) => unwrap(await api.POST('/api/project-proposals', { body: input })),
    onSuccess: (created) => {
      queryClient.setQueryData<ProjectProposalList>(PROPOSALS_KEY, (old) =>
        old ? { ...old, proposals: [created, ...old.proposals] } : { proposals: [created], committeeSize: created.votes.committeeSize }
      );
      void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
      setTitle('');
      setCategory('');
      setSummary('');
      setDescription('');
      setTarget('');
      nextKey.current = 3;
      setRows([
        { key: 1, label: '', amount: '' },
        { key: 2, label: '', amount: '' }
      ]);
      setProblem(null);
      onCreated(created);
    },
    onError: (error) => setProblem(apiErrorMessage(error, 'The proposal was not sent. Try again in a moment.'))
  });

  const budgetTotalMinor = rows.reduce((sum, row) => sum + toMinorValue(row.amount), 0);
  const targetMinor = toMinorValue(target);

  const submit = () => {
    const parsed = projectProposalSchema.safeParse({
      title,
      category,
      summary,
      description,
      targetMinor,
      budgetItems: rows.map((row) => ({ label: row.label, amountMinor: toMinorValue(row.amount) }))
    });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Check the proposal details.');
      return;
    }
    setProblem(null);
    create.mutate(parsed.data);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (create.isPending) return;
        onOpenChange(next);
        if (!next) setProblem(null);
      }}
    >
      <DialogContent
        title="Suggest a project"
        description="Proposals are visible to the Jammat. The committee votes first, then the treasurer confirms the budget, and a super admin publishes it as a live project."
        className="max-w-[540px]"
      >
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!create.isPending) submit();
          }}
        >
          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-jbj-charcoal">Project title</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={80}
              placeholder="e.g. Solar water for the Mtwapa madrasa"
              className="h-11 w-full rounded-xl border border-jbj-charcoal/12 bg-jbj-soft px-3 text-base text-jbj-charcoal outline-none placeholder:text-jbj-muted focus:ring-2 focus:ring-jbj-gold/50"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-jbj-charcoal">Category</span>
            <input
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              maxLength={50}
              list="proposal-categories"
              placeholder="Water · Education · Health · Masjid · Community"
              className="h-11 w-full rounded-xl border border-jbj-charcoal/12 bg-jbj-soft px-3 text-base text-jbj-charcoal outline-none placeholder:text-jbj-muted focus:ring-2 focus:ring-jbj-gold/50"
            />
            <datalist id="proposal-categories">
              {['Water', 'Education', 'Health', 'Masjid', 'Community Development', 'Emergency Relief'].map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </label>

          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-jbj-charcoal">One or two sentences for the card</span>
            <input
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              maxLength={200}
              placeholder="What will this project do, and for whom?"
              className="h-11 w-full rounded-xl border border-jbj-charcoal/12 bg-jbj-soft px-3 text-base text-jbj-charcoal outline-none placeholder:text-jbj-muted focus:ring-2 focus:ring-jbj-gold/50"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-jbj-charcoal">The story</span>
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={4000}
              rows={4}
              placeholder="What needs doing, why it matters, and how the work will be carried out."
              className="min-h-[110px] text-[15px]"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-jbj-charcoal">Target amount (KES)</span>
            <div className="flex h-11 items-center gap-2 rounded-xl border border-jbj-charcoal/12 bg-jbj-soft px-3 focus-within:ring-2 focus-within:ring-jbj-gold/50">
              <span className="text-[12px] font-bold text-jbj-muted">KES</span>
              <input
                value={target}
                onChange={(event) => setTarget(sanitizeMoneyInput(event.target.value))}
                inputMode="decimal"
                placeholder="e.g. 500,000"
                aria-label="Target amount in Kenyan shillings"
                className="w-full bg-transparent text-base font-semibold text-jbj-charcoal outline-none placeholder:text-jbj-muted"
              />
            </div>
          </label>

          <fieldset className="rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft/60 p-3">
            <legend className="px-1 text-[10px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">
              Budget lines (KES) · {rows.length} of 12
            </legend>
            <div className="grid gap-2">
              {rows.map((row, index) => (
                <div key={row.key} className="flex items-center gap-2">
                  <input
                    value={row.label}
                    onChange={(event) =>
                      setRows((current) =>
                        current.map((item) => (item.key === row.key ? { ...item, label: event.target.value } : item))
                      )
                    }
                    maxLength={80}
                    aria-label={`Budget line ${index + 1} label`}
                    placeholder="What the money buys"
                    className="h-11 min-w-0 flex-1 rounded-xl border border-jbj-charcoal/10 bg-jbj-surface px-3 text-base text-jbj-charcoal outline-none placeholder:text-jbj-muted focus:ring-2 focus:ring-jbj-gold/50"
                  />
                  <div className="flex h-11 w-[118px] shrink-0 items-center gap-1 rounded-xl border border-jbj-charcoal/10 bg-jbj-surface px-2 focus-within:ring-2 focus-within:ring-jbj-gold/50">
                    <input
                      value={row.amount}
                      onChange={(event) =>
                        setRows((current) =>
                          current.map((item) =>
                            item.key === row.key ? { ...item, amount: sanitizeMoneyInput(event.target.value) } : item
                          )
                        )
                      }
                      inputMode="decimal"
                      aria-label={`Budget line ${index + 1} amount in KES`}
                      placeholder="0"
                      className="w-full min-w-0 bg-transparent text-right text-base font-semibold text-jbj-charcoal outline-none placeholder:text-jbj-muted"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={rows.length <= 1}
                    onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                    aria-label={`Remove budget line ${index + 1}`}
                    className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full text-jbj-muted transition hover:bg-jbj-terracotta/10 hover:text-jbj-terracotta disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.7} />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={rows.length >= 12}
                onClick={() => {
                  const key = nextKey.current;
                  nextKey.current += 1;
                  setRows((current) => [...current, { key, label: '', amount: '' }]);
                }}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12px] font-bold text-jbj-emerald transition hover:bg-jbj-emerald/5 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} /> Add budget line
              </button>
              <span className={cn('text-[11.5px] tabular-nums', budgetTotalMinor > targetMinor && targetMinor > 0 ? 'font-bold text-jbj-terracotta' : 'text-jbj-muted')}>
                Budget total {displayKes(budgetTotalMinor, undefined, { approx: true })}
                {targetMinor > 0 ? ` of ${displayKes(targetMinor, undefined, { approx: true })} target` : ''}
              </span>
            </div>
          </fieldset>

          {problem ? <FormAlert>{problem}</FormAlert> : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <DialogClose asChild>
              <Button type="button" variant="ghost" size="sm" className="h-10 px-4" disabled={create.isPending}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" size="sm" className="h-10 px-4" disabled={create.isPending}>
              {create.isPending ? (
                <>
                  <Spinner /> Sending…
                </>
              ) : (
                'Send for committee vote'
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Note dialog (hold / release / budget decline)                        */
/* ------------------------------------------------------------------ */

function NoteDialog({
  open,
  onOpenChange,
  title,
  description,
  fieldLabel,
  placeholder,
  optional,
  submitLabel,
  pending,
  error,
  onSubmit
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  fieldLabel: string;
  placeholder: string;
  optional?: boolean;
  submitLabel: string;
  pending: boolean;
  error: string | null;
  onSubmit: (note: string) => void;
}) {
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setNote('');
      setProblem(null);
    }
  }, [open]);

  const submit = () => {
    if (optional && note.trim() === '') {
      onSubmit('');
      return;
    }
    const parsed = proposalNoteSchema.safeParse(note);
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Write a short note.');
      return;
    }
    setProblem(null);
    onSubmit(parsed.data);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        onOpenChange(next);
      }}
    >
      <DialogContent title={title} description={description}>
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) submit();
          }}
        >
          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-jbj-charcoal">
              {fieldLabel} {optional ? <span className="font-semibold text-jbj-muted">Optional</span> : null}
            </span>
            <Textarea
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                if (problem) setProblem(null);
              }}
              maxLength={400}
              rows={3}
              placeholder={placeholder}
              className="min-h-[92px] text-[15px]"
            />
          </label>
          {problem || error ? <FormAlert>{problem ?? error}</FormAlert> : null}
          <div className="flex items-center justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost" size="sm" className="h-10 px-4" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" size="sm" className="h-10 px-4" disabled={pending}>
              {pending ? (
                <>
                  <Spinner /> Saving…
                </>
              ) : (
                submitLabel
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Proposal card                                                        */
/* ------------------------------------------------------------------ */

function ProposalCard({
  proposal,
  highlighted,
  onNotice
}: {
  proposal: ProjectProposal;
  highlighted: boolean;
  onNotice: (notice: Notice) => void;
}) {
  const queryClient = useQueryClient();
  const currencies = useCurrencies().data;
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [dialog, setDialog] = useState<'hold' | 'release' | 'decline' | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const applyUpdated = (updated: ProjectProposal) => {
    queryClient.setQueryData<ProjectProposalList>(PROPOSALS_KEY, (old) =>
      old ? { ...old, proposals: old.proposals.map((item) => (item.id === updated.id ? updated : item)) } : old
    );
  };

  const vote = useMutation({
    mutationFn: async (choice: 'APPROVE' | 'REJECT') =>
      unwrap(
        await api.POST('/api/project-proposals/{id}/votes', {
          params: { path: { id: proposal.id } },
          body: { choice }
        })
      ),
    scope: { id: `proposal-vote-${proposal.id}` },
    onSuccess: (updated) => {
      applyUpdated(updated);
      void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
      onNotice({
        tone: 'success',
        text:
          updated.status === 'COMMITTEE_APPROVED'
            ? 'Committee approved — sent to the treasurer to confirm the budget.'
            : updated.status === 'REJECTED'
              ? 'The committee did not approve this proposal.'
              : 'Vote saved.'
      });
    },
    onError: (error) => onNotice({ tone: 'error', text: apiErrorMessage(error, 'That vote could not be saved.') })
  });

  const withdraw = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/project-proposals/{id}/withdraw', { params: { path: { id: proposal.id } } })),
    onSuccess: (updated) => {
      setConfirmWithdraw(false);
      applyUpdated(updated);
      void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
      onNotice({ tone: 'success', text: 'Proposal withdrawn.' });
    },
    onError: (error) => {
      setConfirmWithdraw(false);
      onNotice({ tone: 'error', text: apiErrorMessage(error, 'That proposal could not be withdrawn.') });
    }
  });

  const confirmBudget = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/project-proposals/{id}/budget/confirm', { params: { path: { id: proposal.id } } })),
    onSuccess: (updated) => {
      applyUpdated(updated);
      void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
      onNotice({ tone: 'success', text: 'Budget confirmed — sent to the super admin to publish.' });
    },
    onError: (error) => onNotice({ tone: 'error', text: apiErrorMessage(error, 'That budget could not be confirmed.') })
  });

  const declineBudget = useMutation({
    mutationFn: async (reason: string) =>
      unwrap(
        await api.POST('/api/project-proposals/{id}/budget/decline', {
          params: { path: { id: proposal.id } },
          body: { reason }
        })
      ),
    onSuccess: (updated) => {
      setDialog(null);
      applyUpdated(updated);
      void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
      onNotice({ tone: 'success', text: 'Budget declined. The proposer and committee were notified.' });
    },
    onError: (error) => setDialogError(apiErrorMessage(error, 'That budget decision could not be saved.'))
  });

  const hold = useMutation({
    mutationFn: async (reason: string) =>
      unwrap(
        await api.POST('/api/project-proposals/{id}/hold', {
          params: { path: { id: proposal.id } },
          body: { reason }
        })
      ),
    onSuccess: (updated) => {
      setDialog(null);
      applyUpdated(updated);
      void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
      onNotice({ tone: 'success', text: 'Hold placed. The reason is public on the proposal.' });
    },
    onError: (error) => setDialogError(apiErrorMessage(error, 'That hold could not be placed.'))
  });

  const release = useMutation({
    mutationFn: async (note: string) =>
      unwrap(
        await api.POST('/api/project-proposals/{id}/release', {
          params: { path: { id: proposal.id } },
          body: note ? { note } : {}
        })
      ),
    onSuccess: (updated) => {
      setDialog(null);
      applyUpdated(updated);
      void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
      onNotice({ tone: 'success', text: 'Hold released. The proposal resumes where it paused.' });
    },
    onError: (error) => setDialogError(apiErrorMessage(error, 'That hold could not be released.'))
  });

  const overrideHold = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/project-proposals/{id}/override', { params: { path: { id: proposal.id } } })),
    onSuccess: (updated) => {
      applyUpdated(updated);
      void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
      onNotice({
        tone: 'success',
        text:
          updated.status === 'HELD'
            ? `Override vote recorded (${updated.override.count} of ${updated.override.required}).`
            : 'Hold overridden — the proposal is restored.'
      });
    },
    onError: (error) => onNotice({ tone: 'error', text: apiErrorMessage(error, 'That override vote could not be saved.') })
  });

  const publish = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/project-proposals/{id}/publish', { params: { path: { id: proposal.id } } })),
    onSuccess: (updated) => {
      applyUpdated(updated);
      void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      onNotice({ tone: 'success', text: `Published. “${updated.title}” is now live for contributions.` });
    },
    onError: (error) => onNotice({ tone: 'error', text: apiErrorMessage(error, 'That proposal could not be published.') })
  });

  const openDialog = (next: 'hold' | 'release' | 'decline') => {
    setDialogError(null);
    setDialog(next);
  };

  const busy =
    vote.isPending ||
    withdraw.isPending ||
    confirmBudget.isPending ||
    declineBudget.isPending ||
    hold.isPending ||
    release.isPending ||
    overrideHold.isPending ||
    publish.isPending;

  return (
    <article
      id={`proposal-${proposal.id}`}
      aria-label={`Project proposal: ${proposal.title}`}
      className={cn(
        'rounded-[22px] border border-jbj-charcoal/8 bg-jbj-surface p-4 shadow-card sm:p-5',
        highlighted && 'community-comment-flash ring-1 ring-jbj-gold/40'
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={proposalTone(proposal.status)}>{PROPOSAL_STATUS_LABELS[proposal.status]}</Pill>
        <span className="text-[10.5px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">{proposal.category}</span>
        <span className="ml-auto text-[11.5px] text-jbj-muted" title={new Date(proposal.createdAt).toLocaleString()}>
          {timeAgo(proposal.createdAt)}
        </span>
      </div>

      <h3 className="mt-2 font-display text-[24px] leading-[1.05] font-semibold tracking-[-0.01em] break-words text-jbj-charcoal">
        {proposal.title}
      </h3>
      <p className="mt-1.5 max-w-[68ch] text-[14px] leading-relaxed font-semibold text-[#393c34]">{proposal.summary}</p>
      <p className="mt-2 max-w-[70ch] text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-jbj-muted" dir="auto">
        {proposal.description}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-jbj-muted">
        <Avatar initials={proposal.proposer.initials} tone={roleTone(proposal.proposer.role)} size="xs" />
        <span>
          Suggested by <b className="font-bold text-jbj-charcoal">{proposal.proposer.fullName}</b>
          {proposal.mine ? <span className="ml-1.5 text-[10px] font-extrabold tracking-[0.08em] text-jbj-bronze uppercase">You</span> : null}
        </span>
      </div>

      <div className="mt-3 grid gap-2 rounded-2xl border border-jbj-charcoal/8 bg-jbj-soft/60 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <div className="text-[10px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">Budget lines</div>
          <ul className="mt-1.5 grid gap-1 text-[12.5px] leading-snug">
            {proposal.budgetItems.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3">
                <span className="min-w-0 break-words text-[#393c34]">{item.label}</span>
                <span className="shrink-0 font-semibold tabular-nums text-jbj-charcoal">
                  {displayKes(item.amountMinor, currencies, { approx: true })}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 border-t border-jbj-charcoal/8 pt-1.5 text-[11.5px] text-jbj-muted">
            <span>
              Budget total <b className="font-bold text-jbj-charcoal">{displayKes(proposal.budgetMinor, currencies, { approx: true })}</b>
            </span>
            <span>
              Target <b className="font-bold text-jbj-charcoal">{displayKes(proposal.targetMinor, currencies, { approx: true })}</b>
            </span>
          </div>
        </div>

        <div className="sm:border-l sm:border-jbj-charcoal/8 sm:pl-3">
          <div className="text-[10px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">Where it stands</div>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#393c34]">{proposalStatusLine(proposal)}</p>
          {proposal.votes.cast.length > 0 ? (
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-jbj-muted">
              Recorded votes:{' '}
              {proposal.votes.cast.map((voteCast, index) => (
                <span key={voteCast.user.id}>
                  {index > 0 ? ' · ' : ''}
                  <b className="font-semibold text-jbj-charcoal">{voteCast.user.fullName}</b> {voteCast.choice === 'APPROVE' ? 'approved' : 'rejected'}
                </span>
              ))}
            </p>
          ) : null}
          {proposal.status !== 'HELD' && proposal.holdReason && proposal.holdResolution ? (
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-jbj-muted">
              Earlier hold: “{proposal.holdReason}” —{' '}
              {proposal.holdResolution === 'OVERRIDDEN'
                ? `overridden by the committee (${proposal.override.count} of ${proposal.override.required}).`
                : 'released by the super admin.'}
            </p>
          ) : null}
          {proposal.status === 'HELD' ? (
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-jbj-muted">
              The committee can override this hold with {proposal.override.required} of {proposal.override.committeeSize} committee votes
              (two-thirds).
            </p>
          ) : null}
        </div>
      </div>

      {confirmWithdraw ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-jbj-terracotta/25 bg-jbj-terracotta/5 px-3 py-2 text-[12px]">
          <span className="min-w-[160px] flex-1 font-semibold text-jbj-charcoal">Withdraw this proposal? The committee will be notified.</span>
          <Button type="button" variant="ghost" size="sm" className="h-10 px-4" onClick={() => setConfirmWithdraw(false)} disabled={busy}>
            Keep
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="h-10 bg-jbj-terracotta px-4 text-jbj-ivory hover:bg-[#a8432c]"
            onClick={() => withdraw.mutate()}
            disabled={busy}
          >
            {withdraw.isPending ? <Spinner /> : null} Withdraw
          </Button>
        </div>
      ) : null}

      {proposal.canVote ||
      proposal.canWithdraw ||
      proposal.canDecideBudget ||
      proposal.canHold ||
      proposal.canRelease ||
      proposal.canOverride ||
      proposal.canPublish ||
      proposal.publishedProjectId ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-jbj-charcoal/8 pt-3">
          {proposal.canVote ? (
            <>
              <Button
                type="button"
                variant={proposal.myVote === 'APPROVE' ? 'primary' : 'secondary'}
                size="sm"
                className="h-11 px-4"
                aria-pressed={proposal.myVote === 'APPROVE'}
                disabled={busy}
                onClick={() => vote.mutate('APPROVE')}
              >
                {vote.isPending && vote.variables === 'APPROVE' ? <Spinner /> : <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                {proposal.myVote === 'APPROVE' ? 'Approved by you' : 'Approve'}
              </Button>
              <Button
                type="button"
                variant={proposal.myVote === 'REJECT' ? 'primary' : 'ghost'}
                size="sm"
                className={cn(
                  'h-11 px-4',
                  proposal.myVote === 'REJECT' && 'bg-jbj-terracotta text-jbj-ivory hover:bg-[#a8432c]'
                )}
                aria-pressed={proposal.myVote === 'REJECT'}
                disabled={busy}
                onClick={() => vote.mutate('REJECT')}
              >
                {vote.isPending && vote.variables === 'REJECT' ? <Spinner /> : null}
                {proposal.myVote === 'REJECT' ? 'Rejected by you' : 'Reject'}
              </Button>
              {proposal.myVote ? <span className="text-[11.5px] text-jbj-muted">You can change your vote until a majority decides.</span> : null}
            </>
          ) : null}

          {proposal.canDecideBudget ? (
            <>
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="h-11 px-4"
                disabled={busy}
                onClick={() => confirmBudget.mutate()}
              >
                {confirmBudget.isPending ? <Spinner /> : <Check className="h-3.5 w-3.5" strokeWidth={2} />} Confirm budget
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-11 px-4" disabled={busy} onClick={() => openDialog('decline')}>
                Decline budget…
              </Button>
            </>
          ) : null}

          {proposal.canOverride ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="h-11 px-4"
              disabled={busy}
              onClick={() => overrideHold.mutate()}
            >
              {overrideHold.isPending ? <Spinner /> : null} Override hold ({proposal.override.count + 1} of {proposal.override.required})
            </Button>
          ) : null}
          {proposal.myOverride && proposal.status === 'HELD' ? (
            <span className="text-[11.5px] text-jbj-muted">You have voted to override this hold.</span>
          ) : null}

          {proposal.canRelease ? (
            <Button type="button" variant="primary" size="sm" className="h-11 px-4" disabled={busy} onClick={() => openDialog('release')}>
              Release hold…
            </Button>
          ) : null}

          {proposal.canPublish ? (
            <Button type="button" variant="primary" size="sm" className="h-11 px-4" disabled={busy} onClick={() => publish.mutate()}>
              {publish.isPending ? <Spinner /> : null} Publish project
            </Button>
          ) : null}

          {proposal.canHold ? (
            <Button type="button" variant="ghost" size="sm" className="h-11 px-4" disabled={busy} onClick={() => openDialog('hold')}>
              Place on hold…
            </Button>
          ) : null}

          {proposal.canWithdraw && !confirmWithdraw ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 px-4 text-jbj-muted"
              disabled={busy}
              onClick={() => setConfirmWithdraw(true)}
            >
              Withdraw
            </Button>
          ) : null}

          {proposal.publishedProjectId ? (
            <Link
              to={`/projects/${proposal.publishedProjectId}`}
              className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-full border border-jbj-emerald/25 bg-jbj-surface px-4 text-[12.5px] font-bold text-jbj-emerald transition hover:bg-jbj-emerald/5"
            >
              Open project <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </Link>
          ) : null}
        </div>
      ) : null}

      <NoteDialog
        open={dialog === 'hold'}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        title="Place this proposal on hold"
        description="The reason is public on the proposal and sent to the proposer, committee and treasurer. The committee can override a hold with a two-thirds vote."
        fieldLabel="Public reason"
        placeholder="e.g. Waiting for a written quote or a land-title check."
        submitLabel="Place on hold"
        pending={hold.isPending}
        error={dialogError}
        onSubmit={(note) => hold.mutate(note)}
      />
      <NoteDialog
        open={dialog === 'decline'}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        title="Decline the budget"
        description="The reason is public on the proposal and sent to the proposer and committee."
        fieldLabel="Reason"
        placeholder="e.g. Please attach two written quotes first."
        submitLabel="Decline budget"
        pending={declineBudget.isPending}
        error={dialogError}
        onSubmit={(note) => declineBudget.mutate(note)}
      />
      <NoteDialog
        open={dialog === 'release'}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        title="Release the hold"
        description="The proposal resumes where it paused, and the committee is told."
        fieldLabel="Note"
        placeholder="Optional note for the record."
        optional
        submitLabel="Release hold"
        pending={release.isPending}
        error={dialogError}
        onSubmit={(note) => release.mutate(note)}
      />
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Proposals board                                                      */
/* ------------------------------------------------------------------ */

function ProposalBoard({
  focusId,
  onNotice,
  onSuggest
}: {
  focusId: string | null;
  onNotice: (notice: Notice) => void;
  onSuggest: () => void;
}) {
  const list = useQuery({
    queryKey: PROPOSALS_KEY,
    queryFn: async (): Promise<ProjectProposalList> => unwrap(await api.GET('/api/project-proposals'))
  });
  const proposals = list.data?.proposals ?? [];

  useEffect(() => {
    if (!focusId || proposals.length === 0) return;
    const timer = window.setTimeout(() => {
      document.getElementById(`proposal-${focusId}`)?.scrollIntoView({
        block: 'center',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
      });
    }, 140);
    return () => window.clearTimeout(timer);
  }, [focusId, proposals.length]);

  if (list.isPending) {
    return (
      <div className="grid gap-3" role="status" aria-label="Loading proposals">
        {[0, 1].map((index) => (
          <div key={index} aria-hidden className="animate-pulse rounded-[22px] border border-jbj-charcoal/8 bg-jbj-surface p-5 shadow-card">
            <div className="h-3 w-32 rounded-full bg-jbj-soft" />
            <div className="mt-3 h-5 w-2/3 rounded-full bg-jbj-soft" />
            <div className="mt-3 h-2.5 w-full rounded-full bg-jbj-soft" />
            <div className="mt-2 h-2.5 w-4/5 rounded-full bg-jbj-soft" />
          </div>
        ))}
      </div>
    );
  }

  if (list.isError && !list.data) {
    return (
      <Card className="p-4">
        <FormAlert>{apiErrorMessage(list.error, 'We could not load the proposals. Try again in a moment.')}</FormAlert>
        <div className="mt-2.5">
          <Button variant="secondary" size="sm" className="h-10 px-4" onClick={() => void list.refetch()}>
            Try again
          </Button>
        </div>
      </Card>
    );
  }

  if (proposals.length === 0) {
    return (
      <div className="rounded-[22px] border border-dashed border-jbj-bronze/40 bg-jbj-surface/60 px-6 py-10 text-center">
        <div className="font-display text-[24px] leading-none font-semibold">No proposals yet</div>
        <p className="mx-auto mt-1.5 max-w-[380px] text-[12.5px] leading-relaxed text-jbj-muted">
          Have an idea for the family? Suggest it with a target and a budget. The committee votes, the treasurer confirms the budget,
          and a super admin publishes it.
        </p>
        <Button variant="primary" size="sm" className="mt-3 h-11 px-4" onClick={onSuggest}>
          <Plus className="h-3.5 w-3.5" strokeWidth={2} /> Suggest a project
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <p className="px-1 text-[12px] leading-relaxed text-jbj-muted">
        {proposals.length} proposal{proposals.length === 1 ? '' : 's'} · members suggest, the committee votes by simple majority, the
        treasurer confirms the budget, and a super admin publishes. Holds need a public reason and a two-thirds committee vote can
        override one.
      </p>
      {proposals.map((proposal) => (
        <ProposalCard key={proposal.id} proposal={proposal} highlighted={proposal.id === focusId} onNotice={onNotice} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export default function Projects() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [proposalOpen, setProposalOpen] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const tab = searchParams.get('tab') === 'proposals' ? 'proposals' : 'projects';
  const statusParam = searchParams.get('status');
  const filter: ProjectFilter = filters.some((item) => item.id === statusParam) ? (statusParam as ProjectFilter) : 'all';
  const focusProposalId = searchParams.get('proposal');

  const updateParams = (patch: Record<string, string | null>, replace = true) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace }
    );
  };

  const projects = useQuery({
    queryKey: ['projects'] as const,
    queryFn: async (): Promise<ProjectSummary[]> => (await unwrap(await api.GET('/api/projects'))).projects
  });
  const proposalsQuery = useQuery({
    queryKey: PROPOSALS_KEY,
    queryFn: async (): Promise<ProjectProposalList> => unwrap(await api.GET('/api/project-proposals'))
  });

  const all = useMemo(() => projects.data ?? [], [projects.data]);
  const results = useMemo(() => (filter === 'all' ? all : all.filter((p) => p.status === filter)), [all, filter]);
  const proposalCount = proposalsQuery.data?.proposals.length ?? 0;

  return (
    <div>
      <PageHead
        eyebrow="Building our future"
        title="Upcoming"
        italic="projects"
        sub="Explore the initiatives we’re bringing to life together — or suggest the next one."
        actions={
          <Button variant="primary" size="sm" className="min-h-11 px-4" onClick={() => setProposalOpen(true)}>
            <Plus className="h-3.5 w-3.5" strokeWidth={2} /> {user ? 'Suggest a project' : 'New proposal'}
          </Button>
        }
      />

      {notice ? (
        <div className="mb-3 flex items-start gap-2">
          <FormAlert tone={notice.tone} className="flex-1">
            {notice.text}
          </FormAlert>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            className="mt-0.5 grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/10 text-jbj-muted transition hover:bg-jbj-soft"
          >
            <X className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </div>
      ) : null}

      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Projects views"
          className="inline-flex items-center gap-0.5 rounded-full border border-jbj-charcoal/10 bg-jbj-surface/70 p-[3px]"
        >
          <button
            type="button"
            aria-pressed={tab === 'projects'}
            onClick={() => updateParams({ tab: null })}
            className={cn(
              'inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[12px] font-bold whitespace-nowrap transition',
              tab === 'projects'
                ? 'bg-jbj-surface text-jbj-deep shadow-[0_1px_4px_rgba(37,40,32,0.1)]'
                : 'text-jbj-muted hover:text-jbj-charcoal'
            )}
          >
            Projects
          </button>
          <button
            type="button"
            aria-pressed={tab === 'proposals'}
            onClick={() => updateParams({ tab: 'proposals' })}
            className={cn(
              'inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[12px] font-bold whitespace-nowrap transition',
              tab === 'proposals'
                ? 'bg-jbj-surface text-jbj-deep shadow-[0_1px_4px_rgba(37,40,32,0.1)]'
                : 'text-jbj-muted hover:text-jbj-charcoal'
            )}
          >
            Proposals{proposalCount > 0 ? ` · ${proposalCount}` : ''}
          </button>
        </div>

        {tab === 'projects' ? (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter projects by stage">
            {filters.map((item) => (
              <Chip
                key={item.id}
                active={filter === item.id}
                onClick={() => updateParams({ status: item.id === 'all' ? null : item.id })}
              >
                {item.label}
              </Chip>
            ))}
          </div>
        ) : null}
      </div>

      {tab === 'projects' ? (
        projects.isError && !projects.data ? (
          <Card className="p-5">
            <FormAlert>{apiErrorMessage(projects.error, 'We could not load the projects. Try again in a moment.')}</FormAlert>
            <div className="mt-3">
              <Button variant="secondary" size="sm" className="h-10 px-4" onClick={() => void projects.refetch()}>
                Try again
              </Button>
            </div>
          </Card>
        ) : projects.isPending ? (
          <>
            <div className="mb-3 text-[11.5px] text-jbj-muted">Loading projects…</div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="mb-3 text-[11.5px] text-jbj-muted">
              {results.length} project{results.length === 1 ? '' : 's'} · every gift is recorded against its project
            </div>
            {results.length === 0 ? (
              <Card className="border-dashed p-10 text-center">
                <div className="font-display text-[22px] font-semibold">No projects in this group yet</div>
                <p className="mt-1 text-[12.5px] text-jbj-muted">The committee will publish new initiatives here.</p>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {results.map((p) => (
                  <ProjectCard key={p.id} project={p} />
                ))}
              </div>
            )}
          </>
        )
      ) : (
        <ProposalBoard
          focusId={focusProposalId}
          onNotice={setNotice}
          onSuggest={() => {
            setProposalOpen(true);
          }}
        />
      )}

      <ProposalDialog
        open={proposalOpen}
        onOpenChange={setProposalOpen}
        onCreated={(created) => {
          setProposalOpen(false);
          updateParams({ tab: 'proposals', proposal: created.id }, false);
          setNotice({
            tone: 'success',
            text: `Proposal sent to the committee for a vote — ${created.votes.required} of ${created.votes.committeeSize} committee approvals needed.`
          });
        }}
      />
    </div>
  );
}
