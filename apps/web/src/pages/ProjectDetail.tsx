import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Lock, MessageSquarePlus, Users } from 'lucide-react';
import { PROJECT_STATUS_LABELS, ROLE_LABELS, apiErrorMessage, projectUpdateSchema, quickAmountsFor } from '@jbj/shared';
import { Dialog, DialogContent, Field, FormAlert, Input, Select, Spinner, Textarea } from '@jbj/ui';
import { Button, Card, CardHead, Eyebrow, Pill, Progress, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { currencySymbol, displayKes, useCurrencies } from '../lib/currencies';
import { formatDate, formatMoney, initialsOf } from '../lib/format';
import type { ProjectDetail as ProjectDetailType, ProjectUpdate } from '../lib/types';

const FALLBACK_IMAGE = '/images/heritage.jpg';
const UPDATE_KINDS = ['Progress', 'Financial update', 'Consultation', 'Completion'];

function UpdateDialog({ projectId, open, onClose }: { projectId: string; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState('Progress');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const post = useMutation({
    mutationFn: async () => {
      const parsed = projectUpdateSchema.safeParse({ kind, title, body });
      if (!parsed.success) {
        const errors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] ?? 'form');
          if (!errors[key]) errors[key] = issue.message;
        }
        setFieldErrors(errors);
        throw new Error('invalid');
      }
      setFieldErrors({});
      return unwrap(
        await api.POST('/api/projects/{id}/updates', {
          params: { path: { id: projectId } },
          body: { kind: parsed.data.kind, title: parsed.data.title, body: parsed.data.body }
        })
      );
    },
    onSuccess: () => {
      setTitle('');
      setBody('');
      setKind('Progress');
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['projects', projectId] });
      onClose();
    },
    onError: (error) => {
      if (error instanceof Error && error.message === 'invalid') {
        setFormError('Check the highlighted fields.');
        return;
      }
      setFormError(apiErrorMessage(error, 'We could not post this update. Try again in a moment.'));
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setFormError(null);
          setFieldErrors({});
          onClose();
        }
      }}
    >
      <DialogContent title="Post a project update" description="Members are notified when an update is posted. Use Financial update for budget and spend notes.">
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError(null);
            post.mutate();
          }}
        >
          <Field label="Label" htmlFor="update-kind" error={fieldErrors.kind}>
            <Select id="update-kind" value={kind} onChange={(event) => setKind(event.target.value)}>
              {UPDATE_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </Select>
          </Field>
          <Field label="Title" htmlFor="update-title" error={fieldErrors.title}>
            <Input
              id="update-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Foundations complete"
              maxLength={120}
              invalid={Boolean(fieldErrors.title)}
            />
          </Field>
          <Field label="Update" htmlFor="update-body" error={fieldErrors.body}>
            <Textarea
              id="update-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="What has changed, and what comes next?"
              maxLength={1200}
              invalid={Boolean(fieldErrors.body)}
            />
          </Field>
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <div className="mt-1 flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={post.isPending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={post.isPending}>
              {post.isPending ? <Spinner /> : null} Post update
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function UpdateItem({ update, highlighted }: { update: ProjectUpdate; highlighted?: boolean }) {
  const author = update.authorName ?? 'JBJ Committee';
  const role = update.authorRole ? ROLE_LABELS[update.authorRole] : 'Committee';
  return (
    <div
      id={`update-${update.id}`}
      className={cn('flex items-start gap-2.5 rounded-xl px-2 py-1.5 -mx-2', highlighted && 'community-comment-flash')}
    >
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-jbj-emerald text-[10px] font-bold text-jbj-ivory" aria-hidden>
        {initialsOf(author)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-bold">{update.title}</div>
        <div className="mt-0.5 text-[11.5px] leading-relaxed text-jbj-muted">
          {update.body}
          <span className="block pt-1 text-[10.5px] text-jbj-muted/85">
            {author} · {role} · {formatDate(update.createdAt)}
          </span>
        </div>
        <span className="mt-1 inline-block rounded-full bg-jbj-soft px-2 py-0.5 text-[10px] font-bold tracking-wide text-jbj-bronze uppercase">{update.kind}</span>
      </div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-hidden>
      <div className="mb-3.5 h-[168px] animate-pulse rounded-[20px] bg-jbj-soft" />
      <div className="grid gap-3.5 min-[900px]:grid-cols-[1.45fr_0.8fr]">
        <div className="grid gap-3">
          <div className="h-44 animate-pulse rounded-[20px] bg-jbj-soft" />
          <div className="h-36 animate-pulse rounded-[20px] bg-jbj-soft" />
        </div>
        <div className="h-72 animate-pulse rounded-[20px] bg-jbj-soft" />
      </div>
    </div>
  );
}

export default function ProjectDetail() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const highlightUpdateId = searchParams.get('update');
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const projectId = id ?? '';
  const [pickedAmount, setPickedAmount] = useState<number | null>(null);
  const [updateOpen, setUpdateOpen] = useState(false);

  const query = useQuery({
    queryKey: ['projects', projectId] as const,
    queryFn: async (): Promise<ProjectDetailType> =>
      unwrap(await api.GET('/api/projects/{id}', { params: { path: { id: projectId } } })),
    enabled: projectId !== ''
  });

  // A notification links to the exact update (?update=…): bring it into view once it is on screen.
  useEffect(() => {
    if (!highlightUpdateId || !query.data) return;
    const timer = window.setTimeout(() => {
      const element = document.getElementById(`update-${highlightUpdateId}`);
      element?.scrollIntoView({
        block: 'center',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [highlightUpdateId, query.data]);
  const currencies = useCurrencies().data;

  if (query.isPending) return <DetailSkeleton />;

  if (query.isError || !query.data) {
    return (
      <Card className="mx-auto max-w-[520px] p-5 text-center">
        <Eyebrow>Projects</Eyebrow>
        <h1 className="font-display text-[26px] leading-tight font-semibold">That project could not be opened</h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-jbj-muted">
          {apiErrorMessage(query.error, 'It may have been moved or is not published yet.')}
        </p>
        <div className="mt-3 flex justify-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
            Try again
          </Button>
          <Link to="/projects">
            <Button variant="primary" size="sm">
              Back to projects
            </Button>
          </Link>
        </div>
      </Card>
    );
  }

  const project = query.data;
  const preferred = currencies?.preferred ?? 'KES';
  const rate = currencies?.rates?.[preferred];
  const amounts = quickAmountsFor(preferred);
  const amount = pickedAmount ?? amounts[1] ?? 25;
  const pct = project.targetMinor > 0 ? Math.round((project.raisedMinor / project.targetMinor) * 100) : 0;
  const remaining = Math.max(0, project.targetMinor - project.raisedMinor);
  const canPostUpdate = user?.role === 'COMMITTEE' || user?.role === 'SUPER_ADMIN';
  const open = project.status !== 'COMPLETED';
  const tone = project.status === 'COMPLETED' ? 'green' : project.status === 'PROPOSED' ? 'plain' : 'gold';
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['projects'] });
    void queryClient.invalidateQueries({ queryKey: ['projects', projectId] });
  };

  return (
    <div>
      <section
        className="relative mb-3.5 h-[168px] overflow-hidden rounded-[20px] bg-jbj-soft bg-cover bg-center shadow-[0_18px_40px_rgba(37,40,32,0.14)]"
        style={{ backgroundImage: `url(${project.imageUrl ?? FALLBACK_IMAGE})` }}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-jbj-deep/5 to-jbj-deep/75" />
        <div className="absolute inset-x-4 top-3.5 z-10 flex items-center gap-2.5">
          <Link
            to="/projects"
            aria-label="Back to projects"
            className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border border-jbj-ivory/25 bg-jbj-deep/40 text-jbj-ivory backdrop-blur-sm transition hover:bg-jbj-deep/60"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.7} />
          </Link>
          <Eyebrow className="mb-0 text-jbj-sand">{project.category}</Eyebrow>
        </div>
        <div className="absolute right-5 bottom-4 left-5 z-10 text-jbj-ivory">
          <h1 className="max-w-[520px] font-display text-[32px] leading-[0.95] font-semibold sm:text-[37px]">{project.title}</h1>
          <div className="mt-1.5 text-[11.5px] text-jbj-ivory/70">
            {pct}% funded · {project.contributors} contributor{project.contributors === 1 ? '' : 's'} · target{' '}
            {displayKes(project.targetMinor, currencies, { approx: true })}
          </div>
        </div>
      </section>

      <div className="grid items-start gap-3.5 min-[900px]:grid-cols-[1.45fr_0.8fr]">
        <div className="grid gap-3">
          <Card className="p-4">
            <CardHead title="The project" action={<Pill tone={tone}>{PROJECT_STATUS_LABELS[project.status]}</Pill>} />
            <p className="text-[14px] leading-relaxed text-[#3d3f37]">{project.description}</p>
            <p className="mt-2 text-[13px] leading-relaxed text-jbj-muted">{project.purpose}</p>
            <div className="my-3 h-px bg-jbj-charcoal/10" />
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              {project.objectives.map((o) => (
                <div key={o} className="flex items-start gap-2 text-[12px] text-[#3d3f37]">
                  <Check className="mt-px h-3 w-3 shrink-0 text-jbj-emerald" strokeWidth={2} />
                  {o}
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <CardHead title="Budget & timeline" action={<span className="text-[12.5px] font-bold text-jbj-emerald">Full budget</span>} />
            <div className="grid gap-4 sm:grid-cols-[1.2fr_0.8fr]">
              <div className="text-[12px]">
                {project.budgetItems.map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-3 border-b border-jbj-charcoal/8 py-1.5 last:border-0">
                    <span>{b.label}</span>
                    <b className="shrink-0 tabular-nums">{displayKes(b.amountMinor, currencies, { approx: true })}</b>
                  </div>
                ))}
                <div className="flex items-center justify-between pt-1.5 font-bold">
                  <span>Total project budget</span>
                  <span className="text-jbj-emerald tabular-nums">{displayKes(project.budgetMinor, currencies, { approx: true })}</span>
                </div>
              </div>
              <div className="rounded-xl border border-jbj-charcoal/10 bg-jbj-soft p-3">
                <Eyebrow className="text-[10px]">Timeline</Eyebrow>
                <div className="text-[12.5px] font-bold">Started {project.startAt ? formatDate(project.startAt) : 'to be agreed'}</div>
                <Progress value={pct} className="mt-2 mb-1.5" />
                <div className="text-[11.5px] text-jbj-muted">
                  Expected completion
                  <div className="text-[12.5px] font-bold text-jbj-charcoal">{project.endAt ? formatDate(project.endAt) : 'To be agreed'}</div>
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <CardHead
              title="Latest updates"
              action={
                canPostUpdate ? (
                  <Button variant="secondary" size="sm" onClick={() => setUpdateOpen(true)}>
                    <MessageSquarePlus className="h-3 w-3" strokeWidth={1.8} /> Post update
                  </Button>
                ) : (
                  <span className="text-[12.5px] font-bold text-jbj-emerald">All updates</span>
                )
              }
            />
            {project.updates.length === 0 ? (
              <p className="text-[12.5px] leading-relaxed text-jbj-muted">
                No updates have been posted yet. The committee will share progress here as the work moves.
              </p>
            ) : (
              <div className="grid gap-3">
                {project.updates.map((u) => (
                  <UpdateItem key={u.id} update={u} highlighted={u.id === highlightUpdateId} />
                ))}
              </div>
            )}
          </Card>
        </div>

        <aside className="rounded-[18px] border border-jbj-charcoal/12 bg-jbj-surface p-4 shadow-card min-[900px]:sticky lg:top-5">
          <Eyebrow>Raised so far</Eyebrow>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-[37px] leading-none font-semibold text-jbj-emerald tabular-nums">
              {displayKes(project.raisedMinor, currencies, { approx: true })}
            </span>
            <span className="text-[11.5px] text-jbj-muted">of {displayKes(project.targetMinor, currencies, { approx: true })}</span>
          </div>
          <Progress value={pct} className="mt-2.5" />
          <div className="mt-1 flex items-center justify-between text-[11px] text-jbj-muted">
            <span>{pct}% funded</span>
            <span>{displayKes(remaining, currencies, { approx: true })} remaining</span>
          </div>
          {preferred !== 'KES' && rate ? (
            <div className="mt-1 text-[10.5px] leading-relaxed text-jbj-muted">
              Shown in {preferred} at KES {rate}/{preferred} · budgets and the ledger are kept in KES.
            </div>
          ) : null}
          <div className="my-3 h-px bg-jbj-charcoal/10" />

          {open ? (
            <>
              <Eyebrow className="text-[10.5px]">Choose an amount</Eyebrow>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {amounts.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setPickedAmount(a)}
                    aria-pressed={amount === a}
                    className={
                      amount === a
                        ? 'cursor-pointer rounded-lg border border-jbj-emerald bg-jbj-emerald px-1 py-2 text-[12.5px] font-bold text-jbj-ivory'
                        : 'cursor-pointer rounded-lg border border-jbj-charcoal/12 bg-jbj-soft px-1 py-2 text-[12.5px] font-bold text-jbj-emerald transition hover:border-jbj-bronze/40'
                    }
                  >
                    {a.toLocaleString('en-KE')}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between rounded-[10px] border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2.5">
                <span className="text-[12px] font-bold text-jbj-muted">{currencySymbol(preferred)}</span>
                <b className="text-[14px] tabular-nums">{amount.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
                <span className="text-[11.5px] text-jbj-muted">{preferred}</span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <span className="rounded-lg border border-jbj-emerald bg-jbj-emerald/5 px-1 py-1.5 text-center text-[11px] font-bold text-jbj-emerald">M-Pesa</span>
                <span className="rounded-lg border border-jbj-charcoal/12 bg-jbj-soft px-1 py-1.5 text-center text-[11px] font-bold">Card</span>
                <span className="rounded-lg border border-jbj-charcoal/12 bg-jbj-soft px-1 py-1.5 text-center text-[11px] font-bold">Bank</span>
              </div>
              <Link to={`/give?project=${project.id}&amount=${amount}`} className="mt-2.5 block">
                <Button variant="primary" className="w-full py-3">
                  Contribute {formatMoney(amount * 100, preferred)} <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
                </Button>
              </Link>
              <p className="mt-2 text-[11px] leading-relaxed text-jbj-muted">
                Give by M-Pesa prompt, card or bank transfer. Card and M-Pesa prompt gifts confirm themselves; you can also pay by Paybill,
                Till or bank and share the reference for the treasurer. Every gift is recorded against this project, and Zakat stays in its
                own fund.
              </p>
            </>
          ) : (
            <p className="rounded-xl bg-jbj-soft px-3 py-2.5 text-[12px] leading-relaxed text-jbj-muted">
              This project is complete and closed for new gifts. Its confirmed total stays in the ledger for the family record.
            </p>
          )}

          <div className="my-3 h-px bg-jbj-charcoal/10" />
          <div className="flex items-center gap-2 text-[11.5px] text-jbj-muted">
            <Lock className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> Receipt issued in your giving history
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-[11.5px] text-jbj-muted">
            <Users className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> {project.contributors} family member{project.contributors === 1 ? '' : 's'} have given
          </div>
        </aside>
      </div>

      {canPostUpdate ? (
        <UpdateDialog
          projectId={project.id}
          open={updateOpen}
          onClose={() => {
            setUpdateOpen(false);
            invalidate();
          }}
        />
      ) : null}
    </div>
  );
}
