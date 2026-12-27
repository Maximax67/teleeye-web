import type { ReactNode } from 'react';
import { Eye } from 'lucide-react';
import { ServerSettings } from './ServerSettings';

/** Centered card used by the login, sign-up and password reset pages. */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="bg-subtle h-full overflow-y-auto">
      <div className="pt-safe pb-safe mx-auto flex min-h-full w-full max-w-[26rem] flex-col justify-center gap-5 px-4 py-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="bg-accent text-accent-ink shadow-pop grid size-14 place-items-center rounded-2xl">
            <Eye size={30} strokeWidth={2.2} />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            {subtitle ? <p className="text-ink-muted mt-1 text-sm">{subtitle}</p> : null}
          </div>
        </div>
        <div className="bg-canvas border-line rounded-card shadow-soft border p-5 sm:p-6">
          {children}
        </div>
        {footer ? <div className="text-ink-muted text-center text-sm">{footer}</div> : null}
        <ServerSettings />
      </div>
    </div>
  );
}
