import { useState } from 'react';
import { MoreHorizontal, PenLine, Phone, Plus, Search, Send } from 'lucide-react';
import { Avatar, IconButton, cn } from '../components/ui';
import { threads, type Thread } from '../data/mock';
import { useAuth } from '../lib/auth';

interface ChatMessage {
  from: string;
  text: string;
  time: string;
  who?: string;
  initials?: string;
  tone?: string;
  mine?: boolean;
}

export default function Messages() {
  const { user } = useAuth();
  const [activeId, setActiveId] = useState(threads[0].id);
  const [draft, setDraft] = useState('');
  const [extra, setExtra] = useState<Record<string, ChatMessage[]>>({});

  const active: Thread = threads.find((t) => t.id === activeId) ?? threads[0];
  const messages: ChatMessage[] = [...active.messages, ...(extra[active.id] ?? [])];

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    setExtra((prev) => ({
      ...prev,
      [active.id]: [...(prev[active.id] ?? []), { from: 'me', text, time: 'now · Sent', mine: true }]
    }));
    setDraft('');
  };

  return (
    <div>
      <div className="flex h-[calc(100dvh-170px)] min-h-[480px] overflow-hidden rounded-[18px] border border-jbj-charcoal/12 bg-jbj-surface shadow-card lg:h-[calc(100dvh-190px)]">
        <aside className="hidden w-[252px] shrink-0 flex-col border-r border-jbj-charcoal/10 bg-jbj-soft sm:flex">
          <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2">
            <b className="text-[13px]">Messages</b>
            <IconButton label="New message" className="h-[26px] w-[26px]">
              <PenLine className="h-3 w-3" strokeWidth={1.7} />
            </IconButton>
          </div>
          <div className="px-3 pb-2">
            <label className="flex items-center gap-2 rounded-full border border-jbj-charcoal/10 bg-jbj-surface px-3 py-1.5 text-jbj-muted">
              <Search className="h-3 w-3" strokeWidth={1.7} />
              <input placeholder="Search messages" aria-label="Search messages" className="w-full bg-transparent text-[12px] outline-none placeholder:text-jbj-muted" />
            </label>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {threads.map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveId(t.id)}
                aria-pressed={activeId === t.id}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-2 border-b border-jbj-charcoal/5 px-3 py-2.5 text-left transition',
                  activeId === t.id ? 'bg-jbj-emerald/7' : 'hover:bg-jbj-surface/60'
                )}
              >
                <Avatar initials={t.initials} tone={t.tone} size="sm" />
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[12.5px]">{t.name}</b>
                  <span className="mt-0.5 block truncate text-[11px] text-jbj-muted">{t.preview}</span>
                </span>
                <span className="shrink-0 text-[10.5px] text-jbj-muted">{t.time}</span>
              </button>
            ))}
          </div>
          <p className="px-3.5 pt-2 pb-3 text-[10.5px] leading-relaxed text-jbj-muted">
            Messages are private to the people in the conversation. The committee can access reported messages only.
          </p>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-[50px] shrink-0 items-center gap-2 border-b border-jbj-charcoal/10 px-3.5">
            <Avatar initials={active.initials} tone={active.tone} size="sm" />
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[14px]">{active.name}</b>
              <span className="block text-[11px] text-jbj-muted">{active.members}</span>
            </div>
            <IconButton label="Start a call" className="h-7 w-7">
              <Phone className="h-3 w-3" strokeWidth={1.7} />
            </IconButton>
            <IconButton label="Conversation options" className="h-7 w-7">
              <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.7} />
            </IconButton>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto bg-gradient-to-b from-jbj-ivory/35 to-transparent p-3.5" aria-live="polite">
            <div className="my-0.5 text-center">
              <span className="rounded-full border border-jbj-charcoal/10 bg-jbj-soft px-2 py-0.5 text-[10.5px] text-jbj-muted">Today</span>
            </div>
            {messages.map((m, i) => {
              const bubble =
                m.from === 'me' ? (
                  <div className="max-w-[74%] self-end rounded-xl rounded-br-md bg-jbj-emerald px-2.5 py-2 text-[12.5px] leading-relaxed text-jbj-ivory shadow-sm">
                    {m.text}
                    <span className="mt-1 block text-right text-[10.5px] text-jbj-ivory/60">{m.time}</span>
                  </div>
                ) : (
                  <div className="max-w-[74%] self-start rounded-xl rounded-bl-md border border-jbj-charcoal/10 bg-jbj-soft px-2.5 py-2 text-[12.5px] leading-relaxed shadow-sm">
                    {m.who ? (
                      <span className="mb-1 flex items-center gap-1.5">
                        <Avatar initials={m.initials ?? 'JB'} tone={m.tone ?? 'bg-jbj-emerald text-jbj-ivory'} size="xs" />
                        <b className="text-[11px]">{m.who}</b>
                      </span>
                    ) : null}
                    {m.text}
                    <span className="mt-1 block text-[10.5px] text-jbj-muted">{m.time}</span>
                  </div>
                );
              return (
                <div key={i} className="contents">
                  {bubble}
                  {active.id === 'thr-committee' && i === 2 ? (
                    <div className="w-[180px] self-start rounded-xl border border-jbj-charcoal/10 bg-jbj-soft p-2">
                      <div className="h-16 rounded-lg bg-cover bg-center" style={{ backgroundImage: "url('/images/event-eid.jpg')" }} />
                      <div className="mt-1.5 text-[11.5px] font-bold">Year-end family gathering</div>
                      <div className="text-[10.5px] text-jbj-muted">Sun 20 Dec · 18:30</div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-2 border-t border-jbj-charcoal/10 bg-jbj-surface px-3 py-2.5">
            <button aria-label="Attach" className="grid h-7 w-7 cursor-pointer place-items-center rounded-full text-jbj-emerald hover:bg-jbj-soft">
              <Plus className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && send()}
              placeholder="Write a message…"
              aria-label="Write a message"
              className="min-w-0 flex-1 rounded-full border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2 text-[12px] outline-none placeholder:text-jbj-muted focus:ring-2 focus:ring-jbj-gold/50"
            />
            <button
              onClick={send}
              disabled={!draft.trim()}
              aria-label="Send message"
              className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full bg-jbj-emerald text-jbj-ivory transition hover:bg-jbj-deep disabled:opacity-40"
            >
              <Send className="h-3 w-3" strokeWidth={1.7} />
            </button>
          </div>
        </section>
      </div>
      <p className="mt-2 text-center text-[11px] text-jbj-muted">
        You are signed in as {user?.fullName ?? 'a member'}. Demo messages stay in this browser session.
      </p>
    </div>
  );
}
