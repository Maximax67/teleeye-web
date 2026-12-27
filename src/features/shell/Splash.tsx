import { Eye } from 'lucide-react';
import { Button } from '@/ui/Button';
import { Spinner } from '@/ui/Spinner';

/** Shown while the session is checked; offers a retry when the server cannot be reached. */
export function Splash({
  error,
  onRetry,
  onChangeServer,
}: {
  error?: string | null;
  onRetry?: () => void;
  onChangeServer?: () => void;
}) {
  return (
    <div className="bg-canvas grid h-full place-items-center p-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="bg-accent text-accent-ink shadow-pop grid size-16 place-items-center rounded-2xl">
          <Eye size={34} strokeWidth={2.2} />
        </span>
        {error ? (
          <>
            <p className="text-ink-muted max-w-xs text-sm">{error}</p>
            <div className="flex gap-2">
              {onRetry ? (
                <Button variant="primary" onClick={onRetry}>
                  Try again
                </Button>
              ) : null}
              {onChangeServer ? <Button onClick={onChangeServer}>Server settings</Button> : null}
            </div>
          </>
        ) : (
          <Spinner size={22} className="text-ink-subtle" />
        )}
      </div>
    </div>
  );
}
