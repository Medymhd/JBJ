import { useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export function Emblem({ className, draw = false }: { className?: string; draw?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const [play, setPlay] = useState(false);

  useEffect(() => {
    if (!draw) return;
    const el = ref.current;
    // A hidden emblem (sidebar on mobile, topbar on desktop) must not spend the draw.
    if (!el || el.getBoundingClientRect().width === 0) return;
    try {
      if (sessionStorage.getItem('jbj-emblem-drawn') === '1') return;
      sessionStorage.setItem('jbj-emblem-drawn', '1');
    } catch {
      /* private mode: play it anyway */
    }
    setPlay(true);
  }, [draw]);

  const stroke = (delay: number): CSSProperties | undefined =>
    play
      ? {
          strokeDasharray: 1,
          strokeDashoffset: 1,
          animation: `emblem-draw 620ms cubic-bezier(0.22,0.68,0.24,1) ${delay}ms forwards`
        }
      : undefined;

  return (
    <svg ref={ref} viewBox="0 0 120 120" fill="none" aria-hidden="true" className={className}>
      <path pathLength={play ? 1 : undefined} style={stroke(0)} d="M18 100C18 58 36 32 60 32s42 26 42 68" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity=".45" />
      <path pathLength={play ? 1 : undefined} style={stroke(90)} d="M20 96C34 70 52 50 84 26c5-4 10 1 5 6C60 56 42 76 32 98Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path pathLength={play ? 1 : undefined} style={stroke(180)} d="M100 96C86 70 68 50 36 26c-5-4-10 1-5 6C60 56 78 76 88 98Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path pathLength={play ? 1 : undefined} style={stroke(260)} d="M16 103h88" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}

export function Avatar({
  initials,
  tone = 'bg-jbj-emerald text-jbj-ivory',
  size = 'md',
  className,
  src
}: {
  initials: string;
  tone?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  /** Profile photo URL. When present it replaces the initials; alt stays empty because the name is always shown beside it. */
  src?: string | null;
}) {
  const sizes = {
    xs: 'h-5 w-5 text-[10.5px]',
    sm: 'h-[26px] w-[26px] text-[11.5px]',
    md: 'h-9 w-9 text-[14px]',
    lg: 'h-[62px] w-[62px] text-[18px]'
  } as const;
  return (
    <span
      aria-hidden
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-full font-display font-bold tracking-wide shadow-sm',
        sizes[size],
        tone,
        className
      )}
    >
      {src ? <img src={src} alt="" draggable={false} className="h-full w-full object-cover" /> : initials}
    </span>
  );
}

type PillTone = 'green' | 'gold' | 'terracotta' | 'plain';
const pillTones: Record<PillTone, string> = {
  green: 'border-jbj-emerald/20 bg-jbj-emerald/8 text-jbj-emerald',
  gold: 'border-jbj-gold/40 bg-jbj-gold/15 text-[#8a5318]',
  terracotta: 'border-jbj-terracotta/25 bg-jbj-terracotta/10 text-jbj-terracotta',
  plain: 'border-jbj-bronze/25 bg-jbj-soft text-jbj-bronze'
};

export function Pill({
  tone = 'plain',
  children,
  className
}: {
  tone?: PillTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-extrabold tracking-[0.07em] uppercase',
        pillTones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

type ButtonVariant = 'primary' | 'gold' | 'secondary' | 'ghost';
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
}

export function Button({ variant = 'secondary', size = 'md', className, ...props }: ButtonProps) {
  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-jbj-emerald text-jbj-ivory shadow-[0_6px_16px_rgba(23,76,60,0.16)] hover:bg-jbj-deep',
    gold: 'bg-jbj-gold text-[#3a2613] shadow-[0_8px_20px_rgba(0,0,0,0.14)] hover:bg-[#e5a75e]',
    secondary: 'border border-jbj-bronze/30 bg-jbj-surface text-jbj-emerald hover:bg-jbj-soft',
    ghost: 'border border-jbj-bronze/30 bg-transparent text-jbj-emerald hover:bg-jbj-soft'
  };
  return (
    <button
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full font-bold whitespace-nowrap transition focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'min-h-10 px-3.5 py-2 text-[12.5px]' : 'min-h-11 px-4 py-2.5 text-[14px]',
        variants[variant],
        className
      )}
      {...props}
    />
  );
}

export function IconButton({ className, children, label, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      className={cn(
        'relative grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/10 bg-jbj-surface text-jbj-emerald transition hover:bg-jbj-soft focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none',
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-[20px] border border-jbj-charcoal/12 bg-jbj-surface shadow-card', className)}
      {...props}
    />
  );
}

export function CardHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-3">
      <h3 className="font-display text-[19px] leading-none font-semibold">{title}</h3>
      {action}
    </div>
  );
}

export function Progress({ value, className, barClassName }: { value: number; className?: string; barClassName?: string }) {
  return (
    <div className={cn('h-[5px] overflow-hidden rounded-full bg-jbj-emerald/12', className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <span className={cn('block h-full rounded-full bg-gradient-to-r from-jbj-emerald to-[#2c7a5c] transition-[width] duration-[700ms]', barClassName)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mb-1 text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase', className)}>{children}</div>;
}

export function PageHead({
  eyebrow,
  title,
  italic,
  sub,
  actions
}: {
  eyebrow: string;
  title: string;
  italic?: string;
  sub?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="font-display text-[36px] leading-[0.95] font-semibold tracking-[-0.015em] text-jbj-charcoal sm:text-[40px]">
          {title} {italic ? <em className="text-jbj-emerald italic">{italic}</em> : null}
        </h1>
        {sub ? <p className="mt-1.5 max-w-[480px] text-[14px] leading-relaxed text-jbj-muted">{sub}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Chip({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'cursor-pointer rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition',
        active
          ? 'border-jbj-emerald bg-jbj-emerald text-jbj-ivory shadow-[0_6px_16px_rgba(23,76,60,0.18)]'
          : 'border-jbj-charcoal/12 bg-jbj-surface text-jbj-muted hover:border-jbj-bronze/40 hover:text-jbj-emerald'
      )}
    >
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent', className)}
    />
  );
}
