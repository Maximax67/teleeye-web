import { useState } from 'react';
import { ApiError, errorMessage, getApi } from '@/api';
import { navigate, useRoute } from '@/lib/router';
import { emailError, otpError, passwordError } from '@/lib/validation';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Link } from '@/ui/Link';
import { TextField } from '@/ui/TextField';
import { toast } from '@/ui/toastStore';
import { AuthLayout } from './AuthLayout';

/** Two steps: ask for a code by email, then set a new password with that code. */
export function ResetPasswordPage() {
  const route = useRoute();
  const [email, setEmail] = useState(route.name === 'reset' ? (route.email ?? '') : '');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const fail = (e: unknown) => {
    setBusy(false);
    if (e instanceof ApiError && e.status === 429)
      setError('Too many attempts. Try again in a minute.');
    else setError(errorMessage(e, 'Something went wrong.'));
  };

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = emailError(email);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await getApi().auth.forgotPassword(email.trim());
      setSent(true);
      setStep('code');
      setBusy(false);
    } catch (err) {
      fail(err);
    }
  };

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = emailError(email) ?? otpError(otp) ?? passwordError(password);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await getApi().auth.resetPassword(email.trim(), otp.trim(), password);
      toast.success('Password changed. Sign in with the new one.');
      navigate('#/login', { replace: true });
    } catch (err) {
      fail(err);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle={
        step === 'email' ? "We'll email you a code" : `Enter the code sent to ${email.trim()}`
      }
      footer={
        <Link to="#/login" className="text-accent font-medium">
          Back to sign in
        </Link>
      }
    >
      {step === 'email' ? (
        <form onSubmit={sendCode} className="flex flex-col gap-4" noValidate>
          {error ? <Banner kind="error">{error}</Banner> : null}
          <TextField
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            autoFocus
          />
          <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!email.trim()}>
            Send code
          </Button>
          <button
            type="button"
            className="text-accent text-sm font-medium"
            onClick={() => setStep('code')}
          >
            I already have a code
          </button>
        </form>
      ) : (
        <form onSubmit={reset} className="flex flex-col gap-4" noValidate>
          {sent ? (
            <Banner kind="info">
              If an account exists for this email, a code is on its way. It expires soon.
            </Banner>
          ) : null}
          {error ? <Banner kind="error">{error}</Banner> : null}
          {!sent ? (
            <TextField
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          ) : null}
          <TextField
            label="Code"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            autoFocus
          />
          <TextField
            label="New password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            hint="8–32 characters with an uppercase letter, a lowercase letter and a digit."
            required
          />
          <Button type="submit" variant="primary" size="lg" loading={busy}>
            Change password
          </Button>
          <button
            type="button"
            className="text-accent text-sm font-medium"
            onClick={() => {
              setStep('email');
              setError(null);
            }}
          >
            Send a new code
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
