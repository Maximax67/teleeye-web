import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: string;
  error?: string | null;
  hint?: ReactNode;
  trailing?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

export function TextField({
  label,
  error,
  hint,
  trailing,
  type = 'text',
  className,
  id,
  ref,
  ...rest
}: TextFieldProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  const describedBy = error ? `${inputId}-err` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-ink-muted text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          type={isPassword && shown ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'rounded-control bg-canvas text-ink placeholder:text-ink-subtle h-11 w-full border px-3 transition-colors outline-none',
            error ? 'border-danger' : 'border-line focus:border-accent',
            !!(isPassword || trailing) && 'pr-11',
          )}
          {...rest}
        />
        {isPassword ? (
          <button
            type="button"
            aria-label={shown ? 'Hide password' : 'Show password'}
            onClick={() => setShown((s) => !s)}
            className="text-ink-subtle hover:text-ink absolute inset-y-0 right-0 grid w-11 place-items-center"
          >
            {shown ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        ) : trailing ? (
          <div className="absolute inset-y-0 right-0 grid w-11 place-items-center">{trailing}</div>
        ) : null}
      </div>
      {error ? (
        <p id={`${inputId}-err`} role="alert" className="text-danger text-sm">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-ink-subtle text-sm">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
