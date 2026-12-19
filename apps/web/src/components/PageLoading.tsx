import { Spinner } from '@jbj/ui';

/** Shown while a lazy route chunk loads. Keeps the shell and layout still. */
export default function PageLoading() {
  return (
    <div className="grid min-h-[320px] place-items-center" role="status" aria-label="Loading screen">
      <div className="flex items-center gap-2 text-[12.5px] font-semibold text-jbj-muted">
        <Spinner className="text-jbj-emerald" /> Loading…
      </div>
    </div>
  );
}
