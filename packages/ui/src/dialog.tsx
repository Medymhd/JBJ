import type { ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from './cn';

/**
 * Radix Dialog restyled to JBJ. Radix handles focus trapping, Escape, the
 * labelled title/description wiring and scroll locking; we own the surface,
 * motion and type. Entry only: the sheet rises 200ms ease-out, and
 * prefers-reduced-motion collapses it like everything else.
 */

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  title,
  description,
  children,
  className,
  hideClose = false
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  hideClose?: boolean;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="animate-fade-in fixed inset-0 z-50 bg-jbj-deep/45 backdrop-blur-[2px]" />
      <DialogPrimitive.Content
        className={cn(
          'animate-sheet-up fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-jbj-charcoal/12 bg-jbj-surface p-5 shadow-[0_24px_60px_rgba(15,57,45,0.25)] focus:outline-none',
          className
        )}
      >
        <DialogPrimitive.Title className="font-display text-[24px] leading-none font-semibold text-jbj-charcoal">
          {title}
        </DialogPrimitive.Title>
        {description ? (
          <DialogPrimitive.Description className="mt-1.5 text-[13px] leading-relaxed text-jbj-muted">
            {description}
          </DialogPrimitive.Description>
        ) : null}
        <div className="mt-4">{children}</div>
        {hideClose ? null : (
          <DialogPrimitive.Close
            aria-label="Close"
            className="absolute top-3.5 right-3.5 grid h-8 w-8 cursor-pointer place-items-center rounded-full text-jbj-muted transition hover:bg-jbj-soft hover:text-jbj-charcoal focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
          >
            <X className="h-4 w-4" strokeWidth={1.8} />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
