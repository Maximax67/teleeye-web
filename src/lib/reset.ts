/** Data stores register here so that logout / bot-filter changes can drop everything cached. */
const resets = new Set<() => void>();

export function registerReset(fn: () => void): void {
  resets.add(fn);
}

export function resetAllData(): void {
  for (const fn of resets) fn();
}
