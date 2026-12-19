import { useId, useState } from 'react';
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from './cn';

const fieldBase =
  'h-11 w-full rounded-xl border border-jbj-charcoal/14 bg-jbj-surface px-3.5 text-[14px] text-jbj-charcoal placeholder:text-jbj-muted/60 transition focus:border-jbj-emerald/55 focus:ring-2 focus:ring-jbj-gold/35 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-jbj-terracotta/60';

export function Field({
  label,
  hint,
  error,
  optional,
  htmlFor,
  children,
  className
}: {
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('grid gap-1.5', className)}>
      <label htmlFor={htmlFor} className="flex items-baseline justify-between gap-2 text-[12.5px] font-bold text-jbj-charcoal">
        <span>{label}</span>
        {optional ? <span className="text-[11px] font-semibold text-jbj-muted">Optional</span> : null}
      </label>
      {children}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-error` : undefined} role="alert" className="text-[12px] font-semibold text-jbj-terracotta">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11.5px] leading-relaxed text-jbj-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className, invalid, ...props }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input aria-invalid={invalid || undefined} className={cn(fieldBase, className)} {...props} />;
}

export function PasswordInput({
  className,
  invalid,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { invalid?: boolean }) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className="relative">
      <input
        id={props.id ?? id}
        type={visible ? 'text' : 'password'}
        aria-invalid={invalid || undefined}
        className={cn(fieldBase, 'pr-11', className)}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute top-1/2 right-1.5 grid h-8 w-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-jbj-muted transition hover:bg-jbj-soft hover:text-jbj-emerald focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
      >
        {visible ? <EyeOff className="h-4 w-4" strokeWidth={1.7} /> : <Eye className="h-4 w-4" strokeWidth={1.7} />}
      </button>
    </div>
  );
}

export function Select({
  className,
  invalid,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select
      aria-invalid={invalid || undefined}
      className={cn(fieldBase, 'cursor-pointer appearance-none bg-no-repeat pr-9', className)}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23947447' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 0.9rem center',
        backgroundSize: '14px'
      }}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  invalid,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={cn(fieldBase, 'h-auto min-h-[92px] resize-y py-2.5 leading-relaxed', className)}
      {...props}
    />
  );
}

export function FormAlert({
  tone = 'error',
  children,
  className
}: {
  tone?: 'error' | 'success' | 'info';
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    error: 'border-jbj-terracotta/30 bg-jbj-terracotta/8 text-jbj-terracotta',
    success: 'border-jbj-emerald/25 bg-jbj-emerald/6 text-jbj-emerald',
    info: 'border-jbj-bronze/25 bg-jbj-soft text-jbj-bronze'
  } as const;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('rounded-xl border px-3.5 py-2.5 text-[12.5px] leading-relaxed font-semibold', tones[tone], className)}
    >
      {children}
    </div>
  );
}
