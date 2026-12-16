import { useState } from 'react';
import { Check, Download, Eye, Settings } from 'lucide-react';
import { Avatar, Button, Card, CardHead, PageHead, Pill } from '../components/ui';
import { memberRequests } from '../data/mock';

const audit = [
  { actor: 'Fatima A.', action: 'approved Iram Khan', time: '10:24' },
  { actor: 'Treasurer', action: 'confirmed £500 donation', time: '09:58' },
  { actor: 'Secretary', action: 'published an announcement', time: '08:15' },
  { actor: 'Admin', action: 'changed event capacity to 220', time: 'Yesterday' }
];

export default function Admin() {
  const [requests, setRequests] = useState(memberRequests);
  const [done, setDone] = useState<string[]>([]);

  const approve = (id: string, name: string) => {
    setRequests((r) => r.filter((x) => x.id !== id));
    setDone((d) => [...d, `${name} approved`]);
  };

  return (
    <div>
      <PageHead
        eyebrow="Committee desk"
        title="Good morning,"
        italic="Fatima"
        sub={`${requests.length} member requests and two reports need your attention today.`}
        actions={
          <>
            <Button variant="secondary" size="sm"><Download className="h-3 w-3" strokeWidth={1.7} /> Export</Button>
            <Button variant="primary" size="sm"><Settings className="h-3 w-3" strokeWidth={1.7} /> Settings</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 min-[900px]:grid-cols-4 mb-3">
        {[
          { k: 'Registered members', v: '128', s: `${requests.length} awaiting approval` },
          { k: 'Given this month', v: '£4,250', s: '18 contributions' },
          { k: 'Zakat fund', v: '£3,450', s: 'Kept separate' },
          { k: 'Open reports', v: '2', s: '1 needs a decision' }
        ].map((s) => (
          <div key={s.k} className="rounded-2xl border border-jbj-charcoal/12 bg-jbj-surface p-3 shadow-card">
            <div className="text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">{s.k}</div>
            <div className="mt-1 font-display text-[27px] leading-none font-semibold">{s.v}</div>
            <div className="mt-0.5 text-[11px] text-jbj-muted">{s.s}</div>
          </div>
        ))}
      </div>

      {done.length > 0 ? (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-jbj-emerald/25 bg-jbj-emerald/5 px-3.5 py-2.5 text-[12.5px] font-semibold text-jbj-emerald" role="status">
          <Check className="h-3.5 w-3.5" strokeWidth={2} /> {done.join(' · ')} — recorded in the audit trail.
        </div>
      ) : null}

      <div className="grid items-start gap-3 min-[900px]:grid-cols-[1.35fr_0.65fr]">
        <Card className="min-w-0 p-4">
          <CardHead title="Member requests" action={<span className="text-[12.5px] font-bold text-jbj-emerald">All members ›</span>} />
          {requests.length === 0 ? (
            <div className="py-8 text-center">
              <div className="font-display text-[21px] font-semibold">All caught up</div>
              <p className="mt-1 text-[12px] text-jbj-muted">No member requests waiting. New invitations will appear here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left">
                <thead>
                  <tr>
                    {['Member', 'Branch', 'Invited by', 'Status', ''].map((h) => (
                      <th key={h} className="border-b border-jbj-charcoal/12 px-2 pb-2 text-[10.5px] font-extrabold tracking-[0.13em] text-jbj-bronze uppercase">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => (
                    <tr key={r.id} className="border-b border-jbj-charcoal/5 last:border-0">
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-2">
                          <Avatar initials={r.initials} tone={r.tone} size="xs" />
                          <div>
                            <b className="block text-[12px]">{r.name}</b>
                            <span className="block text-[10.5px] text-jbj-muted">{r.detail}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-[11.5px]">{r.branch}</td>
                      <td className="px-2 py-2.5 text-[11.5px] text-jbj-muted">{r.invitedBy}</td>
                      <td className="px-2 py-2.5"><Pill tone="gold">Pending</Pill></td>
                      <td className="px-2 py-2.5 text-right">
                        <Button variant="secondary" size="sm" onClick={() => approve(r.id, r.name)}>Approve</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-jbj-charcoal/8 pt-2.5">
            <span className="text-[11.5px] text-jbj-muted">New members are verified by phone before they appear in the directory.</span>
            <Button variant="ghost" size="sm">Approval settings</Button>
          </div>
        </Card>

        <aside className="grid min-w-0 content-start gap-3">
          <Card className="p-4">
            <CardHead title="Needs attention" action={<Pill tone="terracotta">2 open</Pill>} />
            <div className="flex items-start gap-2.5 border-b border-jbj-charcoal/8 py-2">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-jbj-terracotta text-[11.5px] font-bold text-white">!</span>
              <div className="flex-1">
                <div className="text-[12px] font-bold">Reported comment</div>
                <div className="mt-0.5 text-[11px] text-jbj-muted">A member reported a reply on the water project update.</div>
                <div className="mt-1.5 flex gap-1.5">
                  <Button variant="secondary" size="sm"><Eye className="h-3 w-3" strokeWidth={1.7} /> Review</Button>
                  <Button variant="ghost" size="sm" className="border-jbj-gold/40 text-[#8a5318]">Hide</Button>
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5 py-2">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-jbj-gold font-display text-[14px] font-bold text-[#3a2613]">£</span>
              <div className="flex-1">
                <div className="text-[12px] font-bold">Pending donation</div>
                <div className="mt-0.5 text-[11px] text-jbj-muted">£250 project gift awaiting provider confirmation.</div>
                <div className="mt-1.5"><Button variant="secondary" size="sm">View record</Button></div>
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <CardHead title="Audit trail" action={<span className="text-[12.5px] font-bold text-jbj-emerald">View all ›</span>} />
            <div className="text-[11.5px]">
              {audit.map((a) => (
                <div key={a.time + a.action} className="flex items-center justify-between gap-3 border-b border-jbj-charcoal/8 py-1.5 last:border-0">
                  <span><b>{a.actor}</b> {a.action}</span>
                  <span className="shrink-0 text-jbj-muted">{a.time}</span>
                </div>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
