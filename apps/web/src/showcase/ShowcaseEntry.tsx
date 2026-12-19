import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Crown, HeartHandshake, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { Card, FormAlert, Spinner } from '@jbj/ui';
import { useAuth } from '../lib/auth';
import type { Profile } from '../lib/types';

type PersonaKey = 'member' | 'committee' | 'treasurer' | 'admin';

interface Persona {
  key: PersonaKey;
  label: string;
  fullName: string;
  description: string;
}

const ICONS: Record<PersonaKey, typeof HeartHandshake> = {
  member: HeartHandshake,
  committee: ShieldCheck,
  treasurer: Wallet,
  admin: Crown
};

async function fetchPersonas(): Promise<Persona[]> {
  const response = await fetch('/api/showcase/personas', { credentials: 'include' });
  if (!response.ok) throw new Error('The showcase personas are not available.');
  const data = (await response.json()) as { personas: Persona[] };
  return data.personas;
}

async function enterShowcase(persona: PersonaKey): Promise<{ user: Profile }> {
  const response = await fetch('/api/showcase/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ persona })
  });
  if (!response.ok) {
    let message = 'Could not enter the showcase. Try again in a moment.';
    try {
      const body = (await response.json()) as { message?: string | string[] };
      if (typeof body.message === 'string') message = body.message;
    } catch {
      // Keep the plain fallback.
    }
    throw new Error(message);
  }
  return (await response.json()) as { user: Profile };
}

/** Showroom-only panel: appears on the sign-in card in the showcase build and nowhere else. */
export default function ShowcaseEntry() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const personas = useQuery({ queryKey: ['showcase', 'personas'], queryFn: fetchPersonas, retry: false });
  const login = useMutation({
    mutationFn: enterShowcase,
    onSuccess: (data) => {
      setUser(data.user);
      navigate('/', { replace: true });
    }
  });

  if (user) return null;

  return (
    <Card className="mt-4 border-jbj-gold/45 bg-jbj-gold/12 p-4">
      <div className="flex items-center gap-2 text-[10.5px] font-extrabold tracking-[0.16em] text-jbj-bronze uppercase">
        <Sparkles className="h-3.5 w-3.5" strokeWidth={1.8} /> Preview showcase
      </div>
      <p className="mt-1 text-[12px] leading-relaxed text-jbj-muted">
        Demo family and demo money only — not real records. Enter as a role to look around; the banner stays on every screen.
      </p>

      {personas.isPending ? (
        <div className="mt-3 flex items-center gap-2 text-[12px] text-jbj-muted">
          <Spinner /> Loading preview roles…
        </div>
      ) : personas.isError ? (
        <FormAlert className="mt-3">The showcase data is not ready yet. Run the showcase seed first.</FormAlert>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {personas.data.map((persona) => {
            const Icon = ICONS[persona.key] ?? HeartHandshake;
            const busy = login.isPending && login.variables === persona.key;
            return (
              <button
                key={persona.key}
                type="button"
                disabled={login.isPending}
                onClick={() => login.mutate(persona.key)}
                aria-label={`Enter showcase as ${persona.label}`}
                className="group flex cursor-pointer items-center gap-2.5 rounded-2xl border border-jbj-charcoal/10 bg-jbj-surface px-3 py-2.5 text-left transition hover:border-jbj-bronze/45 hover:bg-jbj-soft focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none disabled:cursor-wait disabled:opacity-60"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-jbj-emerald/10 text-jbj-emerald">
                  {busy ? <Spinner /> : <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="flex items-center gap-1 text-[12.5px] text-jbj-charcoal">
                    {persona.label}
                    <ArrowRight className="h-3 w-3 text-jbj-bronze opacity-0 transition group-hover:opacity-100" strokeWidth={1.8} />
                  </b>
                  <span className="mt-0.5 block truncate text-[11px] text-jbj-muted">{persona.fullName}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {login.isError ? (
        <FormAlert className="mt-3">{login.error instanceof Error ? login.error.message : 'Could not enter the showcase.'}</FormAlert>
      ) : null}
    </Card>
  );
}
