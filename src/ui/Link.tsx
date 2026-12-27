import type { AnchorHTMLAttributes, MouseEvent, Ref } from 'react';
import { navigate, routeToHash, type Route } from '@/lib/router';

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string | Route;
  replace?: boolean;
  ref?: Ref<HTMLAnchorElement>;
}

/** An in-app link: a real `<a href="#/…">` (middle click, copy link) that navigates through the router. */
export function Link({ to, replace, onClick, children, ref, ...rest }: LinkProps) {
  const href = typeof to === 'string' ? to : routeToHash(to);
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
      return;
    if (rest.target && rest.target !== '_self') return;
    e.preventDefault();
    navigate(href, { replace });
  };
  return (
    <a ref={ref} href={href} onClick={handle} {...rest}>
      {children}
    </a>
  );
}
