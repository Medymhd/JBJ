import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, MessageCircle, PenLine, Search, Send } from 'lucide-react';
import { Dialog, DialogContent } from '@jbj/ui';
import { Avatar, IconButton, cn } from '../components/ui';
import { members, threads as seedThreads, type Thread } from '../data/mock';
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

const DESKTOP_QUERY = '(min-width: 640px)';

/** On phones the screen opens on the conversation list; on wider screens the list and chat sit side by side. */
function initialActiveId(): string | null {
  if (typeof window !== 'undefined' && window.matchMedia(DESKTOP_QUERY).matches) {
    return seedThreads[0]?.id ?? null;
  }
  return null;
}

export default function Messages() {
  const { user } = useAuth();
  const [dms, setDms] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(initialActiveId);
  const [draft, setDraft] = useState('');
  const [extra, setExtra] = useState<Record<string, ChatMessage[]>>({});
  const [query, setQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  const allThreads = useMemo(() => [...seedThreads, ...dms], [dms]);
  const active: Thread = allThreads.find((t) => t.id === activeId) ?? allThreads[0];
  const messages = [...active.messages, ...(extra[active.id] ?? [])] as ChatMessage[];
  const listOpen = activeId === null;

  const lastMessage = (thread: Thread) => {
    const sent = extra[thread.id];
    const last = sent?.[sent.length - 1];
    return last ? { preview: last.text, time: 'now' } : { preview: thread.preview, time: thread.time };
  };

  const visibleThreads = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allThreads;
    return allThreads.filter((t) => {
      const sent = extra[t.id];
      const last = sent?.[sent.length - 1];
      return `${t.name} ${last?.text ?? t.preview}`.toLowerCase().includes(q);
    });
  }, [allThreads, extra, query]);

  const people = useMemo(() => {
    const q = peopleQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => `${m.name} ${m.branch} ${m.location} ${m.role}`.toLowerCase().includes(q));
  }, [peopleQuery]);

  // Keep the newest message in view when a conversation is opened or a message is sent.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [active.id, messages.length]);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    setExtra((prev) => ({
      ...prev,
      [active.id]: [...(prev[active.id] ?? []), { from: 'me', text, time: 'now · Sent' }]
    }));
    setDraft('');
    draftRef.current?.focus();
  };

  const openConversation = (id: string) => {
    setActiveId(id);
    setDraft('');
  };

  const openMember = (member: (typeof members)[number]) => {
    setPickerOpen(false);
    setPeopleQuery('');
    // Salim and Maryam already have a thread; reuse it instead of making a duplicate.
    const existing = allThreads.find((t) => t.name === member.name);
    if (existing) {
      openConversation(existing.id);
      return;
    }
    const dm: Thread = {
      id: `dm-${member.id}`,
      name: member.name,
      initials: member.initials,
      tone: member.tone,
      preview: 'Say Assalamu Alaikum',
      time: 'New',
      members: `${member.branch} · Direct message`,
      messages: []
    };
    setDms((prev) => [...prev, dm]);
    openConversation(dm.id);
  };

  const pickerOpenChange = (next: boolean) => {
    setPickerOpen(next);
    if (!next) setPeopleQuery('');
  };

  return (
    <div>
      <div className="flex h-[calc(100dvh-174px)] min-h-[430px] overflow-hidden rounded-[18px] border border-jbj-charcoal/12 bg-jbj-surface shadow-card sm:h-[calc(100dvh-198px)] min-[900px]:h-[calc(100dvh-134px)]">
        <aside
          className={cn(
            'w-full flex-col border-jbj-charcoal/10 bg-jbj-soft sm:flex sm:w-[252px] sm:shrink-0 sm:border-r',
            listOpen ? 'flex' : 'hidden'
          )}
          aria-label="Conversations"
        >
          <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2">
            <b className="text-[13px]">Messages</b>
            <IconButton label="New message" className="h-[28px] w-[28px]" onClick={() => setPickerOpen(true)}>
              <PenLine className="h-3 w-3" strokeWidth={1.7} />
            </IconButton>
          </div>
          <div className="px-3 pb-2">
            <label className="flex items-center gap-2 rounded-full border border-jbj-charcoal/10 bg-jbj-surface px-3 py-1.5 text-jbj-muted focus-within:ring-2 focus-within:ring-jbj-gold/50">
              <Search className="h-3 w-3 shrink-0" strokeWidth={1.7} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search messages"
                aria-label="Search messages"
                className="w-full bg-transparent text-[12px] outline-none placeholder:text-jbj-muted"
              />
            </label>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {visibleThreads.length === 0 ? (
              <p className="px-3.5 py-6 text-center text-[12px] text-jbj-muted">No conversations match “{query.trim()}”.</p>
            ) : (
              visibleThreads.map((t) => {
                const last = lastMessage(t);
                const selected = active.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openConversation(t.id)}
                    aria-pressed={selected}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2 border-b border-jbj-charcoal/5 px-3 py-2.5 text-left transition',
                      selected ? 'bg-jbj-emerald/7' : 'hover:bg-jbj-surface/60'
                    )}
                  >
                    <Avatar initials={t.initials} tone={t.tone} size="sm" />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[12.5px]">{t.name}</b>
                      <span className="mt-0.5 block truncate text-[11px] text-jbj-muted">{last.preview}</span>
                    </span>
                    <span className="shrink-0 self-start pt-0.5 text-[10.5px] text-jbj-muted">{last.time}</span>
                  </button>
                );
              })
            )}
          </div>
          <p className="hidden px-3.5 pt-2 pb-3 text-[10.5px] leading-relaxed text-jbj-muted sm:block">
            Messages are private to the people in the conversation. The committee can access reported messages only.
          </p>
        </aside>

        <section className={cn('min-w-0 flex-1 flex-col sm:flex', listOpen ? 'hidden' : 'flex')} aria-label={`Conversation with ${active.name}`}>
          <div className="flex h-[54px] shrink-0 items-center gap-2 border-b border-jbj-charcoal/10 px-3 sm:px-3.5">
            <IconButton label="Back to messages" className="h-7 w-7 sm:hidden" onClick={() => setActiveId(null)}>
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.8} />
            </IconButton>
            <Avatar initials={active.initials} tone={active.tone} size="sm" />
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[14px]">{active.name}</b>
              <span className="block truncate text-[11px] text-jbj-muted">{active.members}</span>
            </div>
          </div>

          <div
            ref={scrollRef}
            className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain bg-gradient-to-b from-jbj-ivory/35 to-transparent p-3.5"
            aria-live="polite"
          >
            {messages.length > 0 ? (
              <div className="my-0.5 text-center">
                <span className="rounded-full border border-jbj-charcoal/10 bg-jbj-soft px-2 py-0.5 text-[10.5px] text-jbj-muted">Today</span>
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-jbj-emerald/8 text-jbj-emerald">
                  <MessageCircle className="h-5 w-5" strokeWidth={1.6} />
                </span>
                <div className="mt-2.5 font-display text-[23px] leading-none font-semibold">
                  Say Assalamu Alaikum to {active.name.split(' ')[0]}
                </div>
                <p className="mt-1.5 max-w-[268px] text-[12.5px] leading-relaxed text-jbj-muted">
                  This is the start of your private conversation with {active.name}. Only the two of you can read it.
                </p>
              </div>
            )}

            {messages.map((m, i) => {
              const bubble =
                m.from === 'me' ? (
                  <div className="max-w-[78%] self-end rounded-xl rounded-br-md bg-jbj-emerald px-2.5 py-2 text-[12.5px] leading-relaxed text-jbj-ivory shadow-sm">
                    {m.text}
                    <span className="mt-1 block text-right text-[10.5px] text-jbj-ivory/60">{m.time}</span>
                  </div>
                ) : (
                  <div
                    key={`them-${i}`}
                    className="max-w-[78%] self-start rounded-xl rounded-bl-md border border-jbj-charcoal/10 bg-jbj-soft px-2.5 py-2 text-[12.5px] leading-relaxed shadow-sm"
                  >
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
                <div key={`${active.id}-${i}`} className="contents">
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
            <button
              type="button"
              aria-label="New message"
              onClick={() => setPickerOpen(true)}
              className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-jbj-emerald transition hover:bg-jbj-soft focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
            >
              <PenLine className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder={`Message ${active.name.split(' ')[0]}…`}
              aria-label={`Write a message to ${active.name}`}
              className="min-w-0 flex-1 rounded-full border border-jbj-charcoal/10 bg-jbj-soft px-3.5 py-2 text-[13px] outline-none placeholder:text-jbj-muted focus:ring-2 focus:ring-jbj-gold/50"
            />
            <button
              type="button"
              onClick={send}
              disabled={!draft.trim()}
              aria-label="Send message"
              className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full bg-jbj-emerald text-jbj-ivory transition hover:bg-jbj-deep disabled:opacity-40"
            >
              <Send className="h-3 w-3" strokeWidth={1.7} />
            </button>
          </div>
        </section>
      </div>

      <p className="mt-2 text-center text-[11px] text-jbj-muted">
        Signed in as {user?.fullName ?? 'a member'} · demo messages stay in this session.
      </p>

      <Dialog open={pickerOpen} onOpenChange={pickerOpenChange}>
        <DialogContent title="New message" description="Choose a family member to start a private conversation.">
          <label className="flex items-center gap-2 rounded-full border border-jbj-charcoal/12 bg-jbj-soft px-3.5 py-2 text-jbj-muted focus-within:ring-2 focus-within:ring-jbj-gold/50">
            <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
            <input
              value={peopleQuery}
              onChange={(e) => setPeopleQuery(e.target.value)}
              placeholder="Search by name, branch or town"
              aria-label="Search family members"
              className="w-full bg-transparent text-[13px] outline-none placeholder:text-jbj-muted"
            />
          </label>
          <div className="mt-3 max-h-[min(360px,50dvh)] overflow-y-auto overscroll-contain pr-0.5">
            {people.length === 0 ? (
              <p className="px-2 py-8 text-center text-[12.5px] text-jbj-muted">No family member matches “{peopleQuery.trim()}”.</p>
            ) : (
              people.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => openMember(m)}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-jbj-soft focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
                >
                  <Avatar initials={m.initials} tone={m.tone} size="sm" />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13px]">{m.name}</b>
                    <span className="mt-0.5 block truncate text-[11px] text-jbj-muted">
                      {m.branch} · {m.role}
                    </span>
                  </span>
                  <MessageCircle className="h-3.5 w-3.5 shrink-0 text-jbj-bronze" strokeWidth={1.7} />
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
