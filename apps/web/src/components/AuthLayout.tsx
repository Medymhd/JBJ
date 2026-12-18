import type { ReactNode } from 'react';
import { Emblem } from './ui';

/**
 * The frame around sign-in and invitation pages: a quiet emerald panel on
 * wide screens, a single calm column on a phone. No patterns, no glass.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* iOS 26/27 scroll-pocket: an opaque, full-width, fixed strip at the
          top edge makes WebKit tint the status bar instead of blurring the page. */}
      <div aria-hidden className="pointer-events-none fixed top-0 right-0 left-0 z-20 h-3 bg-jbj-ivory min-[900px]:hidden" />
      <div className="grid min-h-dvh bg-jbj-ivory min-[900px]:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-jbj-deep p-10 text-jbj-ivory min-[900px]:flex xl:p-14">
        <div className="flex items-center gap-3">
          <Emblem className="h-[34px] w-[34px] shrink-0 text-jbj-gold" draw />
          <div>
            <div className="font-display text-[30px] leading-none font-bold tracking-wide">JBJ</div>
            <div className="mt-1 text-[10.5px] tracking-[0.16em] text-jbj-ivory/60 uppercase">Jamnagar Baloch Jammat</div>
          </div>
        </div>

        <div className="max-w-[380px]">
          <h2 className="font-display text-[46px] leading-[0.95] font-semibold tracking-[-0.015em] xl:text-[54px]">
            A private home for <em className="text-jbj-sand italic">the whole family.</em>
          </h2>
          <p className="mt-4 text-[14px] leading-relaxed text-jbj-ivory/65">
            Notices, projects, events and giving in one quiet place — shared only with those the committee has welcomed.
          </p>
        </div>

        <div className="border-t border-jbj-ivory/12 pt-5">
          <p className="text-[11px] font-bold tracking-[0.16em] text-jbj-gold uppercase">One family. One legacy.</p>
          <p className="mt-1.5 text-[12px] text-jbj-ivory/55">Invitation only · Kenya</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col px-5 py-6 sm:px-8">
        <div className="flex items-center gap-2.5 min-[900px]:hidden">
          <Emblem className="h-[28px] w-[28px] text-jbj-emerald" draw />
          <div>
            <div className="font-display text-[26px] leading-none font-bold tracking-wide text-jbj-charcoal">JBJ</div>
            <div className="mt-0.5 text-[9.5px] tracking-[0.16em] text-jbj-muted uppercase">Jamnagar Baloch Jammat</div>
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-8">{children}</div>
        <p className="text-center text-[11.5px] text-jbj-muted">
          Membership is by invitation from the committee. No public sign-up.
        </p>
        </div>
      </div>
    </>
  );
}
