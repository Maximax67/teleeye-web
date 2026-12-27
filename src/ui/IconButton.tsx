import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/cn';

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label'
> {
  /** Required: icon-only buttons need an accessible name (also used as the tooltip). */
  label: string;
  children: ReactNode;
  active?: boolean;
  size?: 'sm' | 'md';
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
  label,
  children,
  active,
  size = 'md',
  className,
  type = 'button',
  ref,
  ...rest
}: IconButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        'text-ink-muted hover:bg-subtle hover:text-ink inline-flex shrink-0 items-center justify-center rounded-full transition-colors select-none disabled:pointer-events-none disabled:opacity-40',
        size === 'md' ? 'size-10 [@media(pointer:coarse)]:size-11' : 'size-8',
        active && 'bg-accent-soft text-accent',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
