import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  BadgeCheck,
  CalendarDays,
  Camera,
  Coins,
  Gift,
  Home,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Shield,
  Trash2,
  Users
} from 'lucide-react';
import {
  CURRENCY_LABELS,
  ROLE_LABELS,
  apiErrorMessage,
  canManageMembers,
  passwordProblem,
  prettyPhone,
  profileUpdateSchema
} from '@jbj/shared';
import {
  Dialog,
  DialogClose,
  DialogContent,
  Field,
  FormAlert,
  Input,
  PasswordInput,
  Select,
  Spinner,
  Textarea
} from '@jbj/ui';
import { Avatar, Button, Card, Eyebrow } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate } from '../lib/format';
import { AVATAR_ACCEPT, isAcceptedImage, squareAvatarDataUrl } from '../lib/image';
import type { Profile as ProfileData } from '../lib/types';

type ProfileFormInput = z.input<typeof profileUpdateSchema>;
type ProfileFormOutput = z.output<typeof profileUpdateSchema>;

const passwordFormSchema = z
  .object({
    newPassword: z.string().superRefine((value, ctx) => {
      const problem = passwordProblem(value);
      if (problem) ctx.addIssue({ code: 'custom', message: problem });
    }),
    confirmPassword: z.string().min(1, 'Type your new password again.')
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The two passwords do not match.'
  });

type PasswordFormValues = z.infer<typeof passwordFormSchema>;

function defaultsFromUser(user: ProfileData): ProfileFormInput {
  return {
    fullName: user.fullName,
    email: user.email ?? '',
    household: user.household ?? '',
    location: user.location ?? '',
    bio: user.bio ?? '',
    branchId: user.branch?.id ?? ''
  };
}

/** Image handling throws plain Errors (friendly text); API failures arrive as Nest error bodies. */
function describePhotoError(error: unknown, fallback: string) {
  if (error instanceof TypeError) return 'Check your connection and try again.';
  if (error instanceof Error) return error.message;
  return apiErrorMessage(error, fallback);
}

function EditProfileDialog({
  open,
  onOpenChange,
  user,
  onChanged
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: ProfileData;
  onChanged: (updated: ProfileData, message: string) => void;
}) {
  const [failure, setFailure] = useState<string | null>(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const form = useForm<ProfileFormInput, unknown, ProfileFormOutput>({
    resolver: zodResolver(profileUpdateSchema),
    mode: 'onTouched',
    defaultValues: defaultsFromUser(user)
  });

  // Fill the form from the saved profile each time the dialog opens. A photo
  // upload while it is open must not reset whatever the member has typed.
  useEffect(() => {
    if (!open) return;
    form.reset(defaultsFromUser(user));
    setFailure(null);
    setPhotoNote(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const branches = useQuery({
    queryKey: ['members', 'branches'],
    queryFn: async () => unwrap(await api.GET('/api/members/branches')),
    staleTime: 5 * 60_000,
    enabled: open
  });
  // Controlled so the saved branch shows correctly even when the options load
  // after the dialog opens (registering an uncontrolled select would leave it
  // on "No branch yet" — and a save would then clear the member's branch).
  const branchValue = form.watch('branchId');

  function handleOpenChange(next: boolean) {
    if (!next) {
      setFailure(null);
      setPhotoNote(null);
      save.reset();
    }
    onOpenChange(next);
  }

  const save = useMutation({
    mutationFn: async (values: ProfileFormOutput) =>
      unwrap(
        await api.PATCH('/api/me', {
          body: {
            fullName: values.fullName,
            email: values.email === '' ? null : values.email,
            household: values.household === '' ? null : values.household,
            location: values.location === '' ? null : values.location,
            bio: values.bio === '' ? null : values.bio,
            branchId: values.branchId === '' ? null : values.branchId
          }
        })
      ),
    onSuccess: (updated) => {
      handleOpenChange(false);
      onChanged(updated, 'Profile updated.');
    },
    onError: (error) => setFailure(apiErrorMessage(error, 'Could not save your profile. Try again in a moment.'))
  });

  const removePhoto = useMutation({
    mutationFn: async () => unwrap(await api.DELETE('/api/me/avatar')),
    onMutate: () => {
      setFailure(null);
      setPhotoNote(null);
    },
    onSuccess: (updated) => {
      setPhotoNote('Photo removed.');
      onChanged(updated, 'Profile photo removed.');
    },
    onError: (error) => setFailure(describePhotoError(error, 'Could not remove your photo. Try again in a moment.'))
  });

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Clear the input so choosing the same file again still fires a change.
    event.target.value = '';
    if (!file) return;
    setFailure(null);
    setPhotoNote(null);
    if (!isAcceptedImage(file)) {
      setFailure('Choose a JPEG, PNG or WebP picture.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setFailure('That picture is very large. Choose one under 20 MB.');
      return;
    }
    setPhotoBusy(true);
    try {
      const image = await squareAvatarDataUrl(file);
      const updated = await unwrap(await api.PUT('/api/me/avatar', { body: { image } }));
      setPhotoNote('Photo saved.');
      onChanged(updated, 'Profile photo updated.');
    } catch (error) {
      setFailure(describePhotoError(error, 'Could not update your photo. Try again in a moment.'));
    } finally {
      setPhotoBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        title="Edit profile"
        description="Your phone number and role stay with the committee. Everything else here is yours."
        className="max-w-[480px]"
      >
        <form
          noValidate
          className="grid gap-3.5"
          onSubmit={form.handleSubmit((values) => {
            setFailure(null);
            save.mutate(values);
          })}
        >
          <div className="flex items-center gap-3 rounded-2xl border border-jbj-charcoal/10 bg-jbj-soft/70 p-3">
            <div className="relative shrink-0">
              <Avatar
                initials={user.initials}
                src={user.avatarUrl}
                size="lg"
                tone="bg-jbj-gold text-[#3a2613]"
                className="h-[64px] w-[64px] border-2 border-jbj-ivory text-[18px] shadow-[0_6px_16px_rgba(0,0,0,0.1)]"
              />
              {photoBusy ? (
                <span className="absolute inset-0 grid place-items-center rounded-full bg-jbj-deep/45 text-jbj-ivory">
                  <Spinner />
                </span>
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-bold">Profile photo</div>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-jbj-muted">
                JPEG, PNG or WebP. We crop it square so it looks right everywhere.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  ref={fileRef}
                  id="profile-photo-input"
                  type="file"
                  accept={AVATAR_ACCEPT}
                  className="sr-only"
                  onChange={(event) => void choosePhoto(event)}
                  aria-label="Upload profile photo"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={photoBusy}
                  onClick={() => fileRef.current?.click()}
                >
                  {photoBusy ? (
                    <>
                      <Spinner /> Uploading…
                    </>
                  ) : (
                    <>
                      <Camera className="h-3 w-3" strokeWidth={1.8} /> {user.avatarUrl ? 'Change photo' : 'Upload photo'}
                    </>
                  )}
                </Button>
                {user.avatarUrl ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={photoBusy || removePhoto.isPending}
                    onClick={() => removePhoto.mutate()}
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.8} /> Remove
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
          {photoNote ? <FormAlert tone="success">{photoNote}</FormAlert> : null}

          <Field label="Full name" htmlFor="profile-name" error={form.formState.errors.fullName?.message}>
            <Input
              id="profile-name"
              autoComplete="name"
              invalid={Boolean(form.formState.errors.fullName)}
              {...form.register('fullName')}
            />
          </Field>
          <Field
            label="Email"
            optional
            htmlFor="profile-email"
            hint="Used only for occasional Jammat notices."
            error={form.formState.errors.email?.message}
          >
            <Input
              id="profile-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              invalid={Boolean(form.formState.errors.email)}
              {...form.register('email')}
            />
          </Field>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Household" optional htmlFor="profile-household" error={form.formState.errors.household?.message}>
              <Input
                id="profile-household"
                placeholder="e.g. Baloch household"
                invalid={Boolean(form.formState.errors.household)}
                {...form.register('household')}
              />
            </Field>
            <Field label="Town or city" optional htmlFor="profile-location" error={form.formState.errors.location?.message}>
              <Input
                id="profile-location"
                placeholder="Mombasa"
                invalid={Boolean(form.formState.errors.location)}
                {...form.register('location')}
              />
            </Field>
          </div>
          <Field label="Branch" optional htmlFor="profile-branch" error={form.formState.errors.branchId?.message}>
            <Select
              id="profile-branch"
              value={branchValue}
              disabled={branches.isLoading}
              onChange={(event) => form.setValue('branchId', event.target.value, { shouldDirty: true })}
            >
              <option value="">{branches.isLoading ? 'Loading branches…' : 'No branch yet'}</option>
              {(branches.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                  {branch.location ? ` · ${branch.location}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="About you"
            optional
            htmlFor="profile-bio"
            hint="A line or two — your work, your family, what you help with."
            error={form.formState.errors.bio?.message}
          >
            <Textarea
              id="profile-bio"
              rows={3}
              maxLength={500}
              placeholder="Tell the family a little about yourself."
              invalid={Boolean(form.formState.errors.bio)}
              {...form.register('bio')}
            />
          </Field>

          {failure ? <FormAlert>{failure}</FormAlert> : null}
          <div className="mt-1 flex items-center justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost" size="sm">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" disabled={save.isPending}>
              {save.isPending ? (
                <>
                  <Spinner /> Saving…
                </>
              ) : (
                'Save changes'
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ChangePasswordDialog({
  open,
  onOpenChange,
  onDone
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { newPassword: '', confirmPassword: '' }
  });

  const save = useMutation({
    mutationFn: async (values: PasswordFormValues) =>
      unwrap(await api.PUT('/api/me/password', { body: { newPassword: values.newPassword } })),
    onSuccess: (result) => {
      form.reset();
      setFailure(null);
      onOpenChange(false);
      onDone(
        result.otherSessionsSignedOut > 0
          ? `Password updated. ${result.otherSessionsSignedOut} other ${result.otherSessionsSignedOut === 1 ? 'session was' : 'sessions were'} signed out.`
          : 'Password updated.'
      );
    },
    onError: (error) => setFailure(apiErrorMessage(error, 'Could not update your password. Try again in a moment.'))
  });

  function handleOpenChange(next: boolean) {
    if (!next) {
      setFailure(null);
      form.reset();
      save.reset();
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        title="Set a new password"
        description="Use at least 6 characters with a capital letter and a number. Your current session stays signed in."
        className="max-w-[440px]"
      >
        <form
          noValidate
          className="grid gap-3.5"
          onSubmit={form.handleSubmit((values) => {
            setFailure(null);
            save.mutate(values);
          })}
        >
          <Field
            label="New password"
            htmlFor="password-new"
            hint="At least 6 characters, with a capital letter and a number."
            error={form.formState.errors.newPassword?.message}
          >
            <PasswordInput
              id="password-new"
              autoComplete="new-password"
              invalid={Boolean(form.formState.errors.newPassword)}
              {...form.register('newPassword')}
            />
          </Field>
          <Field label="Confirm new password" htmlFor="password-confirm" error={form.formState.errors.confirmPassword?.message}>
            <PasswordInput
              id="password-confirm"
              autoComplete="new-password"
              invalid={Boolean(form.formState.errors.confirmPassword)}
              {...form.register('confirmPassword')}
            />
          </Field>
          {failure ? <FormAlert>{failure}</FormAlert> : null}
          <div className="mt-1 flex items-center justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost" size="sm">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" disabled={save.isPending}>
              {save.isPending ? (
                <>
                  <Spinner /> Saving…
                </>
              ) : (
                'Set password'
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Profile() {
  const { user, setUser, signOut } = useAuth();
  const navigate = useNavigate();
  const [editOpen, setEditOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  if (!user) return null;

  const handleSignOut = async () => {
    await signOut();
    navigate('/signin', { replace: true });
  };

  const handleChanged = (updated: ProfileData, message: string) => {
    setUser(updated);
    setNotice({ tone: 'success', text: message });
  };

  const rows = [
    { icon: Home, label: 'Household', value: user.household ?? 'Not added yet' },
    { icon: Users, label: 'Branch', value: user.branch?.name ?? 'Not assigned yet' },
    { icon: Shield, label: 'Role', value: ROLE_LABELS[user.role] },
    { icon: Phone, label: 'Phone', value: prettyPhone(user.phone) },
    { icon: Mail, label: 'Email', value: user.email ?? 'Not added' },
    {
      icon: Coins,
      label: 'Currency',
      value: `${user.preferredCurrency} — ${CURRENCY_LABELS[user.preferredCurrency] ?? 'giving currency'} · change it on Give`
    },
    { icon: CalendarDays, label: 'Member since', value: formatDate(user.joinedAt) },
    { icon: BadgeCheck, label: 'Membership', value: user.phoneVerified ? 'Phone verified · Active' : 'Active' }
  ];

  const joinedShort = new Date(user.joinedAt).toLocaleDateString('en-KE', { month: 'short', year: 'numeric' });
  const placeParts = [user.location, user.branch?.name].filter((part): part is string => Boolean(part));
  const place =
    placeParts.length === 2 && placeParts[0]?.toLowerCase() === placeParts[1]?.toLowerCase()
      ? placeParts[0]
      : placeParts.join(', ');

  return (
    <div className="mx-auto max-w-[720px]">
      <div
        className="relative h-[150px] overflow-hidden rounded-[20px] bg-cover bg-center"
        style={{ backgroundImage: "url('/images/heritage.jpg')" }}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-jbj-deep/45" />
      </div>

      <div className="relative z-10 px-4">
        <div className="relative -mt-9 w-fit">
          <Avatar
            initials={user.initials}
            src={user.avatarUrl}
            tone="bg-jbj-gold text-[#3a2613]"
            size="lg"
            className="border-[3px] border-jbj-ivory shadow-[0_6px_18px_rgba(0,0,0,0.12)]"
          />
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            aria-label="Edit profile and photo"
            className="absolute -right-1 -bottom-1 grid h-8 w-8 cursor-pointer place-items-center rounded-full border-2 border-jbj-ivory bg-jbj-emerald text-jbj-ivory shadow-md transition hover:bg-jbj-deep focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
          >
            <Camera className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
        </div>
        <div className="mt-2.5 flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-display text-[30px] leading-none font-semibold">{user.fullName}</h1>
            <p className="mt-1 text-[12.5px] text-jbj-muted">
              {[user.branch?.name, user.household].filter(Boolean).join(' · ') || 'Jamnagar Baloch Jammat'}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5 pb-0.5">
            <span className="inline-flex items-center gap-1 text-[11.5px] font-extrabold tracking-wide text-jbj-emerald uppercase">
              <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.8} /> Verified member
            </span>
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil className="h-3 w-3" strokeWidth={1.8} /> Edit profile
            </Button>
          </div>
        </div>
        {notice ? (
          <FormAlert tone={notice.tone} className="mt-3">
            {notice.text}
          </FormAlert>
        ) : null}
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
          {user.bio?.trim() || 'No introduction yet. Add a line or two about yourself, your household and the work you help with.'}
        </p>
        <div className="my-3 h-px bg-jbj-charcoal/10" />
        <div className="flex items-center gap-2 text-[12px] text-jbj-muted">
          <MapPin className="h-3.5 w-3.5 text-jbj-bronze" strokeWidth={1.7} /> {place || 'Kenya'}
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-[12px] text-jbj-muted">
          <Mail className="h-3.5 w-3.5 shrink-0 text-jbj-bronze" strokeWidth={1.7} />{' '}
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
          <div className="min-w-0 flex-1">
            <div className="font-display text-[19px] leading-none font-semibold">Your giving record is on Give</div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-jbj-muted">
              Every contribution, Zakat gift and receipt is listed there — visible only to you and the treasurer.
            </p>
          </div>
          <Link
            to="/give"
            className="shrink-0 self-center rounded-full border border-jbj-charcoal/12 bg-jbj-soft px-3 py-1.5 text-[11.5px] font-bold text-jbj-emerald transition hover:border-jbj-bronze/40"
          >
            Open Give
          </Link>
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

      <div className="mt-4 mb-2 flex items-center justify-between px-1">
        <Eyebrow className="mb-0">Sign-in &amp; security</Eyebrow>
      </div>
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
            <KeyRound className="h-4 w-4" strokeWidth={1.7} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-display text-[18px] leading-none font-semibold">Password</div>
            <p className="mt-1 text-[12px] leading-relaxed text-jbj-muted">
              Forgot it? Sign in with a one-time code, then set a new one here. Other devices are signed out when you do.
            </p>
            {passwordSaved ? (
              <p className="mt-1.5 text-[12px] font-bold text-jbj-emerald" role="status">
                {passwordSaved}
              </p>
            ) : null}
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="shrink-0"
            onClick={() => {
              setPasswordSaved(null);
              setPasswordOpen(true);
            }}
          >
            Change
          </Button>
        </div>
      </Card>

      <EditProfileDialog open={editOpen} onOpenChange={setEditOpen} user={user} onChanged={handleChanged} />
      <ChangePasswordDialog
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        onDone={(message) => {
          setPasswordSaved(message);
          setNotice({ tone: 'success', text: 'Password updated.' });
        }}
      />
    </div>
  );
}
