import { WifiOff } from 'lucide-react';
import { selectConnectionProblem, useConnection } from '@/stores/connection';
import { Spinner } from '@/ui/Spinner';

/** Slim bar on top of the app while the server cannot be reached (offline or repeated poll failures). */
export function ConnectionBanner() {
  const problem = useConnection(selectConnectionProblem);
  const online = useConnection((s) => s.online);
  if (!problem) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-warning/15 text-ink pt-safe flex shrink-0 items-center justify-center gap-2 px-3 py-1.5 text-[0.8125rem] font-medium"
    >
      {online ? <Spinner size={13} /> : <WifiOff size={14} />}
      {online
        ? 'Reconnecting…'
        : 'You are offline. New messages will appear when the connection is back.'}
    </div>
  );
}
