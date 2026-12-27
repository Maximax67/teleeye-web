import { create } from 'zustand';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
  action?: { label: string; run: () => void };
}

interface ToastState {
  items: ToastItem[];
  push: (
    text: string,
    opts?: { kind?: ToastKind; action?: ToastItem['action']; ms?: number },
  ) => void;
  dismiss: (id: number) => void;
}

let seq = 0;

export const useToasts = create<ToastState>()((set, get) => ({
  items: [],
  push(text, opts = {}) {
    const id = ++seq;
    set({
      items: [
        ...get().items.slice(-3),
        { id, text, kind: opts.kind ?? 'info', action: opts.action },
      ],
    });
    setTimeout(() => get().dismiss(id), opts.ms ?? 4500);
  },
  dismiss: (id) => set({ items: get().items.filter((t) => t.id !== id) }),
}));

export const toast = {
  info: (text: string) => useToasts.getState().push(text),
  success: (text: string) => useToasts.getState().push(text, { kind: 'success' }),
  error: (text: string) => useToasts.getState().push(text, { kind: 'error', ms: 7000 }),
};
