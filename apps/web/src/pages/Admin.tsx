import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Check, Copy, MailPlus, ShieldAlert, UserPlus, X } from 'lucide-react';
import {
  ROLE_LABELS,
  ROLES,
  apiErrorMessage,
  canManageMembers,
  createInvitationSchema,
  prettyPhone
} from '@jbj/shared';
import {
  Avatar,
  Button,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Field,
  FormAlert,
  Input,
  PageHead,
  Pill,
  Select,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from '@jbj/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { firstName, formatDate, formatDateTime, greeting, humaniseAction } from '../lib/format';
import type { AuditEntry, Branch, CreatedInvitation, Invitation, Profile } from '../lib/types';

type InviteFormInput = z.input<typeof createInvitationSchema>;
type InviteFormOutput = z.output<typeof createInvitationSchema>;

const approvalsQuery = {
  queryKey: ['admin', 'approvals'] as const,
  queryFn: async (): Promise<Profile[]> => unwrap(await api.GET('/api/admin/approvals'))
};

const invitationsQuery = {
  queryKey: ['admin', 'invitations'] as const,
  queryFn: async (): Promise<Invitation[]> => unwrap(await api.GET('/api/admin/invitations'))
};

const branchesQuery = {
  queryKey: ['admin', 'branches'] as const,
  queryFn: async (): Promise<Branch[]> => unwrap(await api.GET('/api/admin/branches'))
};

const auditQuery = {
  queryKey: ['admin', 'audit'] as const,
  queryFn: async (): Promise<AuditEntry[]> => unwrap(await api.GET('/api/admin/audit'))
};

type Notice = { tone: 'success' | 'error'; text: string };

function NoticeBar({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  return (
    <div className="mb-3">
      <FormAlert tone={notice.tone === 'success' ? 'success' : 'error'}>
        <span className="inline-flex items-center gap-1.5">
          {notice.tone === 'success' ? <Check className="h-3.5 w-3.5" strokeWidth={2.2} /> : null}
          {notice.text}
        </span>
      </FormAlert>
    </div>
  );
}

function LoadingRow({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 py-6 text-[13px] text-jbj-muted" role="status">
      <Spinner className="text-jbj-emerald" /> {label}
    </div>
  );
}

function QueryError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div className="grid gap-2.5 py-2">
      <FormAlert>{apiErrorMessage(error, 'We could not load this list. Try again in a moment.')}</FormAlert>
      <div>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Approvals                                                           */
/* ------------------------------------------------------------------ */

function ApprovalsPanel() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<Notice | null>(null);
  const approvals = useQuery(approvalsQuery);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'] });

  const approve = useMutation({
    mutationFn: async (member: Profile) =>
      unwrap(await api.POST('/api/admin/approvals/{id}/approve', { params: { path: { id: member.id } } })),
    onSuccess: (_, member) => {
      setNotice({ tone: 'success', text: `${member.fullName} is approved and can sign in now. The decision is in the audit trail.` });
      void refresh();
    },
    onError: (error) => setNotice({ tone: 'error', text: apiErrorMessage(error, 'Could not approve this member.') })
  });

  const reject = useMutation({
    mutationFn: async (member: Profile) =>
      unwrap(await api.POST('/api/admin/approvals/{id}/reject', { params: { path: { id: member.id } } })),
    onSuccess: (_, member) => {
      setNotice({ tone: 'success', text: `${member.fullName} was declined. They will not be able to sign in.` });
      void refresh();
    },
    onError: (error) => setNotice({ tone: 'error', text: apiErrorMessage(error, 'Could not decline this member.') })
  });

  const busy = approve.isPending || reject.isPending;

  return (
    <div>
      <NoticeBar notice={notice} />
      {approvals.isPending ? (
        <LoadingRow label="Loading member requests…" />
      ) : approvals.isError ? (
        <QueryError error={approvals.error} onRetry={() => void approvals.refetch()} />
      ) : approvals.data.length === 0 ? (
        <div className="py-8 text-center">
          <div className="font-display text-[22px] font-semibold">All caught up</div>
          <p className="mx-auto mt-1 max-w-[340px] text-[12.5px] leading-relaxed text-jbj-muted">
            No one is waiting for approval. Invited members appear here as soon as they confirm their phone and submit a profile.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[580px] border-collapse text-left">
            <thead>
              <tr>
                {['Member', 'Phone', 'Branch', 'Registered', ''].map((heading) => (
                  <th
                    key={heading}
                    className="border-b border-jbj-charcoal/12 px-2 pb-2 text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {approvals.data.map((member) => (
                <tr key={member.id} className="border-b border-jbj-charcoal/5 last:border-0">
                  <td className="px-2 py-2.5">
                    <div className="flex items-center gap-2">
                      <Avatar initials={member.initials} tone="bg-jbj-gold text-[#3a2613]" size="xs" />
                      <div className="min-w-0">
                        <b className="block text-[12.5px]">{member.fullName}</b>
                        <span className="block text-[10.5px] text-jbj-muted">
                          {member.household ?? member.email ?? 'Household not added'}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-[12px] whitespace-nowrap">{prettyPhone(member.phone)}</td>
                  <td className="px-2 py-2.5 text-[12px]">{member.branch?.name ?? '—'}</td>
                  <td className="px-2 py-2.5 text-[12px] whitespace-nowrap text-jbj-muted">{formatDate(member.joinedAt)}</td>
                  <td className="px-2 py-2.5">
                    <div className="flex justify-end gap-1.5">
                      <Button variant="ghost" size="sm" disabled={busy} onClick={() => reject.mutate(member)}>
                        Decline
                      </Button>
                      <Button variant="primary" size="sm" disabled={busy} onClick={() => approve.mutate(member)}>
                        {approve.isPending && approve.variables?.id === member.id ? <Spinner /> : <Check className="h-3 w-3" strokeWidth={2} />}
                        Approve
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3 border-t border-jbj-charcoal/8 pt-2.5 text-[11.5px] leading-relaxed text-jbj-muted">
        Every member confirms their phone before they appear here. Approving opens the doors; declining is final and both are recorded.
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Invitations                                                         */
/* ------------------------------------------------------------------ */

function InviteDialog({
  branches,
  canAssignRoles,
  onCreated
}: {
  branches: Branch[];
  canAssignRoles: boolean;
  onCreated: (invitation: CreatedInvitation) => void;
}) {
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const form = useForm<InviteFormInput, unknown, InviteFormOutput>({
    resolver: zodResolver(createInvitationSchema),
    mode: 'onTouched',
    defaultValues: { fullName: '', phone: '', role: 'MEMBER', branchId: '' }
  });

  const create = useMutation({
    mutationFn: async (values: InviteFormOutput) =>
      unwrap(
        await api.POST('/api/admin/invitations', {
          body: {
            fullName: values.fullName,
            phone: values.phone,
            role: values.role,
            branchId: values.branchId,
            expiresInDays: 14
          }
        })
      ),
    onSuccess: (data) => {
      handleOpen(false);
      onCreated(data);
    },
    onError: (error) => setFailure(apiErrorMessage(error, 'Could not create the invitation. Try again in a moment.'))
  });

  function handleOpen(next: boolean) {
    setOpen(next);
    if (!next) {
      form.reset();
      setFailure(null);
      create.reset();
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>
        <Button variant="primary" size="sm">
          <UserPlus className="h-3.5 w-3.5" strokeWidth={1.8} /> Invite a member
        </Button>
      </DialogTrigger>
      <DialogContent title="Invite a member" description="They receive a private link. Nobody can join JBJ without one.">
        <form
          noValidate
          className="grid gap-3.5"
          onSubmit={form.handleSubmit((values) => {
            setFailure(null);
            create.mutate(values);
          })}
        >
          <Field label="Full name" htmlFor="invite-name" error={form.formState.errors.fullName?.message}>
            <Input
              id="invite-name"
              autoComplete="off"
              placeholder="Amina Abdalla"
              invalid={Boolean(form.formState.errors.fullName)}
              {...form.register('fullName')}
            />
          </Field>
          <Field
            label="Phone number"
            htmlFor="invite-phone"
            hint="Kenyan numbers can start with 07… We text the joining code to this number."
            error={form.formState.errors.phone?.message}
          >
            <Input
              id="invite-phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="0712 345 678"
              invalid={Boolean(form.formState.errors.phone)}
              {...form.register('phone')}
            />
          </Field>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field
              label="Role"
              htmlFor="invite-role"
              hint={canAssignRoles ? undefined : 'Only a super admin can invite for another role.'}
              error={form.formState.errors.role?.message}
            >
              <Select id="invite-role" {...form.register('role')}>
                {(canAssignRoles ? ROLES : (['MEMBER'] as const)).map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Branch" optional htmlFor="invite-branch" error={form.formState.errors.branchId?.message}>
              <Select id="invite-branch" {...form.register('branchId')}>
                <option value="">No branch yet</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {failure ? <FormAlert>{failure}</FormAlert> : null}
          <div className="mt-1 flex items-center justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost" size="sm">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" disabled={create.isPending}>
              {create.isPending ? (
                <>
                  <Spinner /> Creating…
                </>
              ) : (
                <>
                  <MailPlus className="h-3.5 w-3.5" strokeWidth={1.8} /> Create invitation
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function statusPill(invitation: Invitation) {
  if (invitation.status === 'ACCEPTED') return <Pill tone="green">Accepted</Pill>;
  if (invitation.status === 'REVOKED') return <Pill tone="plain">Withdrawn</Pill>;
  if (invitation.expired) return <Pill tone="terracotta">Expired</Pill>;
  return <Pill tone="gold">Pending</Pill>;
}

function InvitationsPanel({ canAssignRoles }: { canAssignRoles: boolean }) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [created, setCreated] = useState<CreatedInvitation | null>(null);
  const [copied, setCopied] = useState(false);

  const invitations = useQuery(invitationsQuery);
  const branches = useQuery(branchesQuery);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'] });

  const revoke = useMutation({
    mutationFn: async (invitation: Invitation) =>
      unwrap(await api.POST('/api/admin/invitations/{id}/revoke', { params: { path: { id: invitation.id } } })),
    onSuccess: (_, invitation) => {
      setNotice({ tone: 'success', text: `The invitation for ${invitation.fullName} was withdrawn. The link no longer works.` });
      void refresh();
    },
    onError: (error) => setNotice({ tone: 'error', text: apiErrorMessage(error, 'Could not withdraw this invitation.') })
  });

  const copyLink = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice({ tone: 'error', text: 'Copying is blocked here. Select the link and copy it yourself.' });
    }
  };

  return (
    <div>
      {created ? (
        <div className="mb-3 rounded-2xl border border-jbj-emerald/25 bg-jbj-emerald/5 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-emerald uppercase">
                Invitation ready for {created.fullName}
              </div>
              <p className="mt-0.5 max-w-[520px] text-[12px] leading-relaxed text-jbj-muted">
                Share this link privately — WhatsApp or SMS is fine. It is shown once and expires on {formatDate(created.expiresAt)}.
                If it gets lost, withdraw the invitation and create another.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setCreated(null)}>
              <X className="h-3 w-3" strokeWidth={1.8} /> Dismiss
            </Button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Input
              readOnly
              aria-label="Invitation link"
              value={created.inviteUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="min-w-[220px] flex-1 font-mono text-[12px]"
            />
            <Button variant="primary" size="sm" onClick={() => void copyLink()}>
              {copied ? <Check className="h-3 w-3" strokeWidth={2} /> : <Copy className="h-3 w-3" strokeWidth={1.8} />}
              {copied ? 'Copied' : 'Copy link'}
            </Button>
          </div>
        </div>
      ) : null}

      <NoticeBar notice={notice} />

      {invitations.isPending ? (
        <LoadingRow label="Loading invitations…" />
      ) : invitations.isError ? (
        <QueryError error={invitations.error} onRetry={() => void invitations.refetch()} />
      ) : invitations.data.length === 0 ? (
        <div className="py-8 text-center">
          <div className="font-display text-[22px] font-semibold">No invitations yet</div>
          <p className="mx-auto mt-1 max-w-[340px] text-[12.5px] leading-relaxed text-jbj-muted">
            Use “Invite a member” to create a private link for someone the committee has agreed to welcome.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left">
            <thead>
              <tr>
                {['Invited person', 'Phone', 'Branch', 'Role', 'Status', 'Expires', ''].map((heading) => (
                  <th
                    key={heading}
                    className="border-b border-jbj-charcoal/12 px-2 pb-2 text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {invitations.data.map((invitation) => {
                const open = invitation.status === 'PENDING' && !invitation.expired;
                return (
                  <tr key={invitation.id} className="border-b border-jbj-charcoal/5 last:border-0">
                    <td className="px-2 py-2.5">
                      <b className="block text-[12.5px]">{invitation.fullName}</b>
                      <span className="block text-[10.5px] text-jbj-muted">
                        {invitation.invitedBy ? `Invited by ${invitation.invitedBy.fullName}` : 'Committee invitation'}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-[12px] whitespace-nowrap">{prettyPhone(invitation.phone)}</td>
                    <td className="px-2 py-2.5 text-[12px]">{invitation.branch?.name ?? '—'}</td>
                    <td className="px-2 py-2.5 text-[12px]">{ROLE_LABELS[invitation.role]}</td>
                    <td className="px-2 py-2.5">{statusPill(invitation)}</td>
                    <td className="px-2 py-2.5 text-[12px] whitespace-nowrap text-jbj-muted">{formatDate(invitation.expiresAt)}</td>
                    <td className="px-2 py-2.5 text-right">
                      {open ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={revoke.isPending}
                          onClick={() => revoke.mutate(invitation)}
                        >
                          {revoke.isPending && revoke.variables?.id === invitation.id ? <Spinner /> : null}
                          Withdraw
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-jbj-charcoal/8 pt-2.5">
        <span className="text-[11.5px] leading-relaxed text-jbj-muted">
          Invitations are single-use and expire after 14 days. Committee members can invite members; only a super admin can invite for another role.
        </span>
        {branches.data ? (
          <InviteDialog
            branches={branches.data}
            canAssignRoles={canAssignRoles}
            onCreated={(invitation) => {
              setNotice(null);
              setCopied(false);
              setCreated(invitation);
              void refresh();
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Audit trail                                                         */
/* ------------------------------------------------------------------ */

function AuditPanel() {
  const audit = useQuery(auditQuery);

  if (audit.isPending) return <LoadingRow label="Loading the audit trail…" />;
  if (audit.isError) return <QueryError error={audit.error} onRetry={() => void audit.refetch()} />;
  if (audit.data.length === 0) {
    return (
      <div className="py-8 text-center">
        <div className="font-display text-[22px] font-semibold">Nothing recorded yet</div>
        <p className="mt-1 text-[12.5px] text-jbj-muted">Sign-ins, invitations, approvals and role changes appear here as they happen.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="text-[11.5px]">
        {audit.data.map((entry) => (
          <div key={entry.id} className="flex items-start gap-2.5 border-b border-jbj-charcoal/8 py-2.5 last:border-0">
            <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-jbj-gold" />
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px]">
                <b>{entry.actor?.fullName ?? 'System'}</b> · {humaniseAction(entry.action)}
              </div>
              <div className="mt-0.5 text-[11px] text-jbj-muted">
                {entry.targetType ? `Target: ${entry.targetType}` : 'Platform'}
                {entry.actor ? '' : ' · no member attached'}
              </div>
            </div>
            <span className="shrink-0 text-[11px] whitespace-nowrap text-jbj-muted">{formatDateTime(entry.createdAt)}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 border-t border-jbj-charcoal/8 pt-2.5 text-[11.5px] text-jbj-muted">
        The newest 50 entries. Only a super admin can read this page.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The desk                                                            */
/* ------------------------------------------------------------------ */

function CommitteeDesk({ actor }: { actor: Profile }) {
  const isSuper = actor.role === 'SUPER_ADMIN';
  const [tab, setTab] = useState<'approvals' | 'invitations' | 'audit'>('approvals');

  const approvals = useQuery(approvalsQuery);
  const invitations = useQuery(invitationsQuery);
  const branches = useQuery(branchesQuery);

  const waiting = approvals.data?.length;
  const openInvitations = invitations.data?.filter((item) => item.status === 'PENDING' && !item.expired).length;

  const sub =
    waiting === undefined || openInvitations === undefined
      ? 'Approvals, invitations and the audit trail in one place.'
      : waiting === 0
        ? `Nothing is waiting for approval · ${openInvitations} open ${openInvitations === 1 ? 'invitation' : 'invitations'}.`
        : `${waiting} ${waiting === 1 ? 'request' : 'requests'} waiting · ${openInvitations} open ${openInvitations === 1 ? 'invitation' : 'invitations'}.`;

  const stats: { k: string; v: string; s: string; small?: boolean }[] = [
    {
      k: 'Awaiting approval',
      v: waiting === undefined ? '—' : String(waiting),
      s: 'Invited, phone verified, waiting for a decision'
    },
    {
      k: 'Open invitations',
      v: openInvitations === undefined ? '—' : String(openInvitations),
      s: 'Private links not used yet'
    },
    {
      k: 'Branches',
      v: branches.data ? String(branches.data.length) : '—',
      s: 'Where members are listed'
    },
    {
      k: 'Your desk',
      v: ROLE_LABELS[actor.role],
      s: isSuper ? 'Includes roles and the audit trail' : 'Approvals and invitations',
      small: true
    }
  ];

  return (
    <div>
      <PageHead
        eyebrow="Committee desk"
        title={`${greeting()},`}
        italic={firstName(actor.fullName)}
        sub={sub}
      />

      <div className="mb-3 grid grid-cols-2 gap-2.5 min-[900px]:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.k} className="rounded-2xl border border-jbj-charcoal/12 bg-jbj-surface p-3 shadow-card">
            <div className="text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">{stat.k}</div>
            <div
              className={
                stat.small
                  ? 'mt-1.5 truncate font-display text-[21px] leading-none font-semibold'
                  : 'mt-1 font-display text-[27px] leading-none font-semibold tabular-nums'
              }
            >
              {stat.v}
            </div>
            <div className="mt-1 text-[11px] leading-snug text-jbj-muted">{stat.s}</div>
          </div>
        ))}
      </div>

      <Card className="min-w-0 p-4">
        <Tabs value={tab} onValueChange={(value) => setTab(value as typeof tab)}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <TabsList>
              <TabsTrigger value="approvals">
                Approvals{waiting ? ` · ${waiting}` : ''}
              </TabsTrigger>
              <TabsTrigger value="invitations">
                Invitations{openInvitations ? ` · ${openInvitations}` : ''}
              </TabsTrigger>
              {isSuper ? <TabsTrigger value="audit">Audit trail</TabsTrigger> : null}
            </TabsList>
          </div>
          <TabsContent value="approvals">
            <ApprovalsPanel />
          </TabsContent>
          <TabsContent value="invitations">
            <InvitationsPanel canAssignRoles={isSuper} />
          </TabsContent>
          {isSuper ? (
            <TabsContent value="audit">
              <AuditPanel />
            </TabsContent>
          ) : null}
        </Tabs>
      </Card>
    </div>
  );
}

function MembersOnly() {
  return (
    <div className="mx-auto max-w-[560px] py-6">
      <Card className="p-6 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
          <ShieldAlert className="h-5 w-5" strokeWidth={1.8} />
        </span>
        <h1 className="mt-3 font-display text-[28px] leading-none font-semibold">This desk is for the committee</h1>
        <p className="mx-auto mt-2 max-w-[380px] text-[13px] leading-relaxed text-jbj-muted">
          Your membership is active, but approvals and invitations are handled by committee members and super admins.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center justify-center rounded-full border border-jbj-bronze/30 bg-jbj-surface px-4 py-2.5 text-[14px] font-bold text-jbj-emerald transition hover:bg-jbj-soft"
        >
          Back to home
        </Link>
      </Card>
    </div>
  );
}

export default function Admin() {
  const { user } = useAuth();
  if (!user) return null;
  if (!canManageMembers(user.role)) return <MembersOnly />;
  return <CommitteeDesk actor={user} />;
}
