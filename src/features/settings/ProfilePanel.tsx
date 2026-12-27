import { useState, type FormEvent } from 'react';
import { LogOut } from 'lucide-react';
import { getApi, http, type User } from '@/api';
import { emailError, otpError, passwordError } from '@/lib/validation';
import { useAuth } from '@/stores/auth';
import { Avatar } from '@/ui/Avatar';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/TextField';
import { toast } from '@/ui/toastStore';
import { Card, ConfirmDialog, Tag } from './parts';
import { settingsError } from './settingsError';

const ROLE_LABEL = { user: 'Member', admin: 'Admin', god: 'Owner' } as const;

function VerifyEmail({ user }: { user: User }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'send' | 'verify' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setBusy('send');
    setError(null);
    try {
      await getApi().auth.sendEmailConfirmation();
      toast.success('Code sent. Check your inbox.');
    } catch (e) {
      if ((e as { status?: number }).status === 409) await useAuth.getState().refreshUser();
      else setError(settingsError(e, 'Could not send the code.'));
    } finally {
      setBusy(null);
    }
  };

  const verify = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = otpError(code);
    if (invalid) return setError(invalid);
    setBusy('verify');
    setError(null);
    try {
      await getApi().auth.verifyEmail(code.trim(), user.id);
      // the access token carries the flag; get a fresh one
      await http.refresh().catch(() => undefined);
      useAuth.getState().setUser({ ...user, email_verified: true });
      toast.success('Email verified');
    } catch (e) {
      setError(
        settingsError(e, 'Could not verify the code.', {
          404: 'That code is wrong or has expired.',
        }),
      );
      setBusy(null);
    }
  };

  return (
    <form onSubmit={verify} className="mt-3 flex flex-col gap-3" noValidate>
      <div className="flex flex-wrap items-end gap-2">
        <TextField
          label="Code from the email"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          maxLength={6}
          className="w-44"
        />
        <Button type="submit" variant="primary" loading={busy === 'verify'} disabled={!code.trim()}>
          Verify
        </Button>
        <Button variant="secondary" loading={busy === 'send'} onClick={() => void send()}>
          Send code
        </Button>
      </div>
      {error ? <Banner kind="error">{error}</Banner> : null}
    </form>
  );
}

function ChangeEmail({ user }: { user: User }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid =
      emailError(email) ??
      (email.trim().toLowerCase() === user.email.toLowerCase()
        ? 'That is already your email.'
        : null);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      await getApi().auth.changeEmail(email.trim());
      // the server ends every session when the email changes
      useAuth.getState().expire();
      toast.success('Email changed. Sign in again, then verify it with the code we sent.');
    } catch (e) {
      setError(
        settingsError(e, 'Could not change the email.', {
          409: 'Another account already uses that email.',
        }),
      );
      setBusy(false);
    }
  };

  return (
    <Card
      title="Change email"
      description="You will be signed out on every device and need to verify the new address."
    >
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <TextField
          label="New email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          autoCapitalize="none"
        />
        {error ? <Banner kind="error">{error}</Banner> : null}
        <Button type="submit" loading={busy} disabled={!email.trim()} className="self-start">
          Change email
        </Button>
      </form>
    </Card>
  );
}

function ChangePassword({ user }: { user: User }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid =
      passwordError(next) ??
      (next !== repeat
        ? 'The new passwords do not match.'
        : next === current
          ? 'Choose a different password.'
          : null);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      await getApi().auth.changePassword(user.email, current, next);
      // the server ends every session when the password changes
      useAuth.getState().expire();
      toast.success('Password changed. Sign in with the new one.');
    } catch (e) {
      // 422: the old password does not even match the format rules, so it cannot be right
      setError(
        settingsError(e, 'Could not change the password.', {
          401: 'The current password is wrong.',
          422: 'The current password is wrong.',
        }),
      );
      setBusy(false);
    }
  };

  return (
    <Card title="Change password" description="You will be signed out on every device.">
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <input type="email" value={user.email} autoComplete="username" readOnly hidden />
        <TextField
          label="Current password"
          type="password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          autoComplete="current-password"
        />
        <TextField
          label="New password"
          type="password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          hint="8–32 characters with upper and lower case letters and a digit."
        />
        <TextField
          label="Repeat new password"
          type="password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          autoComplete="new-password"
        />
        {error ? <Banner kind="error">{error}</Banner> : null}
        <Button
          type="submit"
          loading={busy}
          disabled={!current || !next || !repeat}
          className="self-start"
        >
          Change password
        </Button>
      </form>
    </Card>
  );
}

export function ProfilePanel() {
  const user = useAuth((s) => s.user);
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  const logoutAll = async () => {
    setBusy(true);
    try {
      await useAuth.getState().logoutAll();
    } catch (e) {
      toast.error(settingsError(e, 'Could not sign out everywhere.'));
      setBusy(false);
      setConfirmAll(false);
    }
  };

  return (
    <>
      <Card>
        <div className="flex items-center gap-3">
          <Avatar name={user.username} colorKey={user.id} size={56} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-semibold">{user.username}</div>
            <div className="text-ink-muted truncate text-sm">{user.email}</div>
          </div>
          <Tag tone={user.role === 'user' ? 'neutral' : 'accent'}>{ROLE_LABEL[user.role]}</Tag>
        </div>
      </Card>

      <Card title="Email address">
        <div className="flex items-center gap-2 text-sm">
          <span className="min-w-0 truncate">{user.email}</span>
          <Tag tone={user.email_verified ? 'success' : 'warning'}>
            {user.email_verified ? 'Verified' : 'Not verified'}
          </Tag>
        </div>
        {user.email_verified ? null : <VerifyEmail user={user} />}
      </Card>

      <ChangeEmail user={user} />
      <ChangePassword user={user} />

      <Card title="Sign out">
        <div className="flex flex-wrap gap-2">
          <Button icon={<LogOut size={16} />} onClick={() => void useAuth.getState().logout()}>
            Sign out
          </Button>
          <Button variant="danger-ghost" onClick={() => setConfirmAll(true)}>
            Sign out everywhere
          </Button>
        </div>
      </Card>

      {confirmAll ? (
        <ConfirmDialog
          title="Sign out everywhere?"
          confirmLabel="Sign out everywhere"
          busy={busy}
          onConfirm={() => void logoutAll()}
          onClose={() => setConfirmAll(false)}
        >
          Every device signed in to this account, including this one, will need the password again.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
