import { create } from 'zustand';

interface ConnectionState {
  online: boolean;
  /** Consecutive failed polls across all loops. */
  failures: number;
  report: (ok: boolean) => void;
}

export const useConnection = create<ConnectionState>()((set) => ({
  online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  failures: 0,
  report: (ok) =>
    set((s) => {
      if (ok) return s.failures === 0 ? s : { failures: 0 };
      return { failures: s.failures + 1 };
    }),
}));

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => useConnection.setState({ online: true }));
  window.addEventListener('offline', () => useConnection.setState({ online: false }));
}

/** True when the UI should show the "Reconnecting…" banner. */
export function selectConnectionProblem(s: ConnectionState): boolean {
  return !s.online || s.failures >= 2;
}
