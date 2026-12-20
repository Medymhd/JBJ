import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { ArrowLeft, ArrowRight, Check, RotateCcw } from 'lucide-react';
import {
  ROLE_LABELS,
  apiErrorMessage,
  completeRegistrationSchema,
  registerVerifySchema,
  type CompleteRegistrationValues
} from '@jbj/shared';
import { Button, Card, Field, FormAlert, Input, PasswordInput, Spinner } from '@jbj/ui';
import AuthLayout from '../components/AuthLayout';
import { api, unwrap } from '../lib/api';
import { formatDate, firstName } from '../lib/format';
import type { InviteInfo } from '../lib/types';

type Step = 'invite' | 'code' | 'profile' | 'done';
type Direction = 'forward' | 'back';

const RESEND_COOLDOWN_SECONDS = 30;

const codeFormSchema = registerVerifySchema.pick({ code: true });
type CodeValues = z.infer<typeof codeFormSchema>;
type ProfileFormInput = z.input<typeof completeRegistrationSchema>;
type ProfileFormOutput = z.output<typeof completeRegistrationSchema>;

function errorText(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message;
  return apiErrorMessage(error, fallback);
}

function InviteSummary({ invite }: { invite: InviteInfo }) {
  const rows: [string, string][] = [
    ['Name', invite.fullName],
    ['Phone', invite.phoneMasked],
    ['Role', ROLE_LABELS[invite.role] ?? invite.role],
    ['Branch', invite.branch ?? 'To be assigned'],
    ['Link valid until', formatDate(invite.expiresAt)]
  ];
  return (
    <div className="mt-4 rounded-2xl border border-jbj-emerald/15 bg-jbj-emerald/4 p-3.5">
      {rows.map(([label, value], index) => (
        <div
          key={label}
          className={
            index === rows.length - 1
              ? 'flex items-baseline justify-between gap-3 py-1.5 text-[13px]'
              : 'flex items-baseline justify-between gap-3 border-b border-jbj-emerald/10 py-1.5 text-[13px]'
          }
        >
          <span className="text-jbj-muted">{label}</span>
          <span className="text-right font-bold text-jbj-charcoal">{value}</span>
        </div>
      ))}
    </div>
  );
}

export default function Join() {
  const [params] = useSearchParams();
  const token = params.get('invite')?.trim() ?? '';

  const [step, setStep] = useState<Step>('invite');
  const [direction, setDirection] = useState<Direction>('forward');
  const go = (next: Step, nextDirection: Direction = 'forward') => {
    setDirection(nextDirection);
    setStep(next);
  };

  const [failure, setFailure] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | undefined>(undefined);
  const [otpSeconds, setOtpSeconds] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [ticket, setTicket] = useState<string | null>(null);
  const [registeredName, setRegisteredName] = useState('');

  const cooling = cooldown > 0;
  useEffect(() => {
    if (!cooling) return;
    const timer = window.setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooling]);

  const invite = useQuery({
    queryKey: ['invite', token],
    enabled: Boolean(token),
    retry: false,
    queryFn: async () => {
      const result = await api.GET('/api/auth/invitations/{token}', { params: { path: { token } } });
      if (result.response.status === 404) {
        throw new Error('This invitation link is not valid. Ask the committee for a new one.');
      }
      return unwrap(result);
    }
  });

  const profileForm = useForm<ProfileFormInput, unknown, ProfileFormOutput>({
    resolver: zodResolver(completeRegistrationSchema),
    mode: 'onTouched',
    defaultValues: { fullName: '', household: '', location: '', email: '', password: '', confirmPassword: '' }
  });

  const sendCode = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/auth/register/start', { body: { inviteToken: token } })),
    onSuccess: (data) => {
      setFailure(null);
      setDevCode(data.devCode);
      setOtpSeconds(data.expiresInSeconds);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      codeForm.reset({ code: '' });
      go('code');
    },
    onError: (error) => {
      setFailure(errorText(error, 'We could not send the code. Try again in a moment.'));
      // The invitation may have just expired or been withdrawn; refresh the summary.
      void invite.refetch();
    }
  });

  const codeForm = useForm<CodeValues>({
    resolver: zodResolver(codeFormSchema),
    defaultValues: { code: '' }
  });

  const verifyCode = useMutation({
    mutationFn: async (code: string) =>
      unwrap(await api.POST('/api/auth/register/verify', { body: { inviteToken: token, code } })),
    onSuccess: (data) => {
      setFailure(null);
      setTicket(data.ticket);
      profileForm.reset({
        fullName: invite.data?.fullName ?? '',
        household: '',
        location: invite.data?.branch ?? '',
        email: '',
        password: '',
        confirmPassword: ''
      });
      go('profile');
    },
    onError: (error) => setFailure(errorText(error, 'We could not check that code. Try again.'))
  });

  const complete = useMutation({
    mutationFn: async ({ registrationTicket, values }: { registrationTicket: string; values: CompleteRegistrationValues }) =>
      unwrap(
        await api.POST('/api/auth/register/complete', {
          body: {
            ticket: registrationTicket,
            password: values.password,
            fullName: values.fullName,
            household: values.household,
            location: values.location,
            email: values.email
          }
        })
      ),
    onSuccess: (profile) => {
      // Do not refresh the invitation here: it is now ACCEPTED and the
      // "closed" screen would replace the confirmation. The step decides.
      setFailure(null);
      setRegisteredName(profile.fullName);
      setTicket(null);
      go('done');
    },
    onError: (error) =>
      setFailure(errorText(error, 'We could not submit your profile. Check your connection and try again.'))
  });

  const resend = () => {
    setFailure(null);
    sendCode.mutate();
  };

  const stepAnimation = direction === 'forward' ? 'animate-step-forward' : 'animate-step-back';

  // ---- states that are not the form itself -------------------------------

  if (!token) {
    return (
      <AuthLayout>
        <div className="animate-page-in">
          <div className="mb-1 text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">Invitation</div>
          <h1 className="font-display text-[36px] leading-[0.95] font-semibold tracking-[-0.015em] text-jbj-charcoal">
            This link is <em className="text-jbj-emerald italic">incomplete.</em>
          </h1>
          <div className="mt-4">
            <FormAlert tone="info">
              The invitation code is missing from this link. Ask the committee to send the full link again.
            </FormAlert>
          </div>
          <p className="mt-4 text-[13px] text-jbj-muted">
            Already a member?{' '}
            <Link to="/signin" className="font-bold text-jbj-emerald underline-offset-4 hover:underline">
              Sign in
            </Link>
            .
          </p>
        </div>
      </AuthLayout>
    );
  }

  if (invite.isPending || invite.isError) {
    return (
      <AuthLayout>
        <div className="animate-page-in">
          <div className="mb-1 text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">Invitation</div>
          <h1 className="font-display text-[36px] leading-[0.95] font-semibold tracking-[-0.015em] text-jbj-charcoal">
            {invite.isPending ? (
              <>
                Checking your <em className="text-jbj-emerald italic">invitation…</em>
              </>
            ) : (
              <>
                We could not open <em className="text-jbj-emerald italic">this invitation.</em>
              </>
            )}
          </h1>
          {invite.isPending ? (
            <div className="mt-4 flex items-center gap-2 text-[13px] text-jbj-muted" role="status">
              <Spinner className="text-jbj-emerald" /> One moment.
            </div>
          ) : (
            <>
              <div className="mt-4">
                <FormAlert>{errorText(invite.error, 'We could not check this invitation. Try again in a moment.')}</FormAlert>
              </div>
              <p className="mt-4 text-[13px] text-jbj-muted">
                Already a member?{' '}
                <Link to="/signin" className="font-bold text-jbj-emerald underline-offset-4 hover:underline">
                  Sign in
                </Link>
                .
              </p>
            </>
          )}
        </div>
      </AuthLayout>
    );
  }

  const info = invite.data;
  const unavailable =
    info.status === 'ACCEPTED'
      ? { tone: 'info' as const, text: 'This invitation has already been used. If that was you, sign in with your phone number and password.' }
      : info.status === 'REVOKED'
        ? { tone: 'error' as const, text: 'This invitation was withdrawn. Ask the committee for a new one.' }
        : info.expired
          ? { tone: 'error' as const, text: 'This invitation has expired. Ask the committee for a new one.' }
          : null;

  if (unavailable && step !== 'done') {
    return (
      <AuthLayout>
        <div className="animate-page-in">
          <div className="mb-1 text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">Invitation</div>
          <h1 className="font-display text-[36px] leading-[0.95] font-semibold tracking-[-0.015em] text-jbj-charcoal">
            This invitation is <em className="text-jbj-emerald italic">closed.</em>
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-jbj-muted">Invitations are personal, single-use and time-limited.</p>
          <div className="mt-4">
            <FormAlert tone={unavailable.tone}>{unavailable.text}</FormAlert>
          </div>
          <p className="mt-4 text-[13px] text-jbj-muted">
            <Link to="/signin" className="font-bold text-jbj-emerald underline-offset-4 hover:underline">
              Go to sign in
            </Link>
          </p>
        </div>
      </AuthLayout>
    );
  }

  // ---- the four live steps ------------------------------------------------

  return (
    <AuthLayout>
      {step !== 'invite' && step !== 'done' ? (
        <button
          type="button"
          onClick={() => {
            setFailure(null);
            go('invite', 'back');
          }}
          className="mb-4 inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-full text-[12.5px] font-bold text-jbj-muted transition hover:text-jbj-emerald"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.8} /> Start again
        </button>
      ) : null}

      {step === 'invite' ? (
        <div key="invite" className={`${stepAnimation} animate-page-in`}>
          <div className="mb-1 text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">You are invited</div>
          <h1 className="font-display text-[38px] leading-[0.95] font-semibold tracking-[-0.015em] text-jbj-charcoal">
            Welcome to <em className="text-jbj-emerald italic">the family.</em>
          </h1>
          <p className="mt-2 max-w-[400px] text-[14px] leading-relaxed text-jbj-muted">
            The committee has invited <b className="text-jbj-charcoal">{info.fullName}</b> to join JBJ. First, we confirm the
            phone number on the invitation.
          </p>
          <InviteSummary invite={info} />
          {failure ? (
            <div className="mt-3">
              <FormAlert>{failure}</FormAlert>
            </div>
          ) : null}
          <Button
            variant="primary"
            className="mt-4 w-full py-3"
            disabled={sendCode.isPending}
            onClick={() => {
              setFailure(null);
              sendCode.mutate();
            }}
          >
            {sendCode.isPending ? (
              <>
                <Spinner /> Sending your code…
              </>
            ) : (
              <>
                Send my code to {info.phoneMasked} <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
              </>
            )}
          </Button>
          <p className="mt-3 text-center text-[12px] text-jbj-muted">
            Already registered?{' '}
            <Link to="/signin" className="font-bold text-jbj-emerald underline-offset-4 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      ) : null}

      {step === 'code' ? (
        <div key="code" className={stepAnimation}>
          <div className="mb-1 text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">Step 1 of 2 · Phone</div>
          <h1 className="font-display text-[38px] leading-[0.95] font-semibold tracking-[-0.015em] text-jbj-charcoal">
            Check <em className="text-jbj-emerald italic">your phone.</em>
          </h1>
          <p className="mt-2 max-w-[400px] text-[14px] leading-relaxed text-jbj-muted">
            Enter the 6-digit code we sent to <b className="text-jbj-charcoal">{info.phoneMasked}</b>. It is good for{' '}
            {Math.max(1, Math.round(otpSeconds / 60))} {Math.max(1, Math.round(otpSeconds / 60)) === 1 ? 'minute' : 'minutes'}.
          </p>

          {devCode ? (
            <div className="mt-4">
              <FormAlert tone="info">
                Shown for this demo only — your code is <b className="tracking-[0.2em]">{devCode}</b>
              </FormAlert>
            </div>
          ) : null}

          <form
            noValidate
            className="mt-4 grid gap-3.5"
            onSubmit={codeForm.handleSubmit((values) => {
              setFailure(null);
              verifyCode.mutate(values.code);
            })}
          >
            <Field label="6-digit code" htmlFor="join-code" error={codeForm.formState.errors.code?.message}>
              <Input
                id="join-code"
                className="h-12 text-center text-[22px] font-bold tracking-[0.4em]"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="••••••"
                autoFocus
                invalid={Boolean(codeForm.formState.errors.code)}
                {...codeForm.register('code', {
                  onChange: (event) => {
                    event.target.value = event.target.value.replace(/\D/g, '').slice(0, 6);
                  }
                })}
              />
            </Field>
            {failure ? <FormAlert>{failure}</FormAlert> : null}
            <Button type="submit" variant="primary" className="w-full py-3" disabled={verifyCode.isPending}>
              {verifyCode.isPending ? (
                <>
                  <Spinner /> Checking the code…
                </>
              ) : (
                <>
                  Verify and continue <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                </>
              )}
            </Button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={resend}
              disabled={cooling || sendCode.isPending}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-1 text-[12.5px] font-bold text-jbj-emerald transition hover:text-jbj-deep disabled:cursor-not-allowed disabled:text-jbj-muted"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.8} />
              {sendCode.isPending ? 'Sending…' : cooling ? `Send a new code in ${cooldown}s` : 'Send a new code'}
            </button>
            <span className="text-[12px] text-jbj-muted">Wrong number? Ask the committee to reissue the invitation.</span>
          </div>
        </div>
      ) : null}

      {step === 'profile' ? (
        <div key="profile" className={stepAnimation}>
          <div className="mb-1 text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">Step 2 of 2 · Your details</div>
          <h1 className="font-display text-[38px] leading-[0.95] font-semibold tracking-[-0.015em] text-jbj-charcoal">
            Set up <em className="text-jbj-emerald italic">your profile.</em>
          </h1>
          <p className="mt-2 max-w-[420px] text-[14px] leading-relaxed text-jbj-muted">
            Choose a password and tell the family how to list you. The committee reviews every profile before it goes live.
          </p>

          <form
            noValidate
            className="mt-4 grid gap-3.5"
            onSubmit={profileForm.handleSubmit((values) => {
              setFailure(null);
              if (!ticket) {
                setFailure('Your phone check has expired. Start again from your invitation link.');
                go('invite', 'back');
                return;
              }
              complete.mutate({ registrationTicket: ticket, values });
            })}
          >
            <Field label="Full name" htmlFor="join-name" error={profileForm.formState.errors.fullName?.message}>
              <Input
                id="join-name"
                autoComplete="name"
                invalid={Boolean(profileForm.formState.errors.fullName)}
                {...profileForm.register('fullName')}
              />
            </Field>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field
                label="Household"
                optional
                htmlFor="join-household"
                hint="For example, Jamnagar House."
                error={profileForm.formState.errors.household?.message}
              >
                <Input
                  id="join-household"
                  autoComplete="off"
                  invalid={Boolean(profileForm.formState.errors.household)}
                  {...profileForm.register('household')}
                />
              </Field>
              <Field
                label="Location"
                optional
                htmlFor="join-location"
                hint="Town or city."
                error={profileForm.formState.errors.location?.message}
              >
                <Input
                  id="join-location"
                  autoComplete="address-level2"
                  invalid={Boolean(profileForm.formState.errors.location)}
                  {...profileForm.register('location')}
                />
              </Field>
            </div>
            <Field
              label="Email"
              optional
              htmlFor="join-email"
              hint="Used only for receipts and notices you ask for."
              error={profileForm.formState.errors.email?.message}
            >
              <Input
                id="join-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                invalid={Boolean(profileForm.formState.errors.email)}
                {...profileForm.register('email')}
              />
            </Field>
            <div className="my-0.5 h-px bg-jbj-charcoal/8" />
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field
                label="Password"
                htmlFor="join-password"
                hint="At least 6 characters, with an uppercase letter and a number."
                error={profileForm.formState.errors.password?.message}
              >
                <PasswordInput
                  id="join-password"
                  autoComplete="new-password"
                  invalid={Boolean(profileForm.formState.errors.password)}
                  {...profileForm.register('password')}
                />
              </Field>
              <Field label="Repeat password" htmlFor="join-confirm" error={profileForm.formState.errors.confirmPassword?.message}>
                <PasswordInput
                  id="join-confirm"
                  autoComplete="new-password"
                  invalid={Boolean(profileForm.formState.errors.confirmPassword)}
                  {...profileForm.register('confirmPassword')}
                />
              </Field>
            </div>
            {failure ? <FormAlert>{failure}</FormAlert> : null}
            <Button type="submit" variant="primary" className="mt-1 w-full py-3" disabled={complete.isPending}>
              {complete.isPending ? (
                <>
                  <Spinner /> Sending for approval…
                </>
              ) : (
                <>
                  Submit for approval <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                </>
              )}
            </Button>
          </form>
          <p className="mt-3 text-center text-[12px] leading-relaxed text-jbj-muted">
            Your phone number stays private — only the committee sees it.
          </p>
        </div>
      ) : null}

      {step === 'done' ? (
        <div key="done" className="animate-page-in">
          <span className="relative mb-5 grid h-16 w-16 place-items-center rounded-full bg-jbj-emerald text-jbj-ivory shadow-[0_10px_24px_rgba(23,76,60,0.22)]">
            <span aria-hidden className="animate-seal-ring absolute inset-0 rounded-full border-2 border-jbj-gold" />
            <Check className="h-7 w-7" strokeWidth={2.2} />
          </span>
          <div className="mb-1 text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">Profile received</div>
          <h1 className="font-display text-[38px] leading-[0.95] font-semibold tracking-[-0.015em] text-jbj-charcoal">
            You are on the list, <em className="text-jbj-emerald italic">{firstName(registeredName || info.fullName)}.</em>
          </h1>
          <p className="mt-2 max-w-[400px] text-[14px] leading-relaxed text-jbj-muted">
            Thank you. Your phone is verified and your profile is now with the committee for approval.
          </p>
          <Card className="mt-4 p-4">
            <div className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">What happens next</div>
            <ol className="mt-2.5 grid gap-2.5">
              <li className="flex gap-2.5 text-[13px] leading-relaxed text-[#3d3f37]">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-jbj-emerald/10 font-display text-[14px] font-bold text-jbj-emerald">
                  1
                </span>
                A committee member reviews your profile. You do not need to do anything else.
              </li>
              <li className="flex gap-2.5 text-[13px] leading-relaxed text-[#3d3f37]">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-jbj-emerald/10 font-display text-[14px] font-bold text-jbj-emerald">
                  2
                </span>
                Once approved, sign in with your phone number and the password you just chose.
              </li>
            </ol>
          </Card>
          <Link
            to="/signin"
            state={{ from: '/' }}
            className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-jbj-emerald px-4 py-3 text-[14px] font-bold text-jbj-ivory shadow-[0_6px_16px_rgba(23,76,60,0.16)] transition hover:bg-jbj-deep"
          >
            Go to sign in <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
          </Link>
        </div>
      ) : null}
    </AuthLayout>
  );
}
