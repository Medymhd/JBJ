import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ShieldAlert, X } from 'lucide-react';
import {
  ROLE_CHANGE_REASON_MAX,
  ROLE_LABELS,
  ROLE_MOTION_REASON_MAX,
  ROLE_MOTION_STATUS_LABELS,
  ROLE_MOTION_TYPES,
  ROLE_MOTION_TYPE_LABELS,
  ROLES,
  apiErrorMessage,
  canManageMembers,
  invitationNeedsDifferentApprover,
  prettyPhone
} from '@jbj/shared';
import {
  Avatar,
  Button,
  Card,
  Dialog,
  DialogContent,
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
  TabsTrigger,
  Textarea
} from '@jbj/ui';
import { InviteMemberDialog } from '../components/InviteMemberDialog';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { firstName, formatDate, formatDateTime, greeting, humaniseAction } from '../lib/format';
import type {
  AdminMemberList,
  AuditEntry,
  Branch,
  CreatedInvitation,
  Invitation,
  PendingApproval,
  Profile,
  Role,
  RoleChangeRequest,
  RoleChangeResult,
  RoleMotion,
  RoleMotionList
} from '../lib/types';

const approvalsQuery = {
  queryKey: ['admin', 'approvals'] as const,
  queryFn: async (): Promise<PendingApproval[]> => unwrap(await api.GET('/api/admin/approvals'))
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

const adminMembersQuery = {
  queryKey: ['admin', 'members'] as const,
  queryFn: async (): Promise<AdminMemberList> => unwrap(await api.GET('/api/admin/members'))
};

const roleMotionsQuery = {
  queryKey: ['admin', 'role-motions'] as const,
  queryFn: async (): Promise<RoleMotionList> => unwrap(await api.GET('/api/admin/role-motions'))
};

const roleRequestsQuery = {
  queryKey: ['admin', 'role-change-requests'] as const,
  queryFn: async (): Promise<RoleChangeRequest[]> => unwrap(await api.GET('/api/admin/role-change-requests'))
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

function roleTone(role: Role): 'plain' | 'gold' | 'green' | 'terracotta' {
  if (role === 'SUPER_ADMIN') return 'terracotta';
  if (role === 'TREASURER') return 'gold';
  if (role === 'COMMITTEE') return 'green';
  return 'plain';
}

/* ------------------------------------------------------------------ */
/* Approvals                                                           */
/* ------------------------------------------------------------------ */

function ApprovalsPanel() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmDeclineId, setConfirmDeclineId] = useState<string | null>(null);
  const approvals = useQuery(approvalsQuery);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'] });

  const approve = useMutation({
    mutationFn: async (member: PendingApproval) =>
      unwrap(await api.POST('/api/admin/approvals/{id}/approve', { params: { path: { id: member.id } } })),
    onSuccess: (_, member) => {
      setNotice({
        tone: 'success',
        text: `${member.fullName} is approved as ${ROLE_LABELS[member.role]} and can sign in now. The decision is in the audit trail.`
      });
      void refresh();
    },
    onError: (error) => setNotice({ tone: 'error', text: apiErrorMessage(error, 'Could not approve this member.') })
  });

  const reject = useMutation({
    mutationFn: async (member: PendingApproval) =>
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
          <p className="mx-auto mt-1 max-w-[360px] text-[12.5px] leading-relaxed text-jbj-muted">
            No one is waiting for approval. Invited members appear here as soon as they confirm their phone and submit a profile.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr>
                {['Member', 'Offered role', 'Phone', 'Branch', 'Registered', ''].map((heading) => (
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
                  <td className="px-2 py-2.5">
                    <Pill tone={roleTone(member.role)}>{ROLE_LABELS[member.role]}</Pill>
                  </td>
                  <td className="px-2 py-2.5 text-[12px] whitespace-nowrap">{prettyPhone(member.phone)}</td>
                  <td className="px-2 py-2.5 text-[12px]">{member.branch?.name ?? '—'}</td>
                  <td className="px-2 py-2.5 text-[12px] whitespace-nowrap text-jbj-muted">{formatDate(member.joinedAt)}</td>
                  <td className="px-2 py-2.5">
                    {!member.canDecide ? (
                      <div className="max-w-[220px] text-right text-[11px] leading-relaxed text-jbj-muted">
                        {member.decisionHint ?? 'Another committee member must decide this invitation.'}
                      </div>
                    ) : confirmDeclineId === member.id ? (
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <span className="text-[11.5px] font-semibold text-jbj-terracotta">Decline {member.fullName}? This cannot be undone.</span>
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmDeclineId(null)}>
                          Keep
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          className="bg-jbj-terracotta text-jbj-ivory hover:bg-[#a8432c]"
                          disabled={busy}
                          onClick={() => {
                            setConfirmDeclineId(null);
                            reject.mutate(member);
                          }}
                        >
                          {reject.isPending && reject.variables?.id === member.id ? <Spinner /> : null}
                          Decline
                        </Button>
                      </div>
                    ) : (
                      <div className="flex justify-end gap-1.5">
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmDeclineId(member.id)}>
                          Decline
                        </Button>
                        <Button variant="primary" size="sm" disabled={busy} onClick={() => approve.mutate(member)}>
                          {approve.isPending && approve.variables?.id === member.id ? <Spinner /> : <Check className="h-3 w-3" strokeWidth={2} />}
                          Approve
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3 border-t border-jbj-charcoal/8 pt-2.5 text-[11.5px] leading-relaxed text-jbj-muted">
        Every member confirms their phone before they appear here. Approving opens the doors with the role offered on the
        invitation. Committee and treasurer invitations need a different approver from the person who sent them.
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Invitations                                                         */
/* ------------------------------------------------------------------ */

function statusPill(invitation: Invitation) {
  if (invitation.status === 'ACCEPTED') return <Pill tone="green">Accepted</Pill>;
  if (invitation.status === 'REVOKED') return <Pill tone="plain">Withdrawn</Pill>;
  if (invitation.expired) return <Pill tone="terracotta">Expired</Pill>;
  return <Pill tone="gold">Pending</Pill>;
}

function InvitationsPanel({ actorRole }: { actorRole: Role }) {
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

  const createdNeedsSecond = created ? invitationNeedsDifferentApprover(created.role) : false;

  return (
    <div>
      {created ? (
        <div className="mb-3 rounded-2xl border border-jbj-emerald/25 bg-jbj-emerald/5 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-emerald uppercase">
                Invitation ready for {created.fullName}
              </div>
              <p className="mt-0.5 max-w-[560px] text-[12px] leading-relaxed text-jbj-muted">
                Offered role: <b className="text-jbj-charcoal">{ROLE_LABELS[created.role]}</b>. Share this link privately — WhatsApp or
                SMS is fine. It is shown once and expires on {formatDate(created.expiresAt)}.
                {createdNeedsSecond
                  ? ' Once they register, a different committee member or super admin must approve them.'
                  : ' Once they register, the committee reviews and approves them.'}{' '}
                If the link gets lost, withdraw the invitation and create another.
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
          <p className="mx-auto mt-1 max-w-[360px] text-[12.5px] leading-relaxed text-jbj-muted">
            Use “Invite someone” to create a private link for a person the committee has agreed to welcome — as a member, committee
            member, treasurer, or super admin.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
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
                    <td className="px-2 py-2.5 text-[12px]">
                      <span className="inline-flex items-center gap-1.5">
                        {ROLE_LABELS[invitation.role]}
                        {invitation.status === 'PENDING' && invitationNeedsDifferentApprover(invitation.role) ? (
                          <span className="text-[10px] text-jbj-muted">2 approvers</span>
                        ) : null}
                      </span>
                    </td>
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
        <span className="max-w-[620px] text-[11.5px] leading-relaxed text-jbj-muted">
          Invitations are single-use and expire after 14 days. Committee members can invite for member, committee or treasurer; only
          a super admin can invite a super admin. Invitations for committee, treasurer or super admin need a second approver other
          than the person who sent them.
        </span>
        {branches.data ? (
          <InviteMemberDialog
            branches={branches.data}
            actorRole={actorRole}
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
/* Members & roles                                                     */
/* ------------------------------------------------------------------ */

function RoleChangeDialog({
  actor,
  member,
  activeSuperAdmins,
  onClose,
  onDone
}: {
  actor: Profile;
  member: Profile;
  activeSuperAdmins: number;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [role, setRole] = useState<Role>(member.role);
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const demotingSuper = member.role === 'SUPER_ADMIN' && role !== 'SUPER_ADMIN';
  const needsOtherSuper = demotingSuper && activeSuperAdmins >= 3;
  const needsExplicitConfirm = demotingSuper && activeSuperAdmins <= 2;

  const change = useMutation({
    mutationFn: async (): Promise<RoleChangeResult> =>
      unwrap(
        await api.PATCH('/api/admin/users/{id}/role', {
          params: { path: { id: member.id } },
          body: {
            role,
            reason: reason.trim(),
            ...(needsExplicitConfirm ? { confirmSuperAdmin: confirm } : {})
          }
        })
      ),
    onSuccess: (result) => onDone(result.message),
    onError: (err) => setError(apiErrorMessage(err, 'Could not change that role. Try again in a moment.'))
  });

  const submit = () => {
    if (reason.trim().length < 3) {
      setError('Write a short reason (at least 3 characters).');
      return;
    }
    if (needsExplicitConfirm && !confirm) {
      setError('Tick the confirmation to remove super admin access.');
      return;
    }
    setError(null);
    change.mutate();
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !change.isPending) onClose();
      }}
    >
      <DialogContent
        title={`Change role for ${member.fullName}`}
        description="Super admin action. The reason, the old role and the new role are recorded in the audit trail."
      >
        <div className="grid gap-3.5">
          {error ? <FormAlert>{error}</FormAlert> : null}
          <Field label="New role" htmlFor="role-change-select" hint="Only the four fixed roles exist: member, committee, treasurer, super admin.">
            <Select id="role-change-select" value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {ROLES.map((item) => (
                <option key={item} value={item}>
                  {ROLE_LABELS[item]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Reason"
            htmlFor="role-change-reason"
            hint="The member sees this in their notification, and it stays in the audit trail."
            error={reason.length > 0 && reason.trim().length < 3 ? 'Write at least 3 characters.' : undefined}
          >
            <Textarea
              id="role-change-reason"
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={ROLE_CHANGE_REASON_MAX}
              placeholder="e.g. Elected treasurer at the AGM on 20 December."
            />
          </Field>
          {needsOtherSuper ? (
            <p className="rounded-xl border border-jbj-gold/30 bg-jbj-gold/10 px-3 py-2 text-[11.5px] leading-relaxed text-[#6b5a3f]">
              Another active super admin must confirm this demotion before it takes effect. They will be notified, and you cannot
              confirm it yourself.
            </p>
          ) : null}
          {needsExplicitConfirm ? (
            <label className="flex items-start gap-2 rounded-xl border border-jbj-terracotta/25 bg-jbj-terracotta/5 px-3 py-2.5 text-[11.5px] leading-relaxed text-[#7a4533]">
              <input
                type="checkbox"
                checked={confirm}
                onChange={(event) => setConfirm(event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#a8432c]"
              />
              <span>
                I confirm removing super admin access from {member.fullName}. You will be the only super admin who remains.
              </span>
            </label>
          ) : null}
          <div className="mt-1 flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={change.isPending}>
              Cancel
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={submit} disabled={change.isPending}>
              {change.isPending ? <Spinner /> : <Check className="h-3 w-3" strokeWidth={2.2} />}
              {needsOtherSuper ? 'Request confirmation' : 'Save role'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function motionTone(status: RoleMotion['status']): 'gold' | 'green' | 'terracotta' | 'plain' {
  if (status === 'OPEN') return 'gold';
  if (status === 'APPLIED') return 'green';
  if (status === 'REJECTED') return 'terracotta';
  return 'plain';
}

type MotionForm = { type: (typeof ROLE_MOTION_TYPES)[number]; userId: string; reason: string };

function MembersRolesPanel({ actor }: { actor: Profile }) {
  const queryClient = useQueryClient();
  const isSuper = actor.role === 'SUPER_ADMIN';
  const isCommittee = actor.role === 'COMMITTEE';
  const [notice, setNotice] = useState<Notice | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | Role>('ALL');
  const [editing, setEditing] = useState<Profile | null>(null);
  const [motionForm, setMotionForm] = useState<MotionForm | null>(null);

  const membersQuery = useQuery(adminMembersQuery);
  const motionsQuery = useQuery(roleMotionsQuery);
  const requestsQuery = useQuery({ ...roleRequestsQuery, enabled: isSuper });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'] });

  const members = useMemo(() => membersQuery.data?.members ?? [], [membersQuery.data]);
  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((member) => {
      if (roleFilter !== 'ALL' && member.role !== roleFilter) return false;
      if (!q) return true;
      return (
        member.fullName.toLowerCase().includes(q) ||
        member.phone.includes(q) ||
        (member.email ?? '').toLowerCase().includes(q) ||
        (member.branch?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [members, search, roleFilter]);

  const pendingRequests = (requestsQuery.data ?? []).filter((request) => request.status === 'PENDING');
  const motions = useMemo(() => {
    const rows = motionsQuery.data?.motions ?? [];
    return [...rows].sort((a, b) => Number(b.status === 'OPEN') - Number(a.status === 'OPEN'));
  }, [motionsQuery.data]);

  const motionTargets = useMemo(() => {
    if (!motionForm) return [];
    if (motionForm.type === 'APPOINT_COMMITTEE') {
      return members.filter((member) => member.role === 'MEMBER' && member.status === 'ACTIVE');
    }
    return members.filter((member) => member.role === 'COMMITTEE' && member.status === 'ACTIVE' && member.id !== actor.id);
  }, [members, motionForm, actor.id]);

  const decideRequest = useMutation({
    mutationFn: async ({ request, action }: { request: RoleChangeRequest; action: 'confirm' | 'decline' }): Promise<RoleChangeResult> =>
      action === 'confirm'
        ? unwrap(await api.POST('/api/admin/role-change-requests/{id}/confirm', { params: { path: { id: request.id } } }))
        : unwrap(await api.POST('/api/admin/role-change-requests/{id}/decline', { params: { path: { id: request.id } } })),
    onSuccess: (result) => {
      setNotice({ tone: 'success', text: result.message });
      void refresh();
    },
    onError: (error) => {
      setNotice({ tone: 'error', text: apiErrorMessage(error, 'Could not update that request.') });
      void refresh();
    }
  });

  const vote = useMutation({
    mutationFn: async ({ motion, choice }: { motion: RoleMotion; choice: 'APPROVE' | 'REJECT' }): Promise<RoleMotion> =>
      unwrap(
        await api.POST('/api/admin/role-motions/{id}/votes', {
          params: { path: { id: motion.id } },
          body: { choice }
        })
      ),
    onSuccess: (motion) => {
      setNotice({
        tone: 'success',
        text:
          motion.status === 'APPLIED'
            ? `Motion passed. ${motion.target.fullName} is now ${ROLE_LABELS[motion.target.role]}.`
            : motion.status === 'REJECTED'
              ? 'The motion can no longer pass and is closed. The member’s role is unchanged.'
              : 'Vote recorded. The role changes automatically when the threshold is reached.'
      });
      void refresh();
    },
    onError: (error) => {
      setNotice({ tone: 'error', text: apiErrorMessage(error, 'Could not record that vote.') });
      void refresh();
    }
  });

  const openMotion = useMutation({
    mutationFn: async (input: MotionForm): Promise<RoleMotion> =>
      unwrap(await api.POST('/api/admin/role-motions', { body: { type: input.type, userId: input.userId, reason: input.reason.trim() } })),
    onSuccess: (motion) => {
      setNotice({
        tone: 'success',
        text: `${ROLE_MOTION_TYPE_LABELS[motion.type]} opened for ${motion.target.fullName}. It needs ${motion.required} approval${motion.required === 1 ? '' : 's'} and closes on ${formatDateTime(motion.expiresAt)}.`
      });
      setMotionForm(null);
      void refresh();
    },
    onError: (error) => setNotice({ tone: 'error', text: apiErrorMessage(error, 'Could not open that motion.') })
  });

  const startMotion = (type: MotionForm['type']) => {
    setNotice(null);
    setMotionForm({ type, userId: '', reason: '' });
  };

  const submitMotion = () => {
    if (!motionForm) return;
    if (!motionForm.userId) {
      setNotice({ tone: 'error', text: 'Choose the member this motion is about.' });
      return;
    }
    if (motionForm.reason.trim().length < 3) {
      setNotice({ tone: 'error', text: 'Write a reason (at least 3 characters).' });
      return;
    }
    setNotice(null);
    openMotion.mutate(motionForm);
  };

  const activeCommittee = membersQuery.data?.activeCommittee ?? 0;
  const activeSuperAdmins = membersQuery.data?.activeSuperAdmins ?? 0;

  return (
    <div>
      <NoticeBar notice={notice} />

      {isSuper && pendingRequests.length > 0 ? (
        <div className="mb-4 rounded-2xl border border-jbj-gold/35 bg-jbj-gold/10 p-3.5">
          <div className="text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">
            Waiting for a second super admin
          </div>
          <div className="mt-2 grid gap-2">
            {pendingRequests.map((request) => (
              <div key={request.id} className="rounded-xl border border-jbj-charcoal/10 bg-jbj-surface px-3 py-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-[220px] flex-1">
                    <b className="text-[12.5px]">
                      {request.requestedBy.fullName} wants to change {request.target.fullName} from{' '}
                      {ROLE_LABELS[request.fromRole]} to {ROLE_LABELS[request.toRole]}
                    </b>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-jbj-muted">Reason: {request.reason}</p>
                    <span className="mt-0.5 block text-[10.5px] text-jbj-muted">Requested {formatDateTime(request.createdAt)}</span>
                  </div>
                  {request.canDecide ? (
                    <div className="flex gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={decideRequest.isPending}
                        onClick={() => decideRequest.mutate({ request, action: 'decline' })}
                      >
                        Decline
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={decideRequest.isPending}
                        onClick={() => decideRequest.mutate({ request, action: 'confirm' })}
                      >
                        {decideRequest.isPending && decideRequest.variables?.request.id === request.id ? <Spinner /> : <Check className="h-3 w-3" strokeWidth={2.2} />}
                        Confirm change
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-jbj-muted">Waiting for another active super admin</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-display text-[22px] leading-tight font-semibold">Members</div>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-jbj-muted">
            {membersQuery.data
              ? `${members.length} active · ${activeCommittee} on committee · ${activeSuperAdmins} super admin${activeSuperAdmins === 1 ? '' : 's'}`
              : 'Active members and their roles.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, phone, email…"
            aria-label="Search active members"
            className="h-9 w-[220px] text-[12.5px]"
          />
          <Select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as 'ALL' | Role)}
            aria-label="Filter by role"
            className="h-9 w-[150px] text-[12.5px]"
          >
            <option value="ALL">All roles</option>
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="mt-3">
        {membersQuery.isPending ? (
          <LoadingRow label="Loading members…" />
        ) : membersQuery.isError ? (
          <QueryError error={membersQuery.error} onRetry={() => void membersQuery.refetch()} />
        ) : filteredMembers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-jbj-charcoal/15 px-4 py-6 text-center text-[12.5px] text-jbj-muted">
            No active members match this view.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr>
                  {['Member', 'Role', 'Branch', 'Joined', ''].map((heading) => (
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
                {filteredMembers.map((member) => {
                  const hasPending = pendingRequests.some((request) => request.target.id === member.id);
                  return (
                    <tr key={member.id} className="border-b border-jbj-charcoal/5 last:border-0">
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-2">
                          <Avatar initials={member.initials} tone="bg-jbj-emerald/10 text-jbj-emerald" size="xs" />
                          <div className="min-w-0">
                            <b className="block text-[12.5px]">
                              {member.fullName}
                              {member.id === actor.id ? <span className="ml-1.5 text-[10.5px] font-semibold text-jbj-muted">you</span> : null}
                            </b>
                            <span className="block text-[10.5px] text-jbj-muted">{prettyPhone(member.phone)}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <Pill tone={roleTone(member.role)}>{ROLE_LABELS[member.role]}</Pill>
                          {hasPending ? <span className="text-[10px] font-semibold text-jbj-bronze">change pending</span> : null}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-[12px]">{member.branch?.name ?? '—'}</td>
                      <td className="px-2 py-2.5 text-[12px] whitespace-nowrap text-jbj-muted">{formatDate(member.joinedAt)}</td>
                      <td className="px-2 py-2.5 text-right">
                        {isSuper && member.id !== actor.id ? (
                          <Button variant="ghost" size="sm" onClick={() => setEditing(member)} disabled={hasPending}>
                            Change role
                          </Button>
                        ) : isSuper ? (
                          <span className="text-[11px] text-jbj-muted">Another super admin manages yours</span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-5 border-t border-jbj-charcoal/8 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="font-display text-[22px] leading-tight font-semibold">Committee motions</div>
            <p className="mt-0.5 max-w-[640px] text-[11.5px] leading-relaxed text-jbj-muted">
              Committee members govern their own composition. Appointing a member to committee needs a simple majority of all active
              committee members. Demoting a committee member needs two-thirds of active committee members excluding the person
              concerned, who does not vote on their own demotion. A motion stays open for 3 days and applies automatically when the
              threshold is reached. Only a super admin can remove a treasurer or a super admin.
            </p>
          </div>
          {isCommittee ? (
            <div className="flex flex-wrap gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => startMotion('APPOINT_COMMITTEE')} disabled={openMotion.isPending}>
                Appoint to committee
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => startMotion('DEMOTE_COMMITTEE')}
                disabled={openMotion.isPending || activeCommittee < 2}
              >
                Demote a committee member
              </Button>
            </div>
          ) : null}
        </div>

        {motionForm ? (
          <div className="mt-3 rounded-2xl border border-jbj-emerald/20 bg-jbj-emerald/4 p-3.5">
            <div className="text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-emerald uppercase">
              {ROLE_MOTION_TYPE_LABELS[motionForm.type]}
            </div>
            <div className="mt-2 grid gap-3 sm:grid-cols-[200px_1fr]">
              <Field label="Motion" htmlFor="motion-type">
                <Select
                  id="motion-type"
                  value={motionForm.type}
                  onChange={(event) => {
                    setMotionForm({ type: event.target.value as MotionForm['type'], userId: '', reason: motionForm.reason });
                    setNotice(null);
                  }}
                >
                  {ROLE_MOTION_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {ROLE_MOTION_TYPE_LABELS[type]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label={motionForm.type === 'APPOINT_COMMITTEE' ? 'Member to appoint' : 'Committee member to demote'}
                htmlFor="motion-target"
                hint={
                  motionForm.type === 'APPOINT_COMMITTEE'
                    ? 'A simple majority of all active committee members is needed.'
                    : 'Two-thirds of the other active committee members is needed; the subject does not vote.'
                }
              >
                <Select
                  id="motion-target"
                  value={motionForm.userId}
                  onChange={(event) => setMotionForm({ ...motionForm, userId: event.target.value })}
                >
                  <option value="">Choose a member…</option>
                  {motionTargets.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.fullName}
                      {member.branch ? ` · ${member.branch.name}` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {motionTargets.length === 0 ? (
              <p className="mt-2 text-[11.5px] text-jbj-muted">
                {motionForm.type === 'APPOINT_COMMITTEE'
                  ? 'There are no active general members to appoint right now.'
                  : 'There is no other active committee member to demote; ask a super admin.'}
              </p>
            ) : null}
            <Field label="Reason" htmlFor="motion-reason" hint="Every committee member voting on the motion sees this reason.">
              <Textarea
                id="motion-reason"
                rows={2}
                value={motionForm.reason}
                onChange={(event) => setMotionForm({ ...motionForm, reason: event.target.value })}
                maxLength={ROLE_MOTION_REASON_MAX}
                placeholder="e.g. Served the community well as a volunteer coordinator; proposed at the committee meeting."
              />
            </Field>
            <div className="mt-2.5 flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setMotionForm(null)} disabled={openMotion.isPending}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={submitMotion}
                disabled={openMotion.isPending || motionTargets.length === 0}
              >
                {openMotion.isPending ? <Spinner /> : null}
                Open motion
              </Button>
            </div>
          </div>
        ) : null}

        <div className="mt-3">
          {motionsQuery.isPending ? (
            <LoadingRow label="Loading role motions…" />
          ) : motionsQuery.isError ? (
            <QueryError error={motionsQuery.error} onRetry={() => void motionsQuery.refetch()} />
          ) : motions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-jbj-charcoal/15 px-4 py-6 text-center text-[12.5px] text-jbj-muted">
              No role motions yet.{isCommittee ? ' Use the buttons above to open one.' : ' Committee members can open a motion.'}
            </div>
          ) : (
            <div className="grid gap-2.5">
              {motions.map((motion) => {
                const pct = Math.min(100, Math.round((motion.approve / Math.max(1, motion.required)) * 100));
                const open = motion.status === 'OPEN';
                return (
                  <div key={motion.id} className="rounded-2xl border border-jbj-charcoal/12 bg-jbj-surface p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-[220px] flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Pill tone={motionTone(motion.status)}>{ROLE_MOTION_STATUS_LABELS[motion.status]}</Pill>
                          <span className="text-[10.5px] font-extrabold tracking-[0.1em] text-jbj-bronze uppercase">
                            {ROLE_MOTION_TYPE_LABELS[motion.type]}
                          </span>
                        </div>
                        <div className="mt-1.5 font-display text-[19px] leading-tight font-semibold">{motion.target.fullName}</div>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-jbj-muted">
                          Opened by {motion.openedBy.fullName} · {formatDateTime(motion.createdAt)} ·{' '}
                          {open ? `closes ${formatDateTime(motion.expiresAt)}` : motion.decidedAt ? `decided ${formatDateTime(motion.decidedAt)}` : 'closed'}
                        </p>
                        <p className="mt-1.5 rounded-xl bg-jbj-soft/80 px-2.5 py-2 text-[11.5px] leading-relaxed text-jbj-charcoal">
                          {motion.reason}
                        </p>
                      </div>
                      <div className="min-w-[190px] text-right">
                        <div className="text-[11.5px] font-bold tabular-nums">
                          {motion.approve} approve · {motion.required} needed
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-jbj-muted">
                          {motion.reject} reject · {motion.eligibleVoters} eligible voter{motion.eligibleVoters === 1 ? '' : 's'}
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-jbj-charcoal/8">
                          <div
                            className={motion.status === 'APPLIED' ? 'h-full rounded-full bg-jbj-emerald' : 'h-full rounded-full bg-jbj-gold'}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-jbj-charcoal/8 pt-2">
                      <div className="flex flex-wrap gap-1.5">
                        {motion.votes.length === 0 ? (
                          <span className="text-[11px] text-jbj-muted">No votes yet.</span>
                        ) : (
                          motion.votes.map((voteRow) => (
                            <span
                              key={voteRow.user.id}
                              className={
                                voteRow.choice === 'APPROVE'
                                  ? 'rounded-full bg-jbj-emerald/10 px-2 py-0.5 text-[10.5px] font-bold text-jbj-emerald'
                                  : 'rounded-full bg-jbj-terracotta/10 px-2 py-0.5 text-[10.5px] font-bold text-[#8f3a26]'
                              }
                            >
                              {voteRow.user.fullName.split(' ')[0]} · {voteRow.choice === 'APPROVE' ? 'Approve' : 'Reject'}
                            </span>
                          ))
                        )}
                      </div>
                      {motion.canVote ? (
                        <div className="flex items-center gap-1.5">
                          {motion.myVote ? (
                            <span className="text-[11px] text-jbj-muted">
                              You voted {motion.myVote === 'APPROVE' ? 'approve' : 'reject'}
                            </span>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={vote.isPending}
                            onClick={() => vote.mutate({ motion, choice: 'REJECT' })}
                          >
                            {vote.isPending && vote.variables?.motion.id === motion.id && vote.variables.choice === 'REJECT' ? <Spinner /> : null}
                            Reject
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={vote.isPending}
                            onClick={() => vote.mutate({ motion, choice: 'APPROVE' })}
                          >
                            {vote.isPending && vote.variables?.motion.id === motion.id && vote.variables.choice === 'APPROVE' ? <Spinner /> : null}
                            Approve
                          </Button>
                        </div>
                      ) : isCommittee && open && motion.type === 'DEMOTE_COMMITTEE' && motion.target.id === actor.id ? (
                        <span className="text-[11px] text-jbj-muted">You do not vote on your own demotion.</span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {editing ? (
        <RoleChangeDialog
          actor={actor}
          member={editing}
          activeSuperAdmins={activeSuperAdmins}
          onClose={() => setEditing(null)}
          onDone={(message) => {
            setEditing(null);
            setNotice({ tone: 'success', text: message });
            void refresh();
          }}
        />
      ) : null}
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
        <p className="mt-1 text-[12.5px] text-jbj-muted">
          Sign-ins, invitations, approvals, role changes and market-price overrides appear here as they happen.
        </p>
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

type DeskTab = 'approvals' | 'invitations' | 'roles' | 'audit';

function CommitteeDesk({ actor }: { actor: Profile }) {
  const isSuper = actor.role === 'SUPER_ADMIN';
  const [params, setParams] = useSearchParams();

  const allowedTabs: DeskTab[] = isSuper ? ['approvals', 'invitations', 'roles', 'audit'] : ['approvals', 'invitations', 'roles'];
  const requestedTab = params.get('tab') as DeskTab | null;
  const tab: DeskTab = requestedTab && allowedTabs.includes(requestedTab) ? requestedTab : 'approvals';

  const setTab = (next: DeskTab) => {
    const nextParams = new URLSearchParams(params);
    if (next === 'approvals') nextParams.delete('tab');
    else nextParams.set('tab', next);
    setParams(nextParams, { replace: true });
  };

  const approvals = useQuery(approvalsQuery);
  const invitations = useQuery(invitationsQuery);
  const motions = useQuery(roleMotionsQuery);

  const waiting = approvals.data?.length;
  const openInvitations = invitations.data?.filter((item) => item.status === 'PENDING' && !item.expired).length;
  const openMotions = motions.data?.motions.filter((motion) => motion.status === 'OPEN').length;

  const sub =
    waiting === undefined || openInvitations === undefined
      ? 'Approvals, invitations, members and roles in one place.'
      : waiting === 0
        ? `Nothing is waiting for approval · ${openInvitations} open ${openInvitations === 1 ? 'invitation' : 'invitations'}${openMotions ? ` · ${openMotions} open ${openMotions === 1 ? 'motion' : 'motions'}` : ''}.`
        : `${waiting} ${waiting === 1 ? 'request' : 'requests'} waiting · ${openInvitations} open ${openInvitations === 1 ? 'invitation' : 'invitations'}${openMotions ? ` · ${openMotions} open ${openMotions === 1 ? 'motion' : 'motions'}` : ''}.`;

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
      k: 'Open motions',
      v: openMotions === undefined ? '—' : String(openMotions),
      s: 'Committee votes still running'
    },
    {
      k: 'Your desk',
      v: ROLE_LABELS[actor.role],
      s: isSuper ? 'Includes roles, motions and the audit trail' : 'Approvals, invitations, members and motions',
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
        <Tabs value={tab} onValueChange={(value) => setTab(value as DeskTab)}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <TabsList>
              <TabsTrigger value="approvals">
                Approvals{waiting ? ` · ${waiting}` : ''}
              </TabsTrigger>
              <TabsTrigger value="invitations">
                Invitations{openInvitations ? ` · ${openInvitations}` : ''}
              </TabsTrigger>
              <TabsTrigger value="roles">
                Members &amp; roles{openMotions ? ` · ${openMotions}` : ''}
              </TabsTrigger>
              {isSuper ? <TabsTrigger value="audit">Audit trail</TabsTrigger> : null}
            </TabsList>
          </div>
          <TabsContent value="approvals">
            <ApprovalsPanel />
          </TabsContent>
          <TabsContent value="invitations">
            <InvitationsPanel actorRole={actor.role} />
          </TabsContent>
          <TabsContent value="roles">
            <MembersRolesPanel actor={actor} />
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
          Your membership is active, but approvals, invitations and roles are handled by committee members and super admins.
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
