import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Check, Copy, MailPlus, UserPlus, X } from 'lucide-react';
import {
  ROLE_LABELS,
  ROLES,
  apiErrorMessage,
  canInviteRole,
  createInvitationSchema,
  invitationNeedsDifferentApprover
} from '@jbj/shared';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Field,
  FormAlert,
  Input,
  Select,
  Spinner
} from '@jbj/ui';
import { api, unwrap } from '../lib/api';
import { formatDate } from '../lib/format';
import type { Branch, CreatedInvitation, Role } from '../lib/types';

type InviteFormInput = z.input<typeof createInvitationSchema>;
type InviteFormOutput = z.output<typeof createInvitationSchema>;

/**
 * The real invitation dialog, shared by the committee desk and the directory.
 * Only the committee and super admins are shown the trigger; the API enforces
 * the same rules and returns the one-time link once the invitation exists.
 * Committee members can invite for any role except SUPER_ADMIN; invitations
 * for committee, treasurer or super admin need a second approver.
 */
export function InviteMemberDialog({
  branches,
  actorRole,
  onCreated,
  triggerLabel = 'Invite someone',
  variant = 'primary'
}: {
  branches: Branch[];
  actorRole: Role;
  onCreated: (invitation: CreatedInvitation) => void;
  triggerLabel?: string;
  variant?: 'primary' | 'secondary';
}) {
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const allowedRoles = ROLES.filter((role) => canInviteRole(actorRole, role));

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

  const selectedRole = form.watch('role');
  const role = (selectedRole ?? 'MEMBER') as Role;
  const needsSecondApprover = invitationNeedsDifferentApprover(role);

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} size="sm">
          <UserPlus className="h-3.5 w-3.5" strokeWidth={1.8} /> {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Invite someone"
        description="They receive a private link. Nobody can join JBJ without one, and the role you choose is offered to them on arrival."
      >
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
              hint={
                actorRole === 'COMMITTEE'
                  ? 'You can invite for member, committee or treasurer. Only a super admin can invite a super admin.'
                  : 'Choose the role this invitation offers.'
              }
              error={form.formState.errors.role?.message}
            >
              <Select id="invite-role" {...form.register('role')}>
                {allowedRoles.map((item) => (
                  <option key={item} value={item}>
                    {ROLE_LABELS[item]}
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
          {needsSecondApprover ? (
            <p className="rounded-xl border border-jbj-gold/30 bg-jbj-gold/10 px-3 py-2 text-[11.5px] leading-relaxed text-[#6b5a3f]">
              You cannot approve this invitation yourself once they register. A different committee member or super admin must
              approve it
              {role === 'SUPER_ADMIN'
                ? '; for a super admin, another active super admin confirms it if one exists, otherwise you do.'
                : '.'}
            </p>
          ) : null}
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

/**
 * The one-time invitation link after it has been created. Shown once, with
 * copy and dismiss, because the API stores only its hash.
 */
export function InvitationLinkCard({
  invitation,
  onDismiss
}: {
  invitation: CreatedInvitation;
  onDismiss?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(invitation.inviteUrl);
      setCopied(true);
      setCopyError(false);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <div className="mb-3 rounded-2xl border border-jbj-emerald/25 bg-jbj-emerald/5 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-emerald uppercase">
            Invitation ready for {invitation.fullName}
          </div>
          <p className="mt-0.5 max-w-[520px] text-[12px] leading-relaxed text-jbj-muted">
            Share this link privately — WhatsApp or SMS is fine. It is shown once and expires on{' '}
            {formatDate(invitation.expiresAt)}. If it gets lost, withdraw the invitation and create another.
          </p>
        </div>
        {onDismiss ? (
          <Button variant="ghost" size="sm" onClick={onDismiss}>
            <X className="h-3 w-3" strokeWidth={1.8} /> Dismiss
          </Button>
        ) : null}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Input
          readOnly
          aria-label="Invitation link"
          value={invitation.inviteUrl}
          onFocus={(event) => event.currentTarget.select()}
          className="min-w-[220px] flex-1 font-mono text-[12px]"
        />
        <Button variant="primary" size="sm" onClick={() => void copyLink()}>
          {copied ? <Check className="h-3 w-3" strokeWidth={2} /> : <Copy className="h-3 w-3" strokeWidth={1.8} />}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
      </div>
      {copyError ? (
        <div className="mt-2">
          <FormAlert>Copying is blocked here. Select the link and copy it yourself.</FormAlert>
        </div>
      ) : null}
    </div>
  );
}
