import { useState } from 'react';
import { ArrowRight, Bookmark, Camera, Heart, Lock, MessageCircle, Sparkles } from 'lucide-react';
import { Avatar, Button, Card, CardHead, Chip, PageHead, Pill, cn } from '../components/ui';
import { initialPosts, type Post } from '../data/mock';
import { useAuth } from '../lib/auth';

function PostCard({ post }: { post: Post }) {
  const { user } = useAuth();
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const likes = post.likes + (liked ? 1 : 0);
  return (
    <article className="overflow-hidden rounded-[18px] border border-jbj-charcoal/12 bg-jbj-surface shadow-card">
      <div className="flex items-center gap-2.5 px-3.5 pt-3">
        <Avatar initials={post.initials} tone={post.tone} size="sm" />
        <div className="min-w-0">
          <b className="block text-[14px]">{post.author}</b>
          <span className="mt-px block text-[11px] text-jbj-muted">{post.meta}</span>
        </div>
        <Pill tone={post.kind === 'Announcement' ? 'green' : 'plain'} className="ml-auto">{post.kind}</Pill>
      </div>
      <p className="px-3.5 pt-2 pb-2.5 text-[14px] leading-relaxed text-[#3d3f37]">{post.body}</p>
      {post.image ? (
        <div className="mx-3.5 h-[150px] rounded-xl bg-cover bg-center" style={{ backgroundImage: `url(${post.image})` }} />
      ) : null}
      <div className="mt-2.5 flex items-center gap-4 border-t border-jbj-charcoal/10 px-3.5 py-2.5 text-[12px] text-jbj-muted">
        <button
          onClick={() => setLiked(!liked)}
          aria-pressed={liked}
          className={cn('flex cursor-pointer items-center gap-1 transition hover:text-jbj-emerald', liked && 'font-bold text-jbj-terracotta')}
        >
          <Heart className={cn('h-3 w-3 text-jbj-bronze', liked && 'fill-jbj-terracotta text-jbj-terracotta')} strokeWidth={1.7} />
          {likes}
        </button>
        <span className="flex items-center gap-1">
          <MessageCircle className="h-3 w-3 text-jbj-bronze" strokeWidth={1.7} />
          {post.comments}
        </span>
        <span className="flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-jbj-bronze" strokeWidth={1.7} />
          Masha’Allah
        </span>
        <button
          onClick={() => setSaved(!saved)}
          aria-pressed={saved}
          className={cn('ml-auto flex cursor-pointer items-center gap-1 transition hover:text-jbj-emerald', saved && 'font-bold text-jbj-emerald')}
        >
          <Bookmark className={cn('h-3 w-3 text-jbj-bronze', saved && 'fill-jbj-emerald text-jbj-emerald')} strokeWidth={1.7} />
          {saved ? 'Saved' : 'Save'}
        </button>
      </div>
      <div className="flex items-center gap-2 px-3.5 pb-3">
        <Avatar initials={user?.initials ?? 'M'} tone="bg-jbj-gold text-[#3a2613]" size="xs" />
        <div className="flex-1 rounded-full border border-jbj-charcoal/10 bg-jbj-soft px-3 py-1.5 text-[12px] text-jbj-muted">Add a comment…</div>
        <Avatar initials="SB" tone="bg-jbj-gold text-[#3a2613]" size="xs" />
        <Avatar initials="MB" tone="bg-jbj-terracotta text-white" size="xs" className="-ml-1" />
      </div>
    </article>
  );
}

export default function Community() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'Feed' | 'Notices' | 'Polls'>('Feed');
  const [posts, setPosts] = useState<Post[]>(initialPosts);
  const [draft, setDraft] = useState('');
  const [pollChoice, setPollChoice] = useState<string | null>(null);

  const publish = () => {
    const text = draft.trim();
    if (!text) return;
    setPosts([
      {
        id: `post-${Date.now()}`,
        author: user?.fullName ?? 'Member',
        initials: user?.initials ?? 'M',
        meta: `${user?.branch?.name ?? 'JBJ'} · now`,
        tone: 'bg-jbj-gold text-[#3a2613]',
        kind: 'Member post',
        body: text,
        likes: 0,
        comments: 0,
        mine: true
      },
      ...posts
    ]);
    setDraft('');
  };

  return (
    <div>
      <PageHead
        eyebrow="The family room"
        title="Community"
        italic="feed"
        sub="What the Jammat is sharing, building and celebrating — together."
        actions={
          <div className="flex gap-1.5">
            {(['Feed', 'Notices', 'Polls'] as const).map((t) => (
              <Chip key={t} active={tab === t} onClick={() => setTab(t)}>
                {t}
              </Chip>
            ))}
          </div>
        }
      />

      <div className="grid items-start gap-3.5 min-[900px]:grid-cols-[1.72fr_0.78fr]">
        <div className="grid gap-3">
          {tab === 'Feed' && (
            <>
              <Card className="p-3">
                <div className="flex items-center gap-2.5">
                  <Avatar initials={user?.initials ?? 'M'} tone="bg-jbj-gold text-[#3a2613]" size="sm" />
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && publish()}
                    placeholder="Share something with the family…"
                    aria-label="Share something with the family"
                    className="min-w-0 flex-1 rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2.5 text-[14px] outline-none placeholder:text-jbj-muted focus:ring-2 focus:ring-jbj-gold/50"
                  />
                  <span className="grid h-[28px] w-[28px] shrink-0 place-items-center rounded-full border border-jbj-charcoal/10 bg-jbj-surface text-jbj-emerald">
                    <Camera className="h-3 w-3" strokeWidth={1.7} />
                  </span>
                  <Button variant="primary" size="sm" onClick={publish} disabled={!draft.trim()}>
                    Post
                  </Button>
                </div>
              </Card>
              {posts.map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
            </>
          )}

          {tab === 'Notices' && (
            <div className="grid gap-3">
              {posts.filter((p) => p.kind === 'Announcement').map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <Pill tone="gold">Acknowledgement needed</Pill>
                    <div className="mt-2 text-[13px] font-bold">Quarterly Jammat meeting — agenda and papers</div>
                    <div className="mt-1 text-[11.5px] text-jbj-muted">Committee Secretary · 12 Nov 2026</div>
                  </div>
                  <Button variant="secondary" size="sm">Acknowledge</Button>
                </div>
              </Card>
            </div>
          )}

          {tab === 'Polls' && (
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <Pill tone="gold">Open poll</Pill>
                <span className="text-[11.5px] text-jbj-muted">Closes 21 Dec · 21 votes</span>
              </div>
              <h3 className="mt-2.5 font-display text-[22px] leading-tight font-semibold">
                Which initiative should the Jammat prioritise after the community centre?
              </h3>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-jbj-muted">
                The committee can only take on one major new initiative next year. Your answer shapes the proposal that comes to the quarterly meeting.
              </p>
              <div className="mt-3 grid gap-2">
                {[
                  { label: 'Coastal Family Health Clinic', pct: 44 },
                  { label: 'Expansion of the education fund', pct: 33 },
                  { label: 'Emergency relief reserve', pct: 11 },
                  { label: 'Masjid improvements in Lamu', pct: 11 }
                ].map((o) => (
                  <button
                    key={o.label}
                    onClick={() => setPollChoice(o.label)}
                    aria-pressed={pollChoice === o.label}
                    className={cn(
                      'flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-left text-[12.5px] font-semibold transition',
                      pollChoice === o.label
                        ? 'border-jbj-emerald bg-jbj-emerald/5 text-jbj-emerald'
                        : 'border-jbj-charcoal/12 bg-jbj-soft text-jbj-charcoal hover:border-jbj-bronze/40'
                    )}
                  >
                    {o.label}
                    <span className="font-display text-[15px]">{o.pct}%</span>
                  </button>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <span className="text-[11.5px] text-jbj-muted">{pollChoice ? `You chose: ${pollChoice}` : 'One member, one voice.'}</span>
                <Button variant="primary" size="sm" disabled={!pollChoice}>
                  Submit vote <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
                </Button>
              </div>
            </Card>
          )}
        </div>

        <aside className="grid content-start gap-3">
          <Card className="p-4">
            <CardHead title="Here now" action={<span className="text-[12.5px] font-bold text-jbj-emerald">Directory ›</span>} />
            <div className="flex items-center">
              <Avatar initials="AB" tone="bg-jbj-emerald text-jbj-ivory" size="xs" />
              <Avatar initials="SB" tone="bg-jbj-gold text-[#3a2613]" size="xs" className="-ml-1.5" />
              <Avatar initials="MB" tone="bg-jbj-terracotta text-white" size="xs" className="-ml-1.5" />
              <Avatar initials="ZB" tone="bg-jbj-forest text-jbj-ivory" size="xs" className="-ml-1.5" />
              <span className="ml-2 text-[11.5px] text-jbj-muted">8 online</span>
            </div>
            <div className="my-2.5 h-px bg-jbj-charcoal/10" />
            <div className="flex items-center gap-2">
              <Avatar initials="SB" tone="bg-jbj-gold text-[#3a2613]" size="xs" />
              <div className="flex-1">
                <div className="text-[11.5px] font-bold">Salim Baloch</div>
                <div className="text-[10.5px] text-jbj-muted">Lamu · Dhow builder</div>
              </div>
              <Pill tone="green">Online</Pill>
            </div>
          </Card>

          <Card className="p-4">
            <CardHead title="Next gathering" action={<Pill tone="gold">RSVP</Pill>} />
            <div className="flex items-center gap-2.5">
              <div className="flex h-[46px] w-[42px] shrink-0 flex-col items-center justify-center rounded-[10px] bg-jbj-emerald text-jbj-ivory">
                <span className="text-[10px] tracking-[0.12em] text-jbj-sand">DEC</span>
                <b className="font-display text-[22px] leading-none">20</b>
              </div>
              <div>
                <div className="text-[12.5px] leading-tight font-bold">Year-end family gathering</div>
                <div className="mt-0.5 text-[11px] text-jbj-muted">Mombasa Family Hall · 18:30</div>
              </div>
            </div>
            <Button variant="secondary" size="sm" className="mt-2.5 w-full">
              See event <ArrowRight className="h-3 w-3" strokeWidth={1.8} />
            </Button>
          </Card>

          <Card className="border-jbj-gold/25 bg-jbj-soft p-4">
            <div className="text-[10.5px] font-extrabold tracking-[0.18em] text-jbj-bronze uppercase">Daily reminder</div>
            <p className="mt-1.5 font-display text-[20px] leading-[1.1] font-medium">
              “The best of you are those who are best to their families.”
            </p>
            <div className="mt-1.5 text-[11.5px] text-jbj-muted">Jami‘ at-Tirmidhi 3895 · hasan sahih</div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-2 text-jbj-emerald">
              <Lock className="h-4 w-4" strokeWidth={1.7} />
              <b className="text-[12.5px]">Community kept private</b>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-jbj-muted">
              Only verified family members see this feed. Report anything that doesn't belong — a committee member reviews every report.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
