import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { BadgeCheck, Search, Users } from 'lucide-react';
import { ROLE_LABELS, apiErrorMessage, canManageMembers } from '@jbj/shared';
import { Dialog, DialogClose, DialogContent, FormAlert, Select, Spinner } from '@jbj/ui';
import { Avatar, Button, Card, PageHead, Pill } from '../components/ui';
import { InvitationLinkCard, InviteMemberDialog } from '../components/InviteMemberDialog';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate } from '../lib/format';
import type { Branch, CreatedInvitation, DirectoryMember, DirectoryPage, Role } from '../lib/types';

function useDebouncedValue<T>(value: T, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

const branchesQuery = {
  queryKey: ['members', 'branches'] as const,
  queryFn: async (): Promise<Branch[]> => unwrap(await api.GET('/api/members/branches'))
};

/** Committee roles wear deep emerald; members wear warm gold, matching the emblem. */
function roleTone(role: Role) {
  return role === 'MEMBER' ? 'bg-jbj-gold text-[#3a2613]' : 'bg-jbj-emerald text-jbj-ivory';
}

function SkeletonCard() {
  return (
    <div aria-hidden className="rounded-[16px] border border-jbj-charcoal/10 bg-jbj-surface p-3.5 shadow-card">
      <div className="flex animate-pulse items-center gap-2.5">
        <div className="h-9 w-9 shrink-0 rounded-full bg-jbj-soft" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3 w-1/2 rounded-full bg-jbj-soft" />
          <div className="h-2.5 w-2/3 rounded-full bg-jbj-soft" />
        </div>
      </div>
      <div className="mt-3 animate-pulse space-y-1.5">
        <div className="h-2.5 w-full rounded-full bg-jbj-soft" />
        <div className="h-2.5 w-4/5 rounded-full bg-jbj-soft" />
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2">
      <dt className="text-[10px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">{label}</dt>
      <dd className="mt-0.5 truncate text-[12.5px] font-semibold text-jbj-charcoal">{value}</dd>
    </div>
  );
}

function MemberDialog({ member, isSelf, onClose }: { member: DirectoryMember | null; isSelf: boolean; onClose: () => void }) {
  return (
    <Dialog open={member !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={member?.fullName ?? ''}
        description={member ? [ROLE_LABELS[member.role], member.branch?.name].filter(Boolean).join(' · ') : undefined}
      >
        {member ? (
          <div className="grid gap-3.5">
            <div className="flex items-center gap-3.5">
              <Avatar initials={member.initials} src={member.avatarUrl} tone={roleTone(member.role)} size="lg" />
              <div className="min-w-0">
                <div className="font-display text-[24px] leading-tight font-semibold">{member.fullName}</div>
                <div className="mt-0.5 text-[12.5px] text-jbj-muted">
                  {member.branch?.name ?? 'No branch yet'}
                  {member.location ? ` · ${member.location}` : ''}
                </div>
                {isSelf ? (
                  <span className="mt-1 inline-block text-[10.5px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">
                    This is you
                  </span>
                ) : null}
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2.5">
              <Detail label="Role" value={ROLE_LABELS[member.role]} />
              <Detail label="Household" value={member.household ?? 'Not shared'} />
              <Detail label="Town" value={member.location ?? 'Not shared'} />
              <Detail label="Member since" value={formatDate(member.joinedAt)} />
            </dl>

            {member.bio ? (
              <div>
                <div className="text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">About</div>
                <p className="mt-1 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-[#3d3f37]">{member.bio}</p>
              </div>
            ) : null}

            <p className="rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2 text-[11.5px] leading-relaxed text-jbj-muted">
              Phone numbers and emails are never shown in the directory. Only each member and the committee can see them.
            </p>
            <div className="flex justify-end">
              <DialogClose asChild>
                <Button variant="secondary" size="sm">
                  Close
                </Button>
              </DialogClose>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export default function Directory() {
  const { user } = useAuth();
  // Arriving from global search with ?q=Name opens the directory already filtered to that name.
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';
  const [query, setQuery] = useState(urlQuery);
  useEffect(() => {
    if (urlQuery) setQuery(urlQuery);
  }, [urlQuery]);
  const debouncedQuery = useDebouncedValue(query);
  const [branchId, setBranchId] = useState('');
  const [selected, setSelected] = useState<DirectoryMember | null>(null);
  const [invited, setInvited] = useState<CreatedInvitation | null>(null);

  const canInvite = canManageMembers(user?.role);
  const canAssignRoles = user?.role === 'SUPER_ADMIN';

  const q = debouncedQuery.trim();
  const isFiltered = q !== '' || branchId !== '';

  const branches = useQuery(branchesQuery);
  const directory = useQuery({
    queryKey: ['directory', q, branchId] as const,
    queryFn: async (): Promise<DirectoryPage> =>
      unwrap(
        await api.GET('/api/members', {
          params: { query: { q: q || undefined, branchId: branchId || undefined } }
        })
      ),
    placeholderData: keepPreviousData
  });

  const members = useMemo(() => directory.data?.members ?? [], [directory.data]);
  const total = directory.data?.total ?? 0;
  const firstLoad = directory.isPending && !directory.data;

  const countLabel = firstLoad
    ? 'Loading members…'
    : `${total} active member${total === 1 ? '' : 's'}${isFiltered ? ' found' : ''} · phone numbers and emails stay private`;

  const clearFilters = () => {
    setQuery('');
    setBranchId('');
  };

  const inviteDialog =
    canInvite && branches.data ? (
      <InviteMemberDialog
        branches={branches.data}
        canAssignRoles={canAssignRoles}
        triggerLabel="Invite a member"
        onCreated={setInvited}
      />
    ) : null;

  return (
    <div>
      <PageHead
        eyebrow="Private to JBJ members"
        title="The family"
        italic="directory"
        sub="Find a cousin, an aunt or a branch. Every name here belongs to a member the committee has approved."
        actions={inviteDialog}
      />

      {invited ? <InvitationLinkCard invitation={invited} onDismiss={() => setInvited(null)} /> : null}

      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <label className="flex h-[34px] w-full max-w-[340px] items-center gap-2 rounded-full border border-jbj-charcoal/10 bg-jbj-surface px-3.5 text-jbj-muted focus-within:ring-2 focus-within:ring-jbj-gold/50">
          <Search className="h-[13px] w-[13px] shrink-0 text-jbj-bronze" strokeWidth={1.7} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, household, town or branch"
            aria-label="Search members"
            className="w-full bg-transparent text-[14px] outline-none placeholder:text-jbj-muted"
          />
        </label>
        <Select
          aria-label="Filter by branch"
          value={branchId}
          onChange={(event) => setBranchId(event.target.value)}
          className="h-[34px] w-auto min-w-[160px] rounded-full bg-jbj-surface py-0 text-[13px] font-semibold"
        >
          <option value="">Every branch</option>
          {branches.data?.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </Select>
        {isFiltered ? (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear
          </Button>
        ) : null}
        {directory.isFetching && !firstLoad ? (
          <span className="ml-auto flex items-center gap-1.5 text-[11.5px] text-jbj-muted" role="status">
            <Spinner className="text-jbj-emerald" /> Updating…
          </span>
        ) : null}
      </div>

      <div className="mb-3 text-[11.5px] text-jbj-muted">{countLabel}</div>

      {directory.isError && !directory.data ? (
        <Card className="p-4">
          <FormAlert>{apiErrorMessage(directory.error, 'We could not load the directory. Try again in a moment.')}</FormAlert>
          <div className="mt-2.5">
            <Button variant="secondary" size="sm" onClick={() => void directory.refetch()}>
              Try again
            </Button>
          </div>
        </Card>
      ) : firstLoad ? (
        <div className="grid gap-2.5 min-[640px]:grid-cols-2 min-[1200px]:grid-cols-3" role="status" aria-label="Loading members">
          {Array.from({ length: 6 }, (_, index) => (
            <SkeletonCard key={index} />
          ))}
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-jbj-bronze/40 bg-jbj-surface/60 px-6 py-12 text-center">
          <Users className="mx-auto h-6 w-6 text-jbj-bronze" strokeWidth={1.5} />
          <div className="mt-2 font-display text-[22px] font-semibold">
            {isFiltered ? 'No family members found' : 'The directory is just getting started'}
          </div>
          <p className="mx-auto mt-1 max-w-[340px] text-[12.5px] leading-relaxed text-jbj-muted">
            {isFiltered
              ? 'Try a different name, town or branch, or clear the search to see everyone.'
              : 'Invited members appear here once the committee approves their account.'}
          </p>
          {isFiltered ? (
            <Button variant="secondary" size="sm" className="mt-3" onClick={clearFilters}>
              Clear search
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="grid gap-2.5 min-[640px]:grid-cols-2 min-[1200px]:grid-cols-3">
            {members.map((member) => {
              const isSelf = member.id === user?.id;
              const isStaff = member.role !== 'MEMBER';
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setSelected(member)}
                  className="flex cursor-pointer flex-col gap-2 rounded-[16px] border border-jbj-charcoal/12 bg-jbj-surface p-3.5 text-left shadow-card transition duration-200 ease-out hover:border-jbj-bronze/40 focus-visible:ring-2 focus-visible:ring-jbj-gold/60 focus-visible:outline-none"
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar initials={member.initials} src={member.avatarUrl} tone={roleTone(member.role)} className="h-[42px] w-[42px] text-[15px]" />
                    <div className="min-w-0 flex-1">
                      <h3 className="flex items-center gap-1.5 truncate text-[14px] leading-tight font-bold">
                        <span className="truncate">{member.fullName}</span>
                        {isSelf ? (
                          <span className="shrink-0 text-[10px] font-extrabold tracking-[0.1em] text-jbj-bronze uppercase">You</span>
                        ) : null}
                      </h3>
                      <div className="mt-0.5 truncate text-[11.5px] text-jbj-muted">
                        {member.branch?.name ?? 'No branch yet'}
                        {member.location ? ` · ${member.location}` : ''}
                      </div>
                    </div>
                  </div>
                  <p className="line-clamp-2 min-h-[36px] text-[12px] leading-relaxed text-jbj-muted">
                    {member.bio || (member.household ? `Household: ${member.household}` : 'No introduction yet.')}
                  </p>
                  <div className="flex items-center justify-between gap-2 border-t border-jbj-charcoal/8 pt-2">
                    {isStaff ? (
                      <Pill tone={member.role === 'SUPER_ADMIN' ? 'gold' : 'green'}>{ROLE_LABELS[member.role]}</Pill>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold tracking-[0.06em] text-jbj-emerald uppercase">
                        <BadgeCheck className="h-3 w-3" strokeWidth={1.8} /> Member
                      </span>
                    )}
                    <span className="text-[12px] font-bold text-jbj-emerald">View profile →</span>
                  </div>
                </button>
              );
            })}
          </div>

          {directory.data?.truncated ? (
            <p className="mt-2.5 text-[11.5px] text-jbj-muted">
              Showing the first {members.length} of {total} members. Search or choose a branch to narrow the list.
            </p>
          ) : null}
        </>
      )}

      <section className="mt-3 flex flex-wrap items-center gap-4 rounded-[20px] border border-jbj-charcoal/12 bg-gradient-to-r from-jbj-surface to-jbj-soft p-4 shadow-card">
        <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-jbj-gold/15 text-jbj-bronze">
          <Users className="h-[18px] w-[18px]" strokeWidth={1.7} />
        </span>
        <div className="min-w-[220px] flex-1">
          <div className="font-display text-[22px] leading-tight font-semibold">Missing someone?</div>
          <div className="mt-0.5 text-[12px] text-jbj-muted">
            {canInvite
              ? 'Invite a family member to join the private directory. Every invitation is reviewed by the committee.'
              : 'Know someone who should be here? Ask a committee member to send them an invitation.'}
          </div>
        </div>
        {canInvite && branches.data ? (
          <InviteMemberDialog
            branches={branches.data}
            canAssignRoles={canAssignRoles}
            triggerLabel="Send an invitation"
            variant="secondary"
            onCreated={setInvited}
          />
        ) : null}
      </section>

      <MemberDialog member={selected} isSelf={selected?.id === user?.id} onClose={() => setSelected(null)} />
    </div>
  );
}
