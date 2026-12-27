import { useState } from 'react';
import { ApiError, errorMessage } from '@/api';
import { isEmailLike } from '@/lib/validation';
import { useAuth } from '@/stores/auth';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Link } from '@/ui/Link';
import { TextField } from '@/ui/TextField';
import { AuthLayout } from './AuthLayout';

function loginError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401 || e.status === 404) return 'Wrong email, username or password.';
    if (e.status === 422)
      return 'Check the email/username and password. Passwords have 8–32 characters with upper- and lowercase letters and a digit.';
    if (e.status === 403) return e.detail || 'This account cannot sign in.';
    if (e.status === 429)
      return `Too many attempts. Try again in ${e.retryAfter ? `${Math.ceil(e.retryAfter)} seconds` : 'a minute'}.`;
    if (e.kind === 'network' || e.kind === 'timeout')
      return 'Cannot reach the server. Check the address below and your connection.';
  }
  return errorMessage(e, 'Could not sign in.');
}

export function LoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await useAuth.getState().login(identifier, password);
    } catch (err) {
      setError(loginError(err));
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in to TeleEye"
      subtitle="Your team's Telegram bots, in one place"
      footer={
        <>
          No account yet?{' '}
          <Link to="#/signup" className="text-accent font-medium">
            Create one
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error ? <Banner kind="error">{error}</Banner> : null}
        <TextField
          label="Email or username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          autoFocus
        />
        <TextField
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={busy}
          disabled={!identifier.trim() || !password}
        >
          Sign in
        </Button>
        <Link
          to={
            isEmailLike(identifier)
              ? `#/reset-password?email=${encodeURIComponent(identifier.trim())}`
              : '#/reset-password'
          }
          className="text-accent text-center text-sm font-medium"
        >
          Forgot your password?
        </Link>
      </form>
    </AuthLayout>
  );
}
