import { Suspense, lazy, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { ArrowRight, RotateCcw } from 'lucide-react';
import {
  apiErrorCode,
  apiErrorMessage,
  prettyPhone,
  requestLoginOtpSchema,
  signInSchema,
  verifyLoginOtpSchema,
  type RequestLoginOtpValues,
  type SignInValues
} from '@jbj/shared';
import {
  Button,
  Card,
  Field,
  FormAlert,
  Input,
  PasswordInput,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from '@jbj/ui';
import AuthLayout from '../components/AuthLayout';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';

const codeOnlySchema = verifyLoginOtpSchema.pick({ code: true });
type CodeValues = z.infer<typeof codeOnlySchema>;

// Showroom build only: the normal production bundle evaluates this to false,
// so the dynamic import and all preview UI are dropped from the bundle.
const ShowcaseEntry = __SHOWCASE__ ? lazy(() => import('../showcase/ShowcaseEntry')) : null;

interface Failure {
  tone: 'error' | 'info';
  text: string;
}

/**
 * The API explains why a sign-in was refused with a `code`. Pending members
 * are not an error, so they get the quieter info tone.
 */
function failureFrom(error: unknown): Failure {
  const code = apiErrorCode(error);
  if (code === 'PENDING_APPROVAL') return { tone: 'info', text: apiErrorMessage(error) };
  return {
    tone: 'error',
    text: apiErrorMessage(error, 'We could not sign you in. Check your connection and try again.')
  };
}

export default function SignIn() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { from?: string } | null;
  const from = state?.from;
  // Only same-app paths; an invite link or an external URL is never a landing page.
  const destination = from && from.startsWith('/') && !from.startsWith('//') ? from : '/';

  const [failure, setFailure] = useState<Failure | null>(null);
  const [otpPhone, setOtpPhone] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | undefined>(undefined);
  const [otpSeconds, setOtpSeconds] = useState(0);

  const passwordForm = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { phone: '', password: '' }
  });

  const phoneForm = useForm<RequestLoginOtpValues>({
    resolver: zodResolver(requestLoginOtpSchema),
    defaultValues: { phone: '' }
  });

  const codeForm = useForm<CodeValues>({
    resolver: zodResolver(codeOnlySchema),
    defaultValues: { code: '' }
  });

  const finish = (profile: Parameters<typeof setUser>[0]) => {
    setUser(profile);
    navigate(destination, { replace: true });
  };

  const passwordLogin = useMutation({
    mutationFn: async (values: SignInValues) => unwrap(await api.POST('/api/auth/login', { body: values })),
    onSuccess: (data) => finish(data.user),
    onError: (error) => setFailure(failureFrom(error))
  });

  const requestOtp = useMutation({
    mutationFn: async (values: RequestLoginOtpValues) =>
      unwrap(await api.POST('/api/auth/login/otp', { body: values })),
    onSuccess: (data, values) => {
      setFailure(null);
      setOtpPhone(values.phone);
      setDevCode(data.devCode);
      setOtpSeconds(data.expiresInSeconds);
      codeForm.reset({ code: '' });
    },
    onError: (error) => setFailure(failureFrom(error))
  });

  const verifyOtp = useMutation({
    mutationFn: async (values: { phone: string; code: string }) =>
      unwrap(await api.POST('/api/auth/login/otp/verify', { body: values })),
    onSuccess: (data) => finish(data.user),
    onError: (error) => setFailure(failureFrom(error))
  });

  if (user) return <Navigate to="/" replace />;

  const startOver = () => {
    setOtpPhone(null);
    setDevCode(undefined);
    setFailure(null);
    codeForm.reset({ code: '' });
  };

  const minutes = Math.max(1, Math.round(otpSeconds / 60));

  return (
    <AuthLayout>
      <div className="animate-page-in">
        <div className="mb-1 text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">Welcome back</div>
        <h1 className="font-display text-[38px] leading-[0.95] font-semibold tracking-[-0.015em] text-jbj-charcoal">
          Sign in to <em className="text-jbj-emerald italic">your desk.</em>
        </h1>
        <p className="mt-2 max-w-[400px] text-[14px] leading-relaxed text-jbj-muted">
          Use your phone number and the password you chose, or ask for a one-time code.
        </p>

        <Card className="mt-5 p-5">
          <Tabs
            defaultValue="password"
            onValueChange={() => {
              setFailure(null);
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="password">Password</TabsTrigger>
              <TabsTrigger value="code">One-time code</TabsTrigger>
            </TabsList>

            <TabsContent value="password" className="mt-4">
              <form
                noValidate
                className="grid gap-3.5"
                onSubmit={passwordForm.handleSubmit((values) => {
                  setFailure(null);
                  passwordLogin.mutate(values);
                })}
              >
                <Field label="Phone number" htmlFor="signin-phone" error={passwordForm.formState.errors.phone?.message}>
                  <Input
                    id="signin-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="0712 345 678"
                    invalid={Boolean(passwordForm.formState.errors.phone)}
                    {...passwordForm.register('phone')}
                  />
                </Field>
                <Field label="Password" htmlFor="signin-password" error={passwordForm.formState.errors.password?.message}>
                  <PasswordInput
                    id="signin-password"
                    autoComplete="current-password"
                    invalid={Boolean(passwordForm.formState.errors.password)}
                    {...passwordForm.register('password')}
                  />
                </Field>
                {failure ? <FormAlert tone={failure.tone}>{failure.text}</FormAlert> : null}
                <Button type="submit" variant="primary" className="mt-1 w-full py-3" disabled={passwordLogin.isPending}>
                  {passwordLogin.isPending ? (
                    <>
                      <Spinner /> Signing in…
                    </>
                  ) : (
                    <>
                      Sign in <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                    </>
                  )}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="code" className="mt-4">
              {otpPhone === null ? (
                <form
                  noValidate
                  className="grid gap-3.5"
                  onSubmit={phoneForm.handleSubmit((values) => {
                    setFailure(null);
                    requestOtp.mutate(values);
                  })}
                >
                  <Field
                    label="Phone number"
                    htmlFor="signin-otp-phone"
                    hint="We will text a 6-digit code to the number on your membership."
                    error={phoneForm.formState.errors.phone?.message}
                  >
                    <Input
                      id="signin-otp-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="0712 345 678"
                      invalid={Boolean(phoneForm.formState.errors.phone)}
                      {...phoneForm.register('phone')}
                    />
                  </Field>
                  {failure ? <FormAlert tone={failure.tone}>{failure.text}</FormAlert> : null}
                  <Button type="submit" variant="primary" className="mt-1 w-full py-3" disabled={requestOtp.isPending}>
                    {requestOtp.isPending ? (
                      <>
                        <Spinner /> Sending the code…
                      </>
                    ) : (
                      <>
                        Send my code <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                      </>
                    )}
                  </Button>
                </form>
              ) : (
                <form
                  noValidate
                  className="grid gap-3.5"
                  onSubmit={codeForm.handleSubmit((values) => {
                    setFailure(null);
                    verifyOtp.mutate({ phone: otpPhone, code: values.code });
                  })}
                >
                  <div className="text-[13px] leading-relaxed text-jbj-muted">
                    We sent a 6-digit code to <b className="text-jbj-charcoal">{prettyPhone(otpPhone)}</b>. It is good for{' '}
                    {minutes} {minutes === 1 ? 'minute' : 'minutes'}.
                  </div>
                  {devCode ? (
                    <FormAlert tone="info">
                      Shown for this demo only — your code is <b className="tracking-[0.2em]">{devCode}</b>
                    </FormAlert>
                  ) : null}
                  <Field label="6-digit code" htmlFor="signin-otp-code" error={codeForm.formState.errors.code?.message}>
                    <Input
                      id="signin-otp-code"
                      className="text-center text-[20px] font-bold tracking-[0.4em]"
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
                  {failure ? <FormAlert tone={failure.tone}>{failure.text}</FormAlert> : null}
                  <Button type="submit" variant="primary" className="mt-1 w-full py-3" disabled={verifyOtp.isPending}>
                    {verifyOtp.isPending ? (
                      <>
                        <Spinner /> Checking the code…
                      </>
                    ) : (
                      <>
                        Sign in <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                      </>
                    )}
                  </Button>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFailure(null);
                        requestOtp.mutate({ phone: otpPhone });
                      }}
                      disabled={requestOtp.isPending}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-1 text-[12.5px] font-bold text-jbj-emerald transition hover:text-jbj-deep disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" strokeWidth={1.8} />
                      {requestOtp.isPending ? 'Sending…' : 'Send a new code'}
                    </button>
                    <button
                      type="button"
                      onClick={startOver}
                      className="cursor-pointer rounded-full px-1 text-[12.5px] font-bold text-jbj-muted transition hover:text-jbj-charcoal"
                    >
                      Use a different number
                    </button>
                  </div>
                </form>
              )}
            </TabsContent>
          </Tabs>
        </Card>

        <p className="mt-4 text-center text-[12.5px] text-jbj-muted">
          Were you invited?{' '}
          <Link to="/join" className="font-bold text-jbj-emerald underline-offset-4 hover:underline">
            Open your invitation link
          </Link>
          .
        </p>

        {ShowcaseEntry ? (
          <Suspense fallback={null}>
            <ShowcaseEntry />
          </Suspense>
        ) : null}
      </div>
    </AuthLayout>
  );
}
