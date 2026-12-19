import { Sparkles } from 'lucide-react';

/** Sticky preview notice shown on every signed-in screen in the showcase build only. */
export default function ShowcaseBanner() {
  return (
    <div
      role="status"
      className="sticky top-0 z-20 flex items-center justify-center gap-2 border-b border-jbj-gold/50 bg-jbj-gold px-3 py-1.5 text-center text-[11.5px] leading-snug font-bold text-[#3a2613] shadow-[0_2px_8px_rgba(58,38,19,0.12)]"
    >
      <Sparkles className="hidden h-3.5 w-3.5 shrink-0 sm:block" strokeWidth={1.9} />
      <span>
        Showcase preview — demo family and demo money; not real records. This data is reset before handover.
      </span>
    </div>
  );
}
