import { useState } from 'react';
import type { MenuAnchor } from './Menu';

/** Small state helper: `const m = useMenu(); <button onClick={m.openFrom}> <Menu anchor={m.anchor} …/>` */
export function useMenu() {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  return {
    anchor,
    openFrom: (e: { currentTarget: HTMLElement }, align: 'start' | 'end' = 'end') =>
      setAnchor({ type: 'element', el: e.currentTarget, align }),
    openAt: (x: number, y: number) => setAnchor({ type: 'point', x, y }),
    close: () => setAnchor(null),
  };
}
