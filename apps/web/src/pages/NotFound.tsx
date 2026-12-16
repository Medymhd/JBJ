import { Link } from 'react-router-dom';
import { Button, Emblem } from '../components/ui';

export default function NotFound() {
  return (
    <div className="grid place-items-center py-16 text-center">
      <Emblem className="h-16 w-16 text-jbj-emerald/30" />
      <div className="mt-4 text-[11.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">This page has moved</div>
      <h1 className="mt-2 font-display text-[37px] leading-tight font-semibold">
        We could not find <em className="text-jbj-emerald italic">that page</em> in the JBJ app.
      </h1>
      <p className="mt-2 max-w-[380px] text-[12.5px] leading-relaxed text-jbj-muted">
        It may have been renamed, or the link may be old. Its new home is one tap away.
      </p>
      <div className="mt-4 flex gap-2">
        <Link to="/">
          <Button variant="primary">Return home</Button>
        </Link>
        <Button variant="secondary" onClick={() => window.history.back()}>
          Go back
        </Button>
      </div>
    </div>
  );
}
