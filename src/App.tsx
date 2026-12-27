import { lazy, Suspense, useEffect } from 'react';
import { navigate, routeToHash, useRoute, type Route } from '@/lib/router';
import { STORAGE_KEYS } from '@/lib/storage';
import { useAuth } from '@/stores/auth';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { Toaster } from '@/ui/Toast';
import { LoginPage } from '@/features/auth/LoginPage';
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage';
import { SignupPage } from '@/features/auth/SignupPage';
import { AppShell } from '@/features/shell/AppShell';
import { Splash } from '@/features/shell/Splash';

const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

const PUBLIC_ROUTES: ReadonlySet<Route['name']> = new Set(['login', 'signup', 'reset']);
const RETURN_KEY = STORAGE_KEYS.returnTo;

function rememberReturn(hash: string): void {
  try {
    sessionStorage.setItem(RETURN_KEY, hash);
  } catch {
    /* private mode: after login the user lands on the chat list */
  }
}

function takeReturn(): string | null {
  try {
    const v = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return v;
  } catch {
    return null;
  }
}

function Routes() {
  const status = useAuth((s) => s.status);
  const bootError = useAuth((s) => s.bootError);
  const route = useRoute();
  const isPublic = PUBLIC_ROUTES.has(route.name);

  useEffect(() => {
    void useAuth.getState().boot();
  }, []);

  useEffect(() => {
    if (status === 'anon' && !isPublic) {
      if (route.name !== 'home') rememberReturn(routeToHash(route));
      navigate('#/login', { replace: true });
    } else if (status === 'authed' && isPublic) {
      navigate(takeReturn() ?? '#/', { replace: true });
    }
  }, [status, isPublic, route]);

  if (status === 'booting') {
    return (
      <Splash
        error={bootError}
        onRetry={() => void useAuth.getState().boot()}
        onChangeServer={() => useAuth.setState({ status: 'anon', bootError: null })}
      />
    );
  }
  if (status === 'anon') {
    if (route.name === 'login') return <LoginPage />;
    if (route.name === 'signup') return <SignupPage />;
    if (route.name === 'reset') return <ResetPasswordPage />;
    return null;
  }
  if (isPublic) return null;
  if (route.name === 'settings') {
    return (
      <Suspense fallback={<Splash />}>
        <SettingsPage />
      </Suspense>
    );
  }
  return <AppShell />;
}

export function App() {
  return (
    <ErrorBoundary>
      <Routes />
      <Toaster />
    </ErrorBoundary>
  );
}
