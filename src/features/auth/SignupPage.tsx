import { useState } from 'react';
import { ApiError, errorMessage } from '@/api';
import { emailError, passwordError, usernameError } from '@/lib/validation';
import { useAuth } from '@/stores/auth';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Link } from '@/ui/Link';
import { TextField } from '@/ui/TextField';
import { AuthLayout } from './AuthLayout';

export function SignupPage() {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errors = {
    email: email ? emailError(email) : null,
    username: username ? usernameError(username) : null,
    password: password ? passwordError(password) : null,
  };
  const show = (k: keyof typeof errors) => (touched[k] ? errors[k] : null);
  const valid =
    !!email &&
    !!username &&
    !!password &&
    !emailError(email) &&
    !usernameError(username) &&
    !passwordError(password);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !valid) {
      setTouched({ email: true, username: true, password: true });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await useAuth.getState().register(email, username, password);
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.status === 409)
        setError(err.detail || 'This email or username is already taken.');
      else if (err instanceof ApiError && err.status === 429)
        setError('Too many attempts. Try again in a minute.');
      else setError(errorMessage(err, 'Could not create the account.'));
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      footer={
        <>
          Already registered?{' '}
          <Link to="#/login" className="text-accent font-medium">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error ? <Banner kind="error">{error}</Banner> : null}
        <TextField
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, email: true }))}
          error={show('email')}
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus
        />
        <TextField
          label="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, username: true }))}
          error={show('username')}
          hint="4–16 characters: letters, digits, underscores; starts with a letter."
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
        />
        <TextField
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, password: true }))}
          error={show('password')}
          hint="8–32 characters with an uppercase letter, a lowercase letter and a digit."
          autoComplete="new-password"
          required
        />
        <Button type="submit" variant="primary" size="lg" loading={busy}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
