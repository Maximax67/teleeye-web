let openLayers = 0;

/** Makes `#root` inert while at least one modal layer (dialog, media viewer) is open. */
export function setBackgroundInert(on: boolean): void {
  openLayers = Math.max(0, openLayers + (on ? 1 : -1));
  const root = document.getElementById('root');
  if (!root) return;
  if (openLayers > 0) root.setAttribute('inert', '');
  else root.removeAttribute('inert');
}
