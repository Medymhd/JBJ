# JBJ — Jamnagar Baloch Jammat

**A private, verified home for the family.**

JBJ is the community platform of the Jamnagar Baloch Jammat. It is where members gather, give, decide and keep their records in one place, and where the committee can do its work with clear roles, real money trails and an audit history.

It is not a brochure with a login. It carries identity, money and private family data, so it is built like a small institution: verified at the door, private by default, honest about every shilling, and calm enough to feel like the family's own place.

> One family. One legacy.

---

## Contents

1. [What JBJ is](#what-jbj-is)
2. [Who it is for](#who-it-is-for)
3. [The five pillars](#the-five-pillars)
4. [One product, two surfaces](#one-product-two-surfaces)
5. [What is built today](#what-is-built-today)
6. [Design language](#design-language)
7. [Architecture](#architecture)
8. [Decisions and divergences](#decisions-and-divergences)
9. [Repository layout](#repository-layout)
10. [Getting started](#getting-started)
11. [Roadmap](#roadmap)
12. [Trust, safety and privacy](#trust-safety-and-privacy)
13. [Working agreements](#working-agreements)

---

## What JBJ is

The Jamnagar Baloch Jammat is a scattered family: Mombasa and the coast, Nairobi, the Gulf, the UK and beyond. WhatsApp groups hold the chatter, but they cannot hold the things that matter most — who is a verified member, what the committee has decided, which project still needs funding, who has given what, who needs help, and what happens next.

JBJ gives the family one private place for all of it:

- **Belonging.** Every member is invited, verified and approved before a profile appears.
- **Gathering.** A private feed, notices, polls, a shared calendar and messages that stay in the family.
- **Giving with a destination.** Projects, Sadaqah and Zakat — each gift recorded against one fund, with a receipt. Zakat is a separate fund and can never pay for projects or administration.
- **Records.** An append-only giving ledger, clear committee roles, and an audit trail for every privileged action.

**What JBJ is not:** a public social network, a payment processor, a generic dashboard painted in the family colours, or a small website project. It is a member platform with identity, money, private data, moderation and an administration back office.

**The shape of the work is honest:** a family platform is judged by whether people trust it with the small things — a du'a, a photo, a question, a KES 1,000 gift — not only the big campaigns. The screens earn the first click; the plumbing earns the second year.

---

## Who it is for

| Person | Where | What they need |
|---|---|---|
| **Member** | Mombasa and the coast | Know what is happening, give quickly, RSVP, and find a cousin without asking five people on WhatsApp |
| **Diaspora member** | London, the Gulf, elsewhere | Feel close to home, give in their own currency, follow a project, join a gathering from far away |
| **Committee** | Welfare, events, notices | A clear list of who has joined, who needs help, who has acknowledged a notice, what the family has decided |
| **Treasurer** | Finance | Clean records, receipts, reconciliation and a separate Zakat fund |
| **Super admin** | Platform | Roles, security, recovery and the audit trail |

### Roles and access

| Role | Can see | Can do |
|---|---|---|
| **Member** | Directory, projects, notices, events, own giving, own conversations and notifications | Give by M-Pesa prompt, card or bank transfer (or the manual Paybill/Till path), RSVP, suggest events, post, comment, message, update own profile |
| **Committee** | Everything a member sees, plus approvals, invitations, moderation and governance | Approve members (a different approver is needed for committee, treasurer and super-admin invitations), invite for member, committee or treasurer, publish notices and events, post project updates, moderate content, open and vote on committee role motions |
| **Treasurer** | The giving queue (manual claims and payments flagged for review): giver, fund, amount and references; the daily market-price panel | Confirm or decline manual claims, issue receipts, refresh the automatic FX/metal snapshots and set dated indicative overrides, resolve payments flagged for review — never member approvals or content moderation |
| **Super admin** | Everything a member or the committee sees, plus roles, role-change requests and the audit trail | Invite super admins, change any active member’s role with a written reason (another super admin confirms a demotion when three exist), read the audit trail; finance review belongs to the treasurer |

Least privilege is a rule, not a preference: the person who publishes an announcement does not automatically see the Zakat ledger, and the committee never sees an individual's Zakat detail. Every role sees enough to serve and nothing more. Giving review is the treasurer's alone — the queue, confirm and decline routes refuse every other role, super admin included — and the queue is where a gift's fund and amount are visible. M-Pesa prompt and card gifts confirm themselves from a verified provider result and never enter that queue; anything the automatic channels cannot match or verify (a wrong amount, a second payment, an unexpected payment) is parked for the treasurer alone. That is how "Zakat is visible only to the giver and the treasurer" is enforced in code rather than in the interface.

### The member journey

The first five minutes decide everything. There is no open registration.

1. **Invitation** — a committee member invites by phone or link, choosing the offered role (member, committee or treasurer; a super admin can also invite a super admin). Elevated invitations are approved by a different committee member or super admin than the person who sent them.
2. **Verification** — a one-time code confirms the number; the name is checked against the family list.
3. **Approval** — the committee confirms the person and the offered role takes effect; only then does a profile appear.
4. **Profile** — name, branch, household and photo. Contact details stay private by default.
5. **Belonging** — the member lands on the feed, the directory and the next gathering, not an empty dashboard.
6. **Giving and gathering** — Zakat, Sadaqah or a project; RSVP and reminders; a private message or a comment.
7. **Leadership** — committee, treasurer and admin roles only for the people chosen to carry them.

---

## The five pillars

Every feature has to belong to one of these. If it does not, it is probably scope creep.

| Pillar | What it covers |
|---|---|
| **Community** | Members, households, branches, profiles, verification and the directory |
| **Social** | A private feed, posts, photos, comments, reactions, messages and groups |
| **Engagement** | Announcements, events, RSVP, polls, reminders and notifications |
| **Welfare & finance** | Projects, Zakat, Sadaqah, contributions, receipts, M-Pesa, cards and the ledger |
| **Administration** | Approvals, roles, moderation, finance, audit, analytics and settings |

The rule for every screen: **calm, private, unmistakably JBJ.** If a screen could belong to any generic app, it is not finished.

---

## One product, two surfaces

**Web is the desk.** Deep reading, giving, admin, finance, moderation and reports. It is wide, quiet and deliberate, with a labelled sidebar on desktop and a bottom navigation bar on smaller screens.

**Android is the pocket.** The morning check, the quick gift, the RSVP and the message from a cousin. Five tabs, one clear action per screen, built for one hand.

Until the native Android app ships, the web app installs to the home screen on both iPhone and Android as a PWA: full screen, JBJ icon, and an app shell that still opens when the connection drops. Member data is never cached — every API call goes live to the server.

Both surfaces share one backend, one database and one typed contract. There is no second system to maintain.

### Product map

| Web route | Screen | What it answers |
|---|---|---|
| `/join?invite=…` | **Join** (public) | I have an invitation link: confirm my phone, choose a password, submit my profile for approval |
| `/signin` | **Sign in** (public) | Let me in with my phone and password, or a one-time code |
| `/` | **Home** | What is happening now, the next prayer in Mombasa, the Hijri date, what is coming up on the Islamic calendar, and today's verse and hadith |
| `/community` | **Community** | The private family room: notices, notes, comments and reactions, with a reports inbox for the committee |
| `/directory` | **Directory** | Who is in the family, which branch and household, and a private way to invite someone new |
| `/projects` | **Projects** | What the family is building together and how far along each project is |
| `/projects/:id` | **Project** | What is this, how much is left, what happens to my money? |
| `/events` | **Events** | Family gatherings, committee meetings and Islamic occasions (Jumu'ah, Ramadan, both Eids, Arafah and more) on one Umm al-Qura calendar, with RSVP |
| `/give` | **Give** | Zakat with a clear calculator, Sadaqah causes and project giving — by M-Pesa prompt, card or manual Paybill / Till / bank — in the member's own currency, with a private receipt; the treasurer also sees daily market prices with overrides, manual claims and payments flagged for review here |
| `/messages` | **Messages** | One-to-one private conversations within the family |
| `/notifications` | **Notifications** | Everything the Jammat has shared with you, in one centre |
| `/search` | **Search** | People in the directory, family projects and committee notices — opened from the top bar or with ⌘K / Ctrl K |
| `/profile` | **Profile** | A member's real identity, household, branch, role and privacy |
| `/admin` | **Administration** | The committee's real desk: approvals, invitations, members & roles (including committee motions) and the audit trail |

Three journeys hold the product together:

- **Member:** notice → event → RSVP → reminder.
- **Giving:** fund → amount → M-Pesa prompt, card or Paybill / Till / bank → confirmed by the verified provider result or the treasurer → receipt.
- **Committee:** request → approval → audit.

Everything except `/join` and `/signin` requires an active session; a visitor without one is sent to sign in and returned to the page they asked for.

---

## What is built today

Every screen now runs on real data, and every gift is accounted in Kenyan shillings. A committee member invites someone from the browser, the invited person joins from the link on their phone, the committee approves them, and they sign in. Members own their profile and photo, find one another in the directory, talk in the community feed, follow and fund projects, RSVP to events, give by M-Pesa prompt (Daraja), by card (Stripe hosted Checkout) or by the manual Paybill / Till / bank flow with the treasurer confirming, message each other privately and read their notifications. The automatic channels confirm themselves from a verified provider result through the same ledger path; the manual path is unchanged and always available. Nothing is mock-backed any more: `apps/web/src/data/mock.ts` is deleted, Home's prayer times and qibla are computed in the browser, its Hijri date comes from the Umm al-Qura calendar, and the verse and hadith of the day come from the API's local canon. No screen imports sample or placeholder data.

**Web (`apps/web`)**

- Every route renders and is responsive from 390px to wide desktop.
- **The shared monorepo is live.** pnpm workspaces driven by Turborepo; `@jbj/shared` holds the rules both sides obey (phone normalisation, password policy, roles, Zod form schemas) plus the typed OpenAPI client; `@jbj/ui` holds the JBJ primitives and Radix Dialog / Tabs restyled to JBJ.
- **A real Home (`/`).** Greeting and date from Nairobi time with the Umm al-Qura Hijri date and the day's greeting when there is one ("Jumu'ah Mubarak" on Fridays, "Eid Mubarak!" on both Eids, "Ramadan Mubarak" through Ramadan). The prayer card is computed for Mombasa (Muslim World League: Fajr 18°, Isha 17°, Shafi'i Asr factor 1, UTC+3) and updates every 30 seconds: the next prayer with a live countdown and its row highlighted, all five prayers plus sunrise, and the qibla bearing (0.3° N from Mombasa — the Kaaba is almost due north on the same meridian). Below it, the **Islamic calendar** card shows seasonal reminders ("Ramadan is approaching", "The first ten days of Dhul-Hijjah are approaching"), the next three occasions with countdowns and Hijri dates, and the Umm al-Qura footnote. **Verse of the day** and **Hadith of the day** sit side by side in one full-width card: Arabic (Amiri, right-to-left) and English, references, collection or surah names, "Read in full" for long texts and a plain attribution line; today's payload is cached in `localStorage` (`jbj.daily.v1`) for offline fallback only when its date still matches today.
- **A real Islamic calendar (`/events`).** The month grid converts every day through the Umm al-Qura calendar (not the tabular approximation), marks each day with the Gregorian number and the Hijri day, and shows the Hijri month and year in the heading. Islamic occasions carry a green dot beside family-event gold dots: Islamic New Year, Ashura, Ramadan begins, the last ten nights, Eid al-Fitr, the first ten days of Dhul-Hijjah, Arafah, Eid al-Adha, the days of Tashreeq, and Jumu'ah every Friday. Selecting a day lists its Islamic occasions with a plain description and sources, plus its family events. The page greets the day (Jumu'ah / Eid / Ramadan) and shows a reminder banner in the weeks before Ramadan (45 days) and Dhul-Hijjah (21 days). Every calculated date is labelled "expected" with the note that the Umm al-Qura calendar is used and local moon sighting may differ by a day. Family-event suggestion, publishing, cancellation, RSVP and `.ics` download are unchanged: the calendar opens on the current month in Nairobi time with today selected, any active member can suggest an event which waits as `PROPOSED`, the committee and super admins publish directly or cancel, RSVPs (Going / Maybe / Can't) respect capacity, and "Add to my calendar" downloads a real `.ics` file.
- **Global search (`/search`).** The top-bar field is no longer decorative: type a word and press Enter, or press ⌘K / Ctrl K anywhere to focus it. The search page returns three sections — **People** (server-side directory search on name, household, town or branch, capped at eight, never including yourself), **Projects** (title, category and description on the client from the live project list) and **Notices** (case-insensitive text search on the server, `q` on `/api/community/posts?filter=notices`). Each section has its own loading, empty and error state, the URL carries `?q=` so results can be shared or reloaded, and results link to the directory filtered to that person (`/directory?q=…`), the project page, or the notices tab (`/community?tab=notices`).
- **Real sign-in (`/signin`).** Phone + password or phone + one-time code, built with React Hook Form + Zod and TanStack Query. Pending, rejected and suspended members get a plain explanation instead of a generic failure; the local development code is shown on screen only when the API returns it (never in production).
- **Real invitation flow (`/join?invite=…`).** Invitation preview (name, masked phone, branch, expiry) → phone code → password and profile → "You are on the list" waiting page. Used, withdrawn and expired links each explain themselves. Works on a phone in one column and on desktop in the emerald split layout.
- **Session-aware shell.** Route guard on every member screen; the sidebar, top bar, greeting and profile show the signed-in member's real name, photo (or initials), branch and role. The committee section appears only for committee members and super admins. Sign-out is in the top bar and on the profile.
- **Real committee desk (`/admin`).** Four URL-driven tabs (`?tab=`): Approvals (with the offered role, a plain hint when a different governor must decide, and confirm-before-decline), Invitations (create in a Radix dialog for member, committee or treasurer — super admins also super admin — copy the one-time link; withdraw a pending invitation; the accepted role and whether a second approver is needed are shown), Members & roles (active members with search/role filter; super admin role changes with a reason and confirmation for removing another super admin; committee role motions with live vote counts, 3-day window and automatic application; pending super-admin demotion requests for another super admin to confirm or decline) and the Audit trail for super admins. Totals at the top are live counts, not sample figures.
- **Editable profile with a photo (`/profile`).** "Edit profile" opens a dialog for name, email, household, town or city, branch and a short introduction; validation uses the shared Zod schema and the API saves only the signed-in member's own record. The same dialog uploads, changes or removes a profile photo: the browser centre-crops it to a 512px square JPEG before sending, and the new photo appears at once in the top bar, the sidebar and the profile. Phone number and role stay read-only. Below the profile, a **Sign-in & security** card lets a member set a new password — the recovery path after signing in with a one-time code: tap **Change**, enter and confirm the new password (at least 6 characters, a capital letter and a number), and the card confirms the update. The current session stays signed in and every other open session for the account is signed out.
- **Installable on the phone (PWA).** Web app manifest, 192/512 and maskable icons, a 180px `apple-touch-icon`, iOS standalone meta tags and a service worker. Navigations are network-first with the cached shell as the offline fallback; hashed assets are cached and refreshed quietly; `/api/*` and non-GET requests are never intercepted or cached. Registered only in production builds.
- **Real directory (`/directory`).** Approved members only, alphabetically, with a photo (or initials), branch, town, household and role pill. Search runs on the server across name, household, town and branch, every word having to match; a branch filter narrows it further. Opening a member shows their full introduction, household, town and the date they joined — never a phone number, email or account status. Committee members and super admins can invite someone new from here, and the one-time link card behaves the same as on the committee desk.
- **The community feed v2 (`/community`, decision 37).** A calmer family room built on real data: a compact composer that expands on focus (with Note / Notice for moderators, Poll with 2–6 options, closing in 1 day to 2 weeks, and an optional multiple-answer limit, plus Ask the family for recommendations and a disabled Photo placeholder until the media pipeline lands). Drafts persist locally per member and clear once posted; Ctrl/⌘+Enter posts. Pinned committee notices lead the feed (up to three, most recently pinned first) with an explicit “I’ve read this” toggle and a shared acknowledgement count. Four meaningful reactions — Du‘a, Mashallah, JazakAllah khair, Congratulate — replace the lone heart: one per member per post, tapping your current reaction removes it, tapping another swaps it, and a quiet summary opens the names behind each reaction. Polls are secret ballots: no API response ever carries who chose what, counts stay hidden until you vote, the poll closes or you asked it / moderate the room, votes can be changed until close, and whoever asked can close early (moderators too) or send one reminder to members who have not voted. Recommendations can be marked resolved by their author or a moderator. Comments support one level of replies and `@Full Name` mentions; notifications deep-link to `/community?post=<id>&comment=<id>`, and an opened link shows the shared post under a brief gold ring with the thread expanded and the comment highlighted. Comments removed by their author or a moderator can be undone for five minutes (replies leave and return with their top-level comment). Reactions, acknowledgements, poll votes, comments and new posts update optimistically with rollback, the next page prefetches as you near the end, and a quiet “new posts” pill replaces jumping a reader’s place. The right rail now serves live context — the next published gathering with RSVP, “From the Sunnah”, the directory — while the rules and privacy promise moved into an “About this room” dialog. There is no algorithmic ranking, liking/disliking, stories, streaks or leaderboards; post and comment bodies are server-trimmed with enforced lengths, and removed rows stay soft-deleted.
- **Zakat, project proposals and deep links (decision 38; pricing superseded by decision 40).** The Zakat calculator starts blank (no sample wealth, no pre-filled gift amount). Gold and silver prices come from the server’s scheduled daily snapshots — international spot, 24k equivalent, converted at the effective KES rate; the member never types a metal price (decision 40). The member enters what they own in their display currency, picks **Hanafi** (default, pending the committee's madhhab confirmation) or **Shafi‘i**, and gets a transparent estimate from a pure shared module (`packages/shared/src/zakat.ts`). Hanafi combines gold, silver (including jewelry), cash and trade wealth, deducts debts due now and tests the lower nisab; Shafi‘i assesses gold, silver and cash/trade separately, does not deduct debts (relied-upon view), exempts customary worn jewelry entered by the member and lets cash follow the silver (595 g) or gold (85 g) nisab. Long-term income shares are entered at their zakatable value, trading shares/crypto/resale stock and business goods at market value; a hawl date shows when one lunar year completes; pension, crops and livestock are explicitly out of scope. Project proposals follow the agreed governance: any member suggests; the committee votes by simple majority of all active committee members; the treasurer confirms or declines the budget (public reason); a super admin publishes (creating a live project with its budget lines) or places a hold with a public reason that a two-thirds committee supermajority can override. Nothing hard-deletes proposals or projects, and every transition is audited and notified. The Projects page gains a Proposals view with the suggestion dialog, vote buttons, withdrawal, budget decision, hold/release/override and publish; showcase seed adds three proposals at different stages. Notifications now deep-link to the exact thing: `/events?event=…&date=…`, `/projects/:id?update=…`, `/give?gift=…` for givers and `/give?queue=…` for the treasurer queue; the Events page opens that day and gathering, Project Detail highlights the update, and Give opens the gift sheet or highlights the queue card.
- **The other tabs follow the family-room craft (decision 39).** Home opens with a live **Family pulse** (the next notice to acknowledge with an inline “I’ve read this”, and the poll closing soon), “Coming up” now deep-links the gathering and gives one-tap Going / Maybe / Can’t RSVPs, and the prayer card announces a prayer change to screen readers. Events gets a Calendar ↔ List switch (List is the default below 900px and lives in `?view=list`), agenda sections for Upcoming, Waiting for the committee and Past & cancelled, a Copy link action on the event sheet, URL state for day/gathering (`?date=&event=`), and a lazy in-app reminder (“Tomorrow: …”) once per member, event and day for Going/Maybe RSVPs. Messages sends optimistically with a “Sending…” bubble, rolls back and restores the draft on failure, keeps per-conversation drafts in `sessionStorage`, groups consecutive messages from the same sender within five minutes, marks where unread messages begin and shows a Latest pill when the reader has scrolled up. Notifications gains `limit`/`cursor` paging with “Load older”, day groups, kind filter chips, Unread only, one-tap mark read/unread without leaving the page, Mark all read with Undo (via `POST /api/notifications/:id/unread`) and collapsed project-update batches. Directory syncs search, branch and open profile to `?q=&branch=&member=`, and its member sheet offers Message (opens or creates the direct conversation) and Copy link. Search adds community posts and events, highlights matched words, hands off “See all” to the directory, notices or feed (with `?q=` support in Community), and supports ↑/↓/Enter/Escape with recent searches and launch suggestions. Shared form fields are 16px/44px and shared buttons carry 40–44px targets; Admin’s final Decline asks for confirmation first.
- **Real projects (`/projects`, `/projects/:id`).** The five seeded family projects open from the API with live totals, status filters and progress bars. A project page shows its story, budget lines, timeline, latest updates and how many members have given; "Contribute" carries the project and amount straight into Give. Committee members and super admins can post an update in a dialog, which notifies every other active member.
- **Real giving (`/give`), in the member's own currency.** The books are kept in Kenyan shillings, but each member has a persistent preferred currency: a small selector beside the amount on Give (and shown on Profile) lists KES plus every foreign currency the Jammat offers that Stripe can present — the list is now trimmed to KES, GBP, USD, EUR, AED, SAR, CAD, AUD, ZAR, INR, TZS and UGX (QAR, PKR and NGN were dropped by decision 40). Switching converts what is on the page at the effective rate and saves the choice to the member's profile, so it follows them to every device: project totals and budgets on Home, Projects and Project Detail show in that currency with a quiet "≈" and the rate ("Shown in GBP at KES 190/GBP · budgets and the ledger are kept in KES"); the Zakat calculator, its nisab and the estimate are in that currency; quick amounts follow it (KES 1,000 · 2,500 · 5,000 · 10,000; £10 · 25 · 50 · 100; …). The member picks a fund and amount and then how to pay: **M-Pesa** (a prompt on their registered phone, when Daraja is configured), **Card** (Stripe's hosted page, charged in the member's currency; wallets included, when Stripe is configured) or **Bank transfer** (manual). M-Pesa and bank transfers move shillings only, so selecting one of them while the page is in another currency shows both figures — "M-Pesa is in Kenyan shillings. You will pay KSh 17,505 (≈ £92.13 at KES 190/GBP)" — converts the amount to whole shillings and charges KES. Only channels the server reports as configured are offered — a channel without keys simply does not appear, and Stripe test keys label the flow "Test mode".
- **Daily market prices replace typed rates (decision 40).** A server-side `MarketPricesService` fetches the feeds without keys or member action: gold and silver spot from `goldprice.dev` (keyless spot, USD per troy ounce, 15-minute delayed, Cloudflare; visible attribution link, converted to KES per gram using the effective USD/KES rate) twice a day at about 08:00 and 15:30 EAT, with `gold-api.com` as the fallback feed if the primary is unreachable, and the Central Bank of Kenya’s daily indicative rates through Frankfurter once per business day at about 09:00 EAT for all eleven offered foreign currencies. Each fetch appends `MarketPriceSnapshot` rows (append-only); if Render wakes after a missed slot the first due check fetches once, members never trigger a provider call (the showcase build skips the schedule and shows its seeded snapshots unless the treasurer persona presses Refresh now). The effective rate is the treasurer override when set, else the latest snapshot, else a legacy `ExchangeRate` row; a currency with no effective rate is not offered. Members see source, date and a “Last known” label if a feed is stale (FX 120 hours, metals 36 hours); a provider failure keeps the last snapshot and returns a warning, and a metal move of 20% or more from the previous snapshot is flagged for the treasurer to check. At the top of Give the treasurer gets a **Market prices** card: Refresh now (audited `market_prices.refreshed`), and Set indicative/Edit + Use automatic for each metal and currency with an optional note (audited `market_prices.override_set` / `override_cleared`). The Zakat panel shows the daily gold and silver prices in the page currency with their source line, never an input; if no snapshot exists it says the daily prices are on their way and offers a read-only Retry. Legacy rows stay only as a fallback and the old bulk `PUT /api/giving/rates` is retired. Ledger behaviour is unchanged: KES books, Stripe’s captured conversion preferred, otherwise the effective rate captured when the card attempt began.
- **Treasurer's "Needs attention" card.** Payments the automatic channels flagged `NEEDS_REVIEW` — a card or M-Pesa payment for the wrong amount, a second payment for a gift already confirmed, or a foreign-currency card payment with no rate — appear for the treasurer at the top of Give, newest first (up to 50), with the member, phone, branch, channel, time, fund and destination, the amount the provider reported, the provider reference, the gift's expected amount and its status, and the server's plain-English reason. The card states that nothing in it has touched the ledger and that the treasurer should check Stripe or the M-Pesa statement and then refund or allocate the payment with the member. The list refreshes every 20 seconds; it is hidden when empty and shown only to the treasurer.
- **Sharia copy checked and corrected.** The community page's hadith card now carries the fuller wording of Jami' at-Tirmidhi 3895 ("The best of you is the best to his family, and I am the best of you to my family.") with at-Tirmidhi's grading (hasan gharib sahih) and is headed "From the Sunnah" rather than presented as a daily reminder. On Give, the Sahih Muslim 2588 card reads "Charity does not decrease wealth…" attributed to the Prophet ﷺ; the Zakat panel names the eight categories in Sūrah At-Tawbah 9:60, uses the gold nisab of 87.48 g (20 dinars / 7.5 tola) beside silver's 612.36 g, and states that the calculator is an estimate, not a fatwa, that Zakat is due on wealth held for one lunar year (hawl), that metal prices are estimates and that cases differ. Messages no longer claims a committee can review reported messages (message reporting is not built); it says plainly that messages are private to the two people in the conversation. The Profile giving card no longer speaks of a ledger "once switched on" and links to Give.
- **Automatic M-Pesa prompts (`/give`, Daraja).** "Continue" creates the gift and sends one STK prompt straight to the member's registered number; the sheet shows "Check your phone" with the masked number and waits, polling while it is open. When the payment completes the provider result is verified, the gift confirms itself, the existing gift seal plays and the receipt number appears — nothing to copy. A cancelled, failed or expired prompt shows M-Pesa's own reason with "Send the prompt again" or "Pay via Paybill or Till instead" (the manual flow, on the same gift). "Close" leaves the gift waiting; a late confirmation settles in the background and notifies the member.
- **Automatic card payments (`/give`, Stripe).** "Continue" opens Stripe's hosted Checkout (Visa, Mastercard, Apple Pay and Google Pay; card data never touches JBJ) and returns to `/give?paid=…`. The sheet shows "Confirming your payment…" and confirms from the server — the webhook normally lands before the page does, and opening the gift re-reads the session from Stripe if it has not. An abandoned payment returns with the gift still in history as "Pay by card". With test keys the whole flow is real end to end and the sheet says no card is charged.
- **Manual giving stays exactly as it was.** Paying from the M-Pesa menu or a bank transfer: the sheet shows the published Paybill / Till / bank details (`GIVING_*` environment variables) plus the member's short M-Pesa account number and JBJ reference, and the member enters the payment reference and presses "I have paid". The treasurer sees the claim in a queue at the top of the same screen, matches it against the statement and confirms (receipt number, ledger entry, giver notified) or declines with a reason so the member can resubmit. No fake numbers are ever shown — an empty instruction says so plainly.
- **Giving history** shows each gift's status, reference and receipt and how it was confirmed ("confirmed automatically" for M-Pesa prompt and card, "confirmed by the treasurer" for manual), with a "Pay with M-Pesa" / "Pay by card" / "I have paid" action on anything still awaiting payment. Every member sees only their own gifts; no public totals, amounts or leaderboards exist.
- **Real messages (`/messages`).** One-to-one conversations, private to the two participants. The conversation list updates unread counts and previews from the server; opening a conversation marks it read; sending a message notifies the other person. "New message" searches the live directory and opens or reuses the direct conversation. On phones the list and the thread are separate views with a back button; on desktop the most recent conversation opens automatically.
- **Real notifications (`/notifications`).** One centre for membership, community, projects, events, giving and message notices, with the same unread count that badges the bell in the top bar and the sidebar. Opening a notification marks it read and follows its link to the gift, event, project or conversation it is about; "Mark all read" clears them in one go.
- **Receipt delivery is in-app only for now.** A confirmed gift records `receiptNumber` (`RCPT-<reference>`) and the giver sees and can reopen it on Give; no email provider is wired in the concept, so nothing claims an email was sent. Wiring the receipt email is a small job once an email provider exists.

**API (`apps/api`)**

- NestJS modular monolith on port 4000 with a global `/api` prefix, strict environment validation, Helmet, CORS allowlist, request validation, per-route rate limits and an origin check on state-changing browser requests.
- Swagger UI at `/api/docs` and the OpenAPI document at `/api/docs/openapi.json` (also `.yaml`). `pnpm generate:api` exports that document to `packages/shared/openapi.json` and regenerates the typed client.
- PostgreSQL schema and migrations for branches, invitations, users, sessions, OTP challenges, the audit log, member photos (`UserPhoto`), the community feed (`Post`, `Comment`, `Reaction`, `PostReport`, plus decision 37's `Poll`, `PollOption`, `PollBallot`, `PollSelection` and `PostAcknowledgement`), projects (`Project`, `ProjectBudgetItem`, `ProjectUpdate`), events (`Event`, `EventRsvp`), giving (`Cause`, `Contribution`, `LedgerEntry`, `Payment`, `WebhookEvent`) and messages (`Conversation`, `Message`). One migration seeds five reference projects with budgets and updates, seven Sadaqah causes and the first calendar events so a fresh concept deployment has something true to show; the seed is idempotent and never overwrites edited rows. The next two migrations restate the family in Kenyan shillings (seeded projects get clean KES budgets; any other GBP rows convert at 150) and add the payment-channel tables and columns; a fourth adds the member's `preferredCurrency`, the treasurer's `ExchangeRate` table, and the original/base currency columns on contributions, payments and the ledger. Later migrations add community polls/reactions (`PostAcknowledgement`, `Poll*`, `ReactionType`), project proposals (`ProjectProposal*`), and `20261222000000_market_prices_and_roles` adds `MarketPriceSnapshot`, `MarketPriceOverride`, `RoleMotion`, `RoleMotionVote`, `RoleChangeRequest` and their enums, removes QAR/PKR/NGN rates and resets members who had chosen those currencies to KES.
- **Invite-only membership.** A committee member or super admin creates an invitation; the invited person verifies their phone with a one-time code, sets a password hashed with Argon2id, and waits in `PENDING_APPROVAL`. Only after the committee approves does the account become `ACTIVE`.
- **Sessions in PostgreSQL.** Phone + password or phone + one-time code sign-in issues an opaque session token in an HttpOnly, `SameSite=Lax` cookie (`Secure` in production). Only the SHA-256 hash is stored, in the `Session` table. Logout revokes the session server-side.
- **Roles, invitations and governance.** Four fixed roles: `MEMBER`, `COMMITTEE`, `TREASURER` and `SUPER_ADMIN`, enforced server-side. Committee and super admins can invite for `MEMBER`, `COMMITTEE` or `TREASURER`; only a super admin can invite a `SUPER_ADMIN`. Invitations carry their offered role — the join preview shows it, and the account inherits it in `PENDING_APPROVAL`. An invitation for `COMMITTEE`, `TREASURER` or `SUPER_ADMIN` needs a second approver: the inviter cannot approve or decline it, and a super-admin invitation needs a super admin (another active super admin when one exists; the inviting sole super admin only when no other active super admin exists). A sole active governor can still approve the first bootstrap committee/treasurer invitation; `GET /api/admin/approvals` returns `canDecide` and a plain `decisionHint` per pending member. **Members & roles:** `GET /api/admin/members` lists active members with search and role filters plus the active committee/super-admin counts. Super admin `PATCH /api/admin/users/:id/role` now requires `role` and a 3–280 character `reason`; self-change is refused, the last active super admin cannot be removed, and the change is audited (`member.role_changed` with `reason` and `via`) and notified to the member. Demoting another super admin needs explicit `confirmSuperAdmin: true` when only the actor would remain; with three or more active super admins it creates a `RoleChangeRequest` (`member.role_change_requested`) that another active super admin must confirm or decline (endpoints under `/api/admin/role-change-requests`), audited and notified. **Committee motions:** committee members open 3-day motions (`POST /api/admin/role-motions`) to appoint an active `MEMBER` to `COMMITTEE` (simple majority of all active committee members) or demote an active `COMMITTEE` member to `MEMBER` (two-thirds of active committee members excluding the subject). Committee members vote once per motion (changeable until decided); the subject cannot open or vote on their own demotion; the role changes in the same transaction when the threshold is reached, or the motion closes as `REJECTED` once approvals are mathematically impossible or `EXPIRED` after three days. Every transition is audited (`role_motion.opened`, `role_motion.vote_cast`, `role_motion.applied`, `role_motion.rejected`) and notifications go to the committee and the affected member; super admins still act directly, and committee motions never touch the treasurer or super-admin roles.
- **Audit trail.** Privileged actions write an audit row in the same transaction as the change: invitation created or withdrawn, member approved or rejected, role changed, plus sign-in, sign-out, registration and members' own profile and photo changes.
- **Self-service profile and photo.** `PATCH /api/me` lets a member change their own name, email, household, town, introduction, branch and preferred currency (KES or a currency the market prices currently offer); phone, role and status are rejected as unknown fields. `PUT /api/me/avatar` accepts a JPEG, PNG or WebP data URL up to 1.2 MB decoded, checks the file's bytes rather than its label, and stores one photo per member; `DELETE /api/me/avatar` removes it. Photos are served through `GET /api/members/:id/avatar` to signed-in members only, with a versioned URL so a new upload shows immediately and an old one is never shown from cache. `PUT /api/me/password` lets a signed-in member set a new password for their own account (Argon2id, same policy as registration): the current session stays open, every other open session for the member is revoked in the same transaction, and an `auth.password_changed` audit row records only how many other sessions were signed out — never the password. Because a session is already proof of identity (password or one-time code), no old password is asked for; that is what makes one-time-code sign-in a recovery path for a forgotten password.
- **Private directory.** `GET /api/members` returns active members only, alphabetically, with an optional case-insensitive search across full name, household, town and branch (every word must match one of them), an optional branch filter and a limit. Each entry carries a photo URL, initials, role, branch, household, town, introduction and join date; phone numbers, emails and account status are not part of the response shape at all.
- **Community feed v2, polls, reactions and moderation (decision 37).** `GET /api/community/posts` pages newest-first with pinned notices ahead (`orderBy pinnedAt desc nulls last, createdAt desc, id desc`), keeps cursor pagination, `filter=notices`, text search `q` and `limit`; `GET /api/community/posts/:id` returns one live post for permalinks. `POST /api/community/posts` accepts `body`, `kind` (`NOTE`, `RECOMMENDATION`, `POLL` or `ANNOUNCEMENT`, the last refused to non-moderators) and, for `POLL` only, `poll { options[2–6], allowMultiple, maxSelections?, durationDays 1|3|7|14 }`; a `POLL` without `poll`, `poll` on another kind, duplicate option labels or a bad duration are 400. `POST /api/community/posts/:id/reaction { type }` adds, swaps or removes the member's single reaction (`DUA`, `MASHALLAH`, `JAZAKALLAH`, `CONGRATULATE`; `{}` defaults to `DUA`) and returns `{ reacted, count, myReaction, reactions }` where each tally lists the reactors' names. `POST /api/community/posts/:id/acknowledgement` toggles the viewer's acknowledgement on a notice. `POST /api/community/posts/:id/pin { pinned }` is committee/super-admin only, notices only, and refuses a fourth simultaneously pinned notice with 409. `POST /api/community/posts/:id/resolve { resolved }` is for the recommendation's author or a moderator. `POST /api/community/posts/:id/poll/vote { optionIds }` upserts one ballot per member (`PollBallot` + `PollSelection`), enforces single vs multiple and `maxSelections`, refuses after `closesAt` or an early close with 409, and returns the poll with counts zeroed and `totalVotes: 0` while `resultsVisible` is false — the DTO never includes voter identities. `POST .../poll/close` closes early (author or moderator; audit `community.poll_closed` records only the turnout), and `POST .../poll/remind` lets the author send one notification to active members who have not voted (409 on a second attempt; audit `community.poll_reminded` records the count). `POST /api/community/posts/:id/comments { body, parentId? }` accepts a reply to a visible comment on the same post, normalises it to the top-level thread, and notifies by priority: mentioned active members matched by exact `@Full Name` (longest names claim their text first), then the parent comment's author, then the post's author — one notification per member, linking to `/community?post=<postId>&comment=<commentId>`. `DELETE /api/community/comments/:id` soft-removes a top-level comment's replies with it; `POST /api/community/comments/:id/restore` lets only the member who removed it undo within five minutes while the post is live, restoring replies with the same removal timestamp (audit `community.comment_restored`). Post creation/removal, comment removal/restore, pin/unpin, resolve/reopen, poll close/remind and report filing/resolution write audit rows in the same transaction and never store post or comment text or option wording; reactions, acknowledgements, poll votes and ordinary comments do not write audit rows, and ballot secrecy is kept by never auditing votes. Removing a post settles its open reports as before.
- **Projects and updates.** `GET /api/projects` returns every project with `raisedMinor` derived live from the ledger (a signed sum of entries, never a stored counter) and a contributor count of members holding a positive net entry. `GET /api/projects/:id` adds the budget lines, update history and whether you may post. `POST /api/projects/:id/updates` is limited to committee and super admins, notifies every other active member and writes a `project.update_posted` audit row carrying only the kind and role, not the text.
- **Events and RSVPs.** `GET /api/events` returns the whole calendar with `mine` and `canManage` flags. Any active member may suggest an event (`PROPOSED`) and may cancel their own suggestion; committee and super admin events are created `PUBLISHED`. Publishing and cancelling are committee/super-admin actions, notify members, and audit rows are written only for moderator decisions. RSVPs are accepted only on published events, respect capacity, are idempotent, and moving from Going to Maybe keeps your place.
- **Giving ledger, manual confirmation and treasurer review.** `POST /api/giving/contributions` starts a gift against exactly one fund — Zakat, Sadaqah (a cause) or a project — and the server issues the `JBJ-<hex>` reference and an 8-character `paymentCode` (the short account reference M-Pesa accepts; `AccountReference` is capped at 12 characters). `POST /api/giving/contributions/:id/paid` records the member's payment reference (resubmission allowed after a decline). The queue (`GET /api/giving/queue`) and confirm/decline are treasurer-only. Confirming writes one append-only `LedgerEntry` (never edited or deleted) in the same transaction as the status change, `receiptNumber` (`RCPT-<reference>`) and the giver's notification; declining stores an optional reason and asks the member to try again. Zakat confirm/decline audit metadata deliberately omits fund kind, amount and channel. `GET /api/giving/review` is the treasurer's list of `NEEDS_REVIEW` payments (up to 50, newest first) with provider amount and reference, failure code and reason, and the gift's giver, fund, destination, expected amount and status; like the queue it is `@Roles(Role.TREASURER)` alone. Instructions come from `GET /api/giving/instructions` and return nulls until the committee sets `GIVING_*` variables. A gift's `amountMinor`/`currency` are what the member pays; the ledger's `amountMinor`/`currency` are always KES (the books) and project totals sum that column, with `originalAmountMinor`/`originalCurrency`/`fxRate`/`fxRateSource` beside them. M-Pesa and bank contributions are always KES; card contributions may be in any currency the member may choose (decision 26). Every contribution and ledger entry records the channel that settled it (`MANUAL`, `DARAJA` or `STRIPE`) and the provider's own reference where one exists.
- **Automatic payment channels (Daraja and Stripe) through one confirmation path.** `GET /api/giving/channels` reports which channels are configured (`mpesa: off|sandbox|live`, `card: off|test|live`); manual giving is always available. `POST /api/giving/contributions/:id/payments` starts an attempt on the member's own gift and creates a `Payment` row: `STRIPE` opens a hosted Checkout Session and returns its URL, `DARAJA` sends an STK prompt to the member's registered phone. `GET /api/giving/contributions/:id` returns the gift with its latest attempt and reconciles a pending payment with the provider first. Both channels settle through the same private `settle()` that manual confirmation uses, so status, receipt, ledger entry, audit and notification stay identical. Inbound callbacks live on public, unthrottled routes excluded from the OpenAPI document: `/api/webhooks/stripe` verifies the signature against the raw request body, records the event once and re-reads the session from Stripe before believing it; `/api/webhooks/daraja/stk/:token` matches the per-attempt secret token, treats the callback as a claim and asks Safaricom's STK status query before confirming. Anything that does not match — an amount difference, a second payment for an already-confirmed gift, an unidentifiable payment — is stored as `NEEDS_REVIEW` and notified to the treasurer only; replays are no-ops and the ledger is never credited twice. Stripe test keys run the real flow in test mode; Daraja has `sandbox` and `production` environments. Sandbox/test API base overrides exist for the test suite and local QA and are refused in production.
- **Member currencies and daily market prices.** `GET /api/giving/currencies` returns the books' base (KES), the member's effective preferred currency (their saved one when it is offered, otherwise KES), the supported list and the effective KES rates. `GET /api/market-prices` returns the latest gold/silver price in KES per gram and every offered FX rate in KES per unit, with source, source date, fetch time, stale flag, override note and previous-value/change percentage. The `MarketModule` scheduler fetches the feeds automatically (metals about 08:00 and 15:30 EAT, CBK indicative rates through Frankfurter about 09:00 EAT); `POST /api/market-prices/refresh` (treasurer only) fetches now and returns warnings alongside the prices; `PUT/DELETE /api/market-prices/overrides/:asset` sets or clears a treasurer indicative price (6-decimal validation, optional 200-character note, audited); `GET /api/market-prices/history` lists recent snapshots for the treasurer. A per-currency effective rate resolution is override → latest feed snapshot → legacy `ExchangeRate`; only the twelve currencies in `CURRENCY_CHOICES` are ever considered, so stale rows for retired currencies cannot leak back. No provider keys are required; `MARKET_FX_API_BASE` and `MARKET_METALS_API_BASE` exist only for tests/local QA. `POST /api/giving/contributions` accepts a `currency`: KES for M-Pesa and bank claims, any supported currency for card gifts; the per-currency minimum is KES 100 home and one unit abroad. Stripe Checkout is opened in the gift's currency and the intent carries `contributionId`; on confirmation the ledger value is Stripe's captured balance-transaction conversion when it settles into KES, otherwise the effective rate captured on the payment when the attempt started. `GET /api/projects` keeps returning KES; the web converts for display with the effective rate and marks converted figures with ≈. The old `PUT /api/giving/rates` endpoint is removed.
- **Verse and hadith of the day from a local canon.** `GET /api/daily` returns today's verse and hadith to any signed-in member, the same for everyone, chosen by the Nairobi day number: verse `dayNumber % 6236` (the Qur'an has 6,236 verses) and hadith `dayNumber % 14940` (7,580 from Sahih al-Bukhari, then 7,360 from Sahih Muslim), cached in memory for the day. The content lives in the repository under `apps/api/content/` — `quran.json` (Uthmani script, Hafs; Saheeh International English; 114 surah names; 2.3 MB), `hadith.json` (Arabic and English for both Sahih collections; 23.6 MB) and `sources.json` (upstream URLs, SHA-256 of each raw download, counts and build time) — so no network call is made at runtime and no entry waits for approval. Only the Qur'an and the two Sahih collections are included; the Arabic is the original and the English is labelled a translation of the meaning. `apps/api/scripts/build-content.cjs` rebuilds the three files from raw downloads in `apps/api/.content-sources/` (or `CONTENT_SOURCES_DIR`), stripping only footnote markers from the English; `sources.json` records exactly what was used. The translation is Saheeh International via Quran.com and the hadith text is sunnah.com's numbering mirrored by `fawazahmed0/hadith-api`.
- **Private messages.** `GET /api/messages/conversations` lists your direct conversations newest first with partner, preview and unread count; `POST /api/messages/conversations` finds or creates the one conversation for a pair of members (`directKey` of sorted ids). Non-participants get 404, not 403, so conversations cannot be probed. Sending notifies the partner with a preview capped at 120 characters; `POST .../:id/read` advances `lastReadAt` and unread counts are derived from messages after it. `GET /api/messages/unread` feeds the shell badge.
- **Notifications.** `GET /api/notifications` returns the latest 50 notices with `unreadCount`; single and bulk mark-read are idempotent and only ever touch your own rows. Notices are written alongside the event that causes them, and the ones that matter for money or membership (approval, giving confirmation and decline, project updates, event publish/cancel, new messages) share the transaction: membership approval, notices, comments on your post, project updates, event publish/cancel, giving submitted/confirmed/declined and new messages.
- **Rate limits.** In-process counters by default (one API node). Set `THROTTLE_STORAGE=redis` with `REDIS_URL` and every node shares the same counters through one atomic Redis script; if Redis becomes unreachable, limits fall back to the node's memory with a single warning instead of blocking sign-in.
- **Ports for later work.** SMS goes through one service (the console adapter is local-only); background work goes through a `JobsService` that runs inline by default and switches to a BullMQ queue on Redis when configured.
- **Single-origin hosting.** `SERVE_WEB=true` makes the API serve the built web app from the same origin (SPA fallback for client routes, hashed assets immutable, `/api/*` untouched, missing files still 404). `CONCEPT_AUTH_CODES=true` is a demo-only switch that shows one-time codes on screen and in the log even in production, so the join flow can be demonstrated without an SMS provider. Both are off by default; the Render blueprint wires them up for the hosted demo. Turning concept codes off (as a live instance must) means one-time codes are shown only outside production until a real SMS adapter is added; password sign-in keeps working.
- **Tests.** An end-to-end suite runs against PostgreSQL and covers health and docs, the full invitation-to-approval lifecycle, password and OTP sign-in, logout, role enforcement, origin rejection, audit filters, validation, member profile edits, email conflicts, avatar validation, serving and removal, the directory's visibility rules and privacy, the community feed through to reports, text search (`q`) and moderation, project totals and update permissions, event suggestion/publish/cancel and RSVP rules, the full manual giving flow including treasurer-only review, Zakat privacy and resubmission after decline, direct messages and their 404 boundary, and notifications mark-read. Two payment suites exercise the real Stripe SDK and the real Daraja HTTP calls against local stand-ins: hosted Checkout creation and reuse, signed webhooks, replay, amount mismatch, duplicate payment, expiry, reconciliation on read and Zakat audit privacy for Stripe; STK push fields, callback token and status-query verification, "processing" retries, cancellation reasons, amount mismatch, duplicate receipt, late receipt attachment, reconciliation on read and OAuth token caching for Daraja. A market-price suite drives a local fake Frankfurter/gold-api stand-in through an unauthorised refresh, a treasurer-only refresh for all eleven currencies plus two metals, price arithmetic, snapshot history, feed/override precedence, validation, overrides set and cleared with their audits, partial-feed failure keeping the last snapshot, a 20%-plus metal jump warning, and retired or stale currencies staying out of the selector. A currency suite covers the member's persisted preference, Stripe-filtered supported currencies, KES-only rails (foreign currency refused on M-Pesa and bank claims), per-currency minimums, a GBP card gift recorded in the books at Stripe's captured KES rate, the captured effective-rate fallback when Stripe settles in the charge currency or after an override is set, reconciliation on read, and a feed currency disappearing with an attempt already in flight settling at its captured rate. A membership-governance suite covers committee invitations for every role except super admin, the different-approver rule and its sole-governor bootstrap, approval hints, super-admin role changes with reasons and self-change protection, super-admin demotion confirmation (two admins explicit, three admins via another super admin) and decline, committee motions appointing by simple majority and demoting by two-thirds excluding the subject, self-demotion refusal, duplicate motions, impossible-motion rejection, and their audit rows and notifications. A daily-content suite checks that `/api/daily` answers from the committed local canon with 6,236 verses and more than 14,000 hadiths, Arabic and English, and the same selection for two different members; a treasurer-review suite checks that the flagged payments from the payment tests appear at `/api/giving/review` and that members, committee and super admin get 403; and a password suite checks policy validation, rejection of unknown fields such as another member's id, 401 without a session, the new Argon2id hash replacing the old one, the current session surviving while another session is revoked, and an audit row that never contains the password. A community-v2 suite covers poll validation, secret-ballot visibility for members vs moderators and creators, vote changes, multi-select limits, early close, the one-time reminder and a poll lapsing past `closesAt`; reaction swaps and tallies with names; pinning rules, order across pages and the three-pin cap; acknowledgements; recommendation resolution by author or moderator; replies normalised to one level, `@Full Name` mentions, notification priority with deep links, and notifying only the intended people; the five-minute undo window and replies leaving and returning with a top-level comment; and removed-post edges. A later notifications suite covers cursor paging with `limit`/`nextCursor` (including a missing cursor), mark unread (and the 404 boundary for someone else's notification), gift/queue deep links after a treasurer confirms a fresh Zakat gift, and the one-time “Tomorrow:” reminder for an RSVP'd gathering. Forty-three tests, all passing.

**Not built yet:** live provider credentials (Stripe test/live keys and the Daraja shortcode and passkey are added in the environment; until then those options simply do not appear), a Stripe billing account decision (account country sets the settlement currency), Pesapal for local cards, Paybill-menu C2B auto-matching, refunds and dispute webhooks (flagged payments are listed for the treasurer, but refunding is still done in Stripe or the M-Pesa portal), receipt email delivery, media pipeline (object storage and Sharp variants; profile photos live in PostgreSQL), real SMS delivery (which now blocks switching concept codes off for a live host), treasurer exports, group messages and message reporting, unauthenticated password recovery (forgot-password by email or SMS link — a signed-in member can already set a new password from Profile after one-time-code sign-in), 2FA, Turnstile on auth, rotating mobile refresh tokens, Docker/Caddy/CI, a live payment reconciliation screen beyond the flagged list, and the Android app. None of the above is a silent omission.

---

## Design language

The palette and typography are the family's memory, not a theme. JBJ keeps its emerald, ivory and gold identity and removes the visual noise around it.

### Colour

| Token | Hex | Used for |
|---|---|---|
| Emerald | `#174c3c` | Primary actions, selected states, solid emerald surfaces |
| Deep emerald | `#0f392d` | Sidebar, dark panels, focus depth |
| Forest | `#245b46` | Supporting greens, gradients |
| Ivory | `#f8f1e6` | The page canvas and light text on emerald |
| Surface | `#fffdf8` | Cards and inputs |
| Soft | `#fbf4e8` | Quiet fills, inset fields, highlight cards |
| Sand | `#d9bd91` | Eyebrows and accents on emerald |
| Gold | `#d99b52` | The one bright accent: giving actions, markers, active indicators |
| Terracotta | `#a85d43` | Warnings, reports, attention |
| Bronze | `#947447` | Labels, eyebrow text, thin borders |
| Charcoal | `#252820` | Primary text |
| Muted | `#6c6a5c` | Secondary text and metadata |

Tokens are defined once as Tailwind v4 `@theme` variables in `apps/web/src/index.css` and used as `bg-jbj-*`, `text-jbj-*`, `border-jbj-*`.

### Typography

| Role | Typeface | Notes |
|---|---|---|
| Display | **Cormorant Garamond** (500 / 600 / 700) | Page titles, card headings, figures, italic emphasis |
| Interface | **Manrope** (400 / 500 / 600 / 700) | Body copy, labels, buttons, navigation |
| Arabic | **Amiri** (400 / 700) | Du'a and scripture, with Latin fallback |

All fonts are self-hosted as woff2 in `apps/web/public/fonts` — no third-party font requests at runtime.

**Type scale.** Body is 15px / 1.5. Supporting copy is 14–15px, metadata 11.5–12.5px, uppercase labels 10–10.5px. Nothing is set below 10px. Display sizes run 19–28px for card titles and 36–48px for page titles, tightening leading as size grows.

### Surface and layout

- **Plain ivory canvas.** One soft light wash at the top-left over the ivory base, no pattern, no texture overlay. Emerald surfaces (hero, sidebar, estimate panels) are solid and clean.
- **Cards** are `#fffdf8` with a 1px low-contrast border and a soft two-layer shadow — present enough to lift, quiet enough to disappear.
- **Shell.** A labelled 204px sidebar from 900px upward, with a slim top bar carrying search, Give, notifications and the member avatar. Below 900px the sidebar gives way to a five-tab dock that is the last row of the shell, beneath the scrolling page — content never slides underneath it. Below 900px the top bar is a full-width **fixed** ivory bar (44px on phones, 60px from 640px, plus the top safe-area inset), and the content column reserves exactly that height. That is deliberate: iOS 26/27 home-screen apps draw a system "scroll pocket" blur across the top edge unless WebKit finds an opaque, full-width, fixed bar there with no backdrop blur; an in-flow header stays fuzzy. From 900px up the header returns to normal flow beside the sidebar. The sidebar adapts to window height: under 700px tall its spacing tightens so every link still fits on a 1080p laptop at 150% scale, and on anything shorter the menu scrolls inside the sidebar while the profile row stays pinned at the bottom. There is no manual sidebar collapse.
- **Content column.** Maximum 1180px, centred; the top bar's inner row aligns to the same column so the search field lines up with the page title.
- **Imagery.** Real photography of the coast, the family and the projects carries the warmth; fewer boxes, more room to breathe.
- **Iconography.** Lucide icons at 1.7 stroke, joined by the crossed-tusk JBJ emblem.

### Motion

Motion belongs to the interface, never to the background. The direction is restrained and quick:

- **Timings** live as tokens in `index.css`: `--dur-quick: 120ms`, `--dur-calm: 200ms`, `--dur-settle: 320ms`, and one settle curve (`cubic-bezier(0.22, 0.68, 0.24, 1)`). Spring physics is used only on the modal sheet; nothing else bounces.
- **Press feedback.** Every button and link dips to 0.985 on press and eases back on release.
- **Page rise.** Content rises 6px over 320ms on every route change — the animation is keyed by pathname, so navigating replays it while the sidebar stays still.
- **Navigation.** The active sidebar item carries a thin gold rail; the active bottom tab grows a gold underline and lifts its icon a pixel.
- **Sheets.** The Give review dialog rises 14px and settles from 0.975 scale with a slight overshoot. Step content slides in the direction of travel — forward from the right on Review → Confirmed, back out downward on Done or Back — and the calendar's selected-day panel fades when the date changes.
- **Calendar.** Previous and next month move the grid with a directional slide and fade, and the month header updates with it. Hijri dates come from the Umm al-Qura calendar through `@tabby_ai/hijri-converter`, so the whole year can be browsed without a lookup table and calculated Islamic dates carry the "expected; local moon sighting may differ by a day" note (the old tabular anchor was a day off: 19 December 2026 is 10 Rajab 1448 AH, not 9 Rajab).
- **Count-up (animation 1).** The three home figures and the project spotlight percentage count up from zero over 820ms on mount, ease-out, with the progress bar filling alongside.
- **Gift seal (animation 2).** On a confirmed gift the emerald ring draws itself, the tick follows 250ms behind, and a soft echo ring fades outward.
- **Emblem draw (animation 3).** On the first load of a session the JBJ emblem draws its four strokes in sequence, once. Hidden copies (sidebar on mobile, topbar on desktop) do not spend the draw.
- **Join and sign-in.** The auth pages reuse the page rise and the directional step slide between invitation steps; the "profile received" tick echoes the gift seal's ring. No new motion was invented for them.
- **Reduced motion.** `prefers-reduced-motion: reduce` collapses every animation and transition to an instant state change; the count-up skips straight to its final figures.

All of the above ships in the current web app.

### 3D

There is no decorative 3D, no card tilt, no glassmorphism and no parallax scrolling. The single planned 3D moment comes later: a lazy-loaded diaspora globe built from real branch and country data, loaded only when that section is reached.

### Accessibility

- Keyboard focus is always visible (gold focus ring), semantic landmarks and labelled controls throughout.
- Text contrast is designed to meet WCAG AA; muted text is the lightest tone used for reading copy.
- Touch targets stay comfortable on mobile and the bottom bar respects safe-area insets.
- Reduced-motion support is global.

---

## Architecture

### Principles

1. **One typed monorepo, one API, one database.** Web and Android are two clients of the same system.
2. **One auth authority.** The API decides who you are and what you may do; clients never hold tokens in localStorage.
3. **One ledger.** Every gift is an entry against exactly one fund, traceable end to end.
4. **One typed contract** between web, API and mobile, generated from OpenAPI.
5. **Everything else behind a seam** that can be replaced without a rewrite: payment channels, storage, push and email providers, even the database.

The infrastructure is deliberately boring so the product can be the interesting part.

### System view

```
People
  Web app — Vite + React 19 (the desk, installable PWA)   Android — Expo, later (the pocket)
        │                                             │
        └──────────── HTTPS · typed OpenAPI client · HttpOnly session ────────────┐
                                                                                   ▼
Edge
  Cloudflare — DNS · TLS · WAF · cache · Turnstile on auth
  Caddy — automatic HTTPS · serves the web app · proxies /api
        │
        ▼  one origin
Application
  NestJS API — modular monolith
  Identity · Members · Community · Giving ledger · Messages · Admin
  Guards · RBAC · audit on every privileged action
        │
        ▼  Prisma · BullMQ · Socket.IO adapter
Data and jobs
  PostgreSQL 16 — source of truth: identity, hashed sessions, ledger, FTS
  Redis 7 — shared rate limits at multi-node, queues, socket adapter (not the session store)
  Worker — email, SMS, push, media jobs, reminders
  Media — local Docker volume + Sharp variants (R2 behind the same seam at growth)
        │
        ▼  webhooks, signed and idempotent
Providers
  Daraja (M-Pesa STK prompts) · Stripe (cards, Apple Pay, Google Pay via hosted Checkout)
  Pesapal (later, KES cards) · Daraja C2B (later) · FCM (push) · email · SMS
```

### The settled stack

| Layer | Decision | Why |
|---|---|---|
| **Repo** | pnpm workspaces + Turborepo: `apps/web`, `apps/api`, `packages/shared`, `packages/ui` | One type-safe brain for web, API and later mobile |
| **Web** | Vite + React 19 + TypeScript, React Router, TanStack Query, React Hook Form + Zod; Tailwind CSS v4 | Static, fast, no SSR to maintain |
| **Design** | Tailwind v4 `@theme` JBJ tokens, self-hosted Cormorant Garamond / Manrope / Amiri, Radix Dialog and Tabs restyled to JBJ | Exact palette and type, accessible by default |
| **API** | NestJS modular monolith, OpenAPI → generated typed client, class-validator at the edge, Zod in `packages/shared` | Guards, queues, sockets and payments stay organised as it grows |
| **Data** | PostgreSQL 16 + Prisma (one pinned version; sessions and audit included at v1), Redis 7 for queues and multi-node rate limits, BullMQ, Sharp media variants | Ledger integrity, full-text search and jobs without heroics |
| **Auth** | HttpOnly session cookie with opaque sessions hashed in PostgreSQL (web), rotating refresh token (mobile, later), Argon2id, phone OTP, 2FA for privileged roles, RBAC + audit | One authority. No tokens in localStorage. Redis is not a second home for identity |
| **Money** | Append-only ledger + outbox, channel ports for Daraja / Pesapal / Stripe, and a manual Paybill / Till / bank mode designed in from day one | Every gift traceable; Zakat never mixed with projects |
| **Infra** | Docker Compose + Caddy on one VPS, Cloudflare in front, local media volume → R2 at scale, GHCR deploys, Sentry + uptime, nightly backup + tested restore | Boring ops: automated, recoverable, disposable |

### API modules

The API is a modular monolith: one deployable, six clear domains, each owning its tables and rules.

| Module | Responsibility |
|---|---|
| **Identity** | Invitations, phone OTP, sessions, recovery, roles, 2FA, Turnstile on auth endpoints |
| **Members** | Profiles, households, branches, verification state, privacy per field, directory search |
| **Community** | Private feed, posts, photos, comments, reactions, notices with read receipts, polls, events and RSVP |
| **Giving ledger** | Projects, Zakat, Sadaqah, contributions, receipts, refunds, reconciliation, payment channel ports |
| **Messages** | One-to-one and group conversations, read receipts, reporting, block, push delivery |
| **Admin** | Approvals, moderation queue, finance review, audit trail, settings, analytics |

### Money and the ledger

Money is the most sensitive part of the product, so it is modelled first and decorated last.

- **One fund per gift.** Every contribution is an append-only ledger entry against exactly one fund — a project, Zakat or Sadaqah. Entries are never edited or deleted; corrections are new compensating entries.
- **Zakat stays Zakat.** A separate fund enforced by the ledger, not just the interface. Zakat can never pay for project costs or administration and is never visible to anyone except the giver and the treasurer.
- **Channels behind adapters, one confirmation path.** Every gift is accounted in KES and settled through the same `settle()` transaction whichever door the money came through. A **manual Paybill / Till / bank mode** is a first-class channel: the member pays from their phone or bank, submits the reference with "I have paid", and the treasurer confirms it against the statement. **Daraja** (M-Pesa STK push) and **Stripe** (hosted Checkout: cards, Apple Pay, Google Pay) are built and confirm the same gift themselves once the provider result has been verified — a callback is only ever a trigger; the status query or a re-read of the Stripe session is the proof. Pesapal and Paybill-menu C2B auto-matching remain planned behind the same seam. Confirmation posts the ledger entry and issues the receipt in every case.
- **Signed, idempotent callbacks.** Stripe's webhook is signature-checked against the raw body; Daraja's callback is matched by a per-attempt secret token and then confirmed with Safaricom's status query. Every inbound event is stored once, keyed by provider and event id, so a retried or replayed delivery can never double-credit a fund; anything that does not add up is parked for the treasurer as `NEEDS_REVIEW`.
- **Receipts.** Every confirmed gift produces a numbered receipt (`RCPT-<reference>`); a pending gift is never left in limbo. In the current concept the receipt is shown and re-openable in the app, and the gift history states plainly that email delivery is not connected yet — no provider is wired, so nothing pretends an email was sent.
- **The Zakat calculator** takes cash, bank balances, gold, silver, shares and funds, trading stock, business goods, money owed to the member, and deductible debts under the explicit Hanafi or Shafi‘i rules; nisab and the estimate show the daily metal price, its source and its date (or “last known”) rather than asking the member to type a price.

### Identity and access

- **Invite-only.** No public sign-up form. A committee member invites by phone or link.
- **Phone OTP** confirms the number; the name is checked against the family list; committee approval completes the door.
- **Web sessions** are HttpOnly, `Secure`, `SameSite=Lax` cookies carrying an opaque random token. Only its SHA-256 hash is stored, in PostgreSQL, beside the member it belongs to. No tokens in localStorage, no tokens in URLs. Logout revokes the row; expiry is enforced on every request.
- **Why PostgreSQL and not Redis for v1.** Sessions are identity data: they belong with the member record, inherit the same backups and the same transaction as sign-in and audit, and one datastore is one thing to secure. Redis is for what needs speed or fan-out across nodes — job queues, shared rate-limit counters once there is more than one API node, and the Socket.IO adapter. The architecture page and PDF say the same thing.
- **Mobile sessions** will use a rotating refresh token stored in the platform keystore (later milestone).
- **Passwords** are hashed with Argon2id; privileged roles will be able to enable 2FA.
- **RBAC** is enforced server-side by guards on every route; the client only reflects what the API allows.
- **Audit** records actor, action, target and time for every privileged change — who approved whom, who changed an amount, who published or deleted something.

**In this milestone:** invite-only registration, phone OTP, Argon2id passwords, hashed PostgreSQL sessions, password and OTP sign-in, role changes, member approvals and the audit trail are live in the API — and the join, sign-in, profile and committee desk screens in the web app are wired to them. **Still to come:** self-service recovery, 2FA for privileged roles, rotating refresh tokens for mobile, Turnstile on auth endpoints and a production SMS adapter. Rate limits are in-process on one node by default and share a Redis counter when `THROTTLE_STORAGE=redis`.

### Media

- Uploads are stored outside the web root and served only through the API, so private photos stay private.
- **Concept shortcut today:** profile photos live in PostgreSQL (`UserPhoto`, one row per member; JPEG, PNG or WebP, up to 1.2 MB decoded; the browser downsizes to a 512px square JPEG first) and are served through the API exactly like other uploads. When the media pipeline below lands, this table is replaced without touching the profile screens or DTOs.
- **v1:** a local Docker volume holds originals; Sharp generates display variants; EXIF metadata is stripped from served copies.
- **At growth:** the same storage interface points at Cloudflare R2 — no application rewrite.

### Infrastructure and operations

- **One origin.** Caddy serves the built web app and proxies `/api` to the NestJS container; the browser never crosses origins.
- **Cloudflare** provides DNS, TLS, WAF, caching and Turnstile on auth.
- **Docker Compose** runs the API, worker, PostgreSQL, Redis and media volume, all with health checks.
- **Deploys are a pipeline, not SSH.** Merge → CI builds images → migration gate → switch. Rollback is the previous image tag.
- **Backups look after themselves.** Nightly encrypted backup of database and media volume, stored off-box; restore is drilled quarterly.
- **Monitoring.** Sentry for errors, uptime checks and structured logs alert a human before the family notices.
- **The server is disposable.** Code lives in git, data lives in PostgreSQL and the backed-up media volume; a lost VPS is rebuilt from the runbook.
- **Staging** uses the same Compose file, smaller, with synthetic data.
- **Secrets and logs stay out of git.** No credentials in the bundle or the repository.

### Grows without a rewrite

| Stage | Users | What changes |
|---|---|---|
| **Launch** | ~100 | One VPS, five containers, local media volume + Sharp, PostgreSQL and Redis beside the API |
| **Growth** | ~1,000 | Media moves to R2 behind the same seam; managed PostgreSQL and Redis; a second API node |
| **Scale** | ~10,000 | Load balancer, read replica, dedicated workers, search service — still one codebase |

Every part sits behind a seam that can be swapped without a rewrite: payment channels, storage, push and email providers, and the database itself.

---

## Decisions and divergences

The build follows the architecture documents. Where the implementation deliberately differs, where the documents were corrected, or where something superior was added, it is recorded here and mirrored in the architecture page/PDF. Each item says what the documents said, what ships, and why.

1. **Sessions live in PostgreSQL, not Redis.** The original diagram listed sessions in the Redis box. That was wrong for v1: a session is identity data, so it belongs beside the member record, inherits the same backups and the same transaction as sign-in and its audit row, and leaves one datastore to secure. Sessions are opaque 256-bit tokens; only their SHA-256 hash is stored. Redis is kept for queues, the socket adapter and shared rate-limit counters once there is more than one API node. Both the architecture HTML/PDF and this README now say so.

2. **Shared rate limits are an opt-in Redis mode, and they fail soft.** The single-node default keeps counters in memory (`THROTTLE_STORAGE=memory`), so local development needs no Redis. On more than one API node, set `THROTTLE_STORAGE=redis` with `REDIS_URL`: each request runs one atomic Lua script that increments the counter and applies the block window, so every node sees the same limits. If Redis is unreachable, `RedisThrottlerStorage` falls back to that node's in-memory counters and logs one warning — limits are briefly per-node rather than sign-in failing because a cache went down.

3. **One rulebook in `packages/shared`; class-validator still guards the edge.** Zod lives in `@jbj/shared` (phone normalisation, password policy, roles, labels, and every form schema) and is used directly by the web forms, the API seed and the API DTO constants. The API's HTTP boundary stays on class-validator + `ValidationPipe` with whitelisting, so an unexpected field is rejected before it reaches a handler. The two layers now share the same constants instead of duplicating them.

4. **The API contract is exported and the client is generated from it.** `pnpm generate:api` boots the real Nest application with its global prefix, writes the OpenAPI document to `packages/shared/openapi.json`, regenerates `packages/shared/src/generated/openapi.d.ts` with `openapi-typescript`, and rebuilds the package. The web talks to the API through `openapi-fetch` with those generated types, so a renamed field is a type error at build time.

5. **Workspace packages are dual-built (ESM + CJS).** Nest 12 is ESM-only, the API compiles to CommonJS and relies on Node's `require(esm)`, and Vite/Expo consume ESM. `tsup` builds each package to `dist/index.js`, `dist/index.cjs` and matching `.d.ts` files, with React and Radix kept external. Both the API and the web can therefore `import` or `require` the same package.

6. **Design primitives moved to `packages/ui` and grew Radix Dialog and Tabs.** `Emblem`, `Avatar`, `Pill`, `Button`, `IconButton`, `Card`, `CardHead`, `Progress`, `Eyebrow`, `PageHead`, `Chip`, the form fields (`Field`, `Input`, `PasswordInput`, `Select`, `FormAlert`) and `Dialog` / `Tabs` now live in `packages/ui`; `apps/web/src/components/ui.tsx` simply re-exports them. Radix supplies focus trapping, Escape handling, roving focus and ARIA wiring; the surface, type and motion rules stay JBJ. Tailwind scans the package through `@source` in `index.css`.

7. **`PrismaService` connects lazily.** There is no `onModuleInit` `$connect()`. The app can boot, serve `/api/health` and export its OpenAPI document without a database running; `/api/health` reports PostgreSQL as `up` or `down` and returns 503 when it matters.

8. **The OpenAPI export runs against the compiled app.** Nest 12's packages are ESM, and the API's TypeScript is CommonJS, so `tsx`/`ts-node` scripts importing `@nestjs/core` hit module-resolution errors. `apps/api/scripts/export-openapi.cjs` runs on Node after `tsc` (`dist/`), reuses `buildOpenApiDocument()` from `app.setup.ts`, and needs no database, Redis or open port.

9. **PWA support for iPhone and Android was added before the native app.** The web app now ships `manifest.webmanifest` (standalone display, theme colour, 192/512 and maskable icons rendered from the emblem), a 180px `apple-touch-icon`, iOS standalone meta tags, and a versioned service worker (`public/sw.js`). Navigations are network-first with the cached shell as the offline fallback; hashed assets are served cache-first and refreshed quietly; `/api/*`, other origins and non-GET requests are never intercepted or cached. The worker registers only in production builds so Vite's dev server keeps hot reload. This gives the family a home-screen app on both phone platforms now, with the same API that native Android will use later. The product handbook's mobile page mentions it.

10. **The development OTP hint only appears when the API sends it.** Outside production with the console SMS adapter, the API returns `devCode`; the join and sign-in screens show it in a clearly labelled "Local development only" box. In production the field is absent, the hint is absent, and codes are never logged.

11. **What is deliberately not built in this scope.** The agreed friends-and-family scope is web-only, with manual giving via Paybill / Till / bank details and an "I have paid" reference that the treasurer confirms, and no provider credentials in the repository. The merchant's agreed scope originally excluded live gateways; the Stripe and Daraja channel code has since been added and sits off until credentials are configured (decisions 22, 24, 25). Turnstile, password recovery, 2FA, rotating mobile refresh tokens, media storage, a real SMS adapter, Docker Compose / Caddy / CI, and the Android app are later milestones. Pesapal and Paybill-menu C2B auto-matching remain planned behind the same seam.

12. **A Render path for publishing the concept.** The production architecture is unchanged (Cloudflare + Caddy on an OVH VPS). To put a concept in front of reviewers quickly, the API can also serve the built web app itself (`SERVE_WEB=true`, single-origin mode): hashed `/assets` are immutable, other files revalidate, client routes fall back to `index.html`, and `/api/*` plus missing files keep their proper responses. That keeps the `SameSite=Lax` session cookie first-party on the service's onrender.com URL (`https://jbj-live.onrender.com`; first published as `https://jbj-concept.onrender.com`, decision 34) without a proxy and gives the PWA its HTTPS origin. On Render, `WEB_ORIGIN` is optional: it falls back to the injected `RENDER_EXTERNAL_URL`. Because production hides one-time codes and the console SMS adapter sends nothing, the concept blueprint sets `CONCEPT_AUTH_CODES=true`, which returns codes to the join and sign-in screens (and logs them) even with `NODE_ENV=production`; it is concept-only and must be off before any real member data exists. `render.yaml` encodes the whole setup: one Node web service, migrate-on-boot, no Redis, with the database on Neon's free plan in Frankfurt (Render's free Postgres is deleted after 30 days and its Shell is paid-only, so the concept database lives on Neon — `DATABASE_URL` is a `sync: false` dashboard value, not a blueprint resource).

13. **Members edit their own profile, and photos are stored in PostgreSQL for now.** `PATCH /api/me` owns name, email, household, town, bio and branch; phone, role and status are not accepted there, so self-service cannot touch identity or privileges. Avatar images are centre-cropped and resized to a 512px square JPEG in the browser (a 12 MP phone photo is typically 40–150 KB by then), then posted as a data URL. The API checks the decoded size (1.2 MB cap) and the magic bytes — a file that claims `image/png` but is not one is refused — and stores one `UserPhoto` row per member. Photos are served only through `GET /api/members/:id/avatar` to signed-in members, at a versioned URL (`?v=<updatedAt>`), so uploads appear immediately and nothing sits in the public web root. A JSON body limit of 2 MB on the API exists for these uploads. This is deliberately a concept-friendly stand-in for the hosted media pipeline (object storage + Sharp), which replaces the table later.

14. **The mobile dock is the last row of the app shell, not a fixed overlay.** The shell is a `h-dvh` flex column: top bar, one internally scrolling `<main>`, then the five-tab dock. Content cannot scroll under or show through the dock (it is opaque ivory, with the safe-area inset as its only bottom padding), the dock stays flush with the bottom of the viewport, and the top bar remains put while the page scrolls. Each route change starts at the top of `<main>`. This replaces the earlier fixed bottom bar, which let content slide underneath it on phones. The top bar follows the same rule and goes one step further: below 900px it is a full-width, opaque, **fixed** ivory bar (no `backdrop-filter`), with the content column padded by its height. iOS 26/27 draws a Liquid Glass blur over the top of installed web apps; WebKit hides it only when it can colour-sample an opaque fixed (or sticky) bar at the top centre of the page, so an in-flow header — or one with backdrop blur — stays blurred. The top bar's own computed background colour is what tints the status bar. The sign-in and join pages carry a small opaque fixed strip at the top edge for the same reason.

15. **The community feed is notes, committee notices, comments, hearts and reports — no polls, photos or mock sidebars.** A post is either a `NOTE` anyone active can write or an `ANNOUNCEMENT` only the committee and super admins can write; `POST /api/community/posts` refuses anything above a member's role, and `kind` accepts only those two values. Comments are returned inline with each post (oldest first) so a page of the feed renders without N+1 calls, and one heart per member per post toggles through `POST /api/community/posts/:id/reaction`. Deleting a post or comment is a soft delete (`removedAt`, `removedById`) that disappears from every read at once; authors may remove their own, and moderators may remove anyone's. Reports (`PostReport`) hold one row per member per post — a settled report still marks the post as "Reported" for that member — and only the committee and super admins can list or resolve them (`RESOLVED` or `DISMISSED`; an already-settled report answers 409). Removing a post settles its open reports in the same transaction: a moderator becomes `reviewedById`, while an author removing their own post leaves it null. Audit rows are written for post creation/removal, comment removal, report filing (the reason only, never the note) and report resolution; ordinary comments and reactions skip the audit log so it stays a record of moderation, not chatter. The "Polls" tab and the sample "Here now" / "Next gathering" cards were removed rather than faked; the right rail now carries real guidance and a hadith card with its fuller wording, source and grading (decision 31).

16. **The directory shows members, not contact details.** `GET /api/members` lists only `ACTIVE` members, alphabetically, with full name, initials, photo URL, role, branch, household, town, introduction and join date. Phone numbers, emails and account status are not in the DTO, so no client can leak what the API never sends. Search (`q`, up to 80 characters) splits on whitespace into at most five words; each word must appear case-insensitively in the member's name, household, town or branch name. `branchId` and `limit` (1–200, default 100) narrow the list; the response also carries `total` and `truncated` so the UI can say when more members match than were returned. The "Verified" filter and any "contact via…" claims were dropped because every listed member is already approved and nobody's contact details are exposed here. The invite dialog from the committee desk was extracted to `InviteMemberDialog` and reused on `/directory` for committee members and super admins, so there is one invitation flow, not two.

17. **Giving is manual first, and the ledger is written only when the treasurer confirms.** A contribution starts in `AWAITING_PAYMENT` with a server-generated `JBJ-<hex>` reference; the member pays by M-Pesa Paybill/Till or bank transfer and submits the payment reference ("I have paid"), which moves it to `AWAITING_CONFIRMATION`. Only the treasurer can confirm or decline. Confirmation runs in one transaction: status to `CONFIRMED`, `receiptNumber` = `RCPT-<reference>`, one append-only `LedgerEntry` (+amount, `CONTRIBUTION`), the giver's notification and an audit row. Declining (`DECLINED`, optional reason) writes no ledger entry and reopens the contribution for a corrected reference. Ledger entries are never edited or deleted; corrections will be compensating entries. One gift carries exactly one fund: `ZAKAT`, `SADAQAH` (with a cause) or `PROJECT`; the API refuses mixes and mismatches, and Zakat never pays project costs or administration. Amounts are stored in minor units (cents) in Kenyan shillings — the shared `GIVING_CURRENCY` constant is `KES` (decision 23). The Zakat calculator's nisab prices are static, labelled KES estimates for the concept — a production calculator should take the day's metal price from a configured source.

18. **Only the treasurer can see the giving queue or review a gift, and the queue already reveals the fund.** This is stricter than the role table implies: `GET /api/giving/queue`, confirm and decline are guarded with `@Roles(Role.TREASURER)` alone, so even a super admin receives 403. The reason is the Zakat promise: the queue includes every awaiting-confirmation gift with its fund, giver and amount, and the only way to keep Zakat visible solely to the giver and the treasurer is to keep everyone else out of that screen. Zakat confirm/decline audit rows deliberately omit fund kind and amount. A super admin assigns the treasurer role through Administration. Members see only their own contributions (`/api/giving/contributions/mine`); there is no route that lists totals per member, and no leaderboard or public amount exists in any screen.

19. **Giving instructions are configuration, not sample data.** `GET /api/giving/instructions` returns the Paybill, Till and bank fields from optional `GIVING_PAYBILL`, `GIVING_TILL`, `GIVING_BANK_NAME`, `GIVING_BANK_ACCOUNT_NAME`, `GIVING_BANK_ACCOUNT_NUMBER`, `GIVING_BANK_BRANCH` and `GIVING_BANK_SWIFT` environment variables. Unset values return `null`; the sheet shows each method's real fields when present and says plainly that the committee has not published them yet when absent. No fake paybill, account number or "demo" instruction exists anywhere. The "I have paid" step still works without instructions, so members can give from a statement the treasurer will match.

20. **Projects, events, messages and notifications are real, and deliberately narrow.** *Projects:* raised totals come from the ledger at read time; posting an update is committee/super-admin only and notifies members. *Events:* every active member may suggest one (`PROPOSED`), committee and super admin publish directly, only moderators publish or cancel (a member may withdraw their own suggestion), RSVPs exist only on published events with capacity checks and keep a place when moving Going → Maybe; times are stored in UTC and shown in `Africa/Nairobi`; the calendar's Hijri dates use the Umm al-Qura calendar (decision 28), and calendar files are generated in the browser. *Messages:* one-to-one only for now; a pair has one conversation (`directKey`), non-participants receive 404, unread counts derive from `lastReadAt` and the UI refreshes on a short interval rather than pretending to be real-time. *Notifications:* in-app only (no browser push), latest 50, links only. Screens show loading, empty and error states, and no button pretends to do something the API cannot.

21. **Receipt email is a documented gap, not a fake.** No email provider is wired in the concept. A confirmed gift therefore records its receipt number and shows the receipt in the app with one honest line saying email delivery is not connected yet. Wiring the provider later only needs to send the already-stored receipt details; no schema change is required.

22. **Three payment options, one pipeline: manual, Stripe (card) and Daraja (M-Pesa prompt) — each off until its credentials exist.** The three now sit side by side and all end in the same confirmation (decision 24). Manual Paybill/Till/bank remains the baseline and the fallback; it costs nothing, works for every member and is unchanged. Stripe was built first: hosted Checkout is the quickest channel to prove end to end with test keys, and it serves diaspora cards (Visa, Mastercard, Apple Pay, Google Pay on Stripe's page) without card data touching JBJ. Daraja followed for M-Pesa prompts: most Kenya-based members pay by phone, and STK push removes the reference-matching work from the treasurer. The honest sequencing for the remaining card question is unchanged: Pesapal is still the lighter option for local KES cards if that volume appears, so it can be added later behind the same `payments/` seam; C2B Paybill-menu auto-matching can follow on the Daraja rail. Nothing is switched on by code alone: `GET /api/giving/channels` reports Stripe off unless both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are set (and `sk_test_`/`rk_test_` keys show a Test mode label), and Daraja off unless consumer key, secret, shortcode and passkey are set (`DARAJA_ENV=sandbox` or `production`). Stripe's account country decides the settlement currency (a UK account settles GBP, a Kenyan account KES) — that is an operational choice to make before live keys; the integration charges in KES, as the whole ledger does. Stripe's UK card pricing was around 1.5% + 20p for UK cards, 2.5% + 20p for EEA cards and 3.15% + 20p for international cards, plus roughly 2% where currency conversion applies and a £20 dispute fee (published rates checked December 2026; re-check before contracting). Live webhooks need an always-on HTTPS API: the concept's free Render instance sleeps, so a M-Pesa prompt still recovers through the open sheet's status query, but a real launch should use an always-on instance.

23. **The books are kept in KES; members see and pay in their own currency (decision 26).** The family accounts in Kenyan shillings: M-Pesa only moves KES, the treasurer reconciles against a KES statement and the budgets were written in it. `GIVING_CURRENCY` is `KES`, the ledger's `amountMinor` and `currency` are always KES, and project totals sum that column. A migration restated the seeded projects in clean KES budgets (KES 1.5m community centre, 600k water, 900k madrasa, 1.8m clinic, 1.2m masjid) and converted any other GBP rows at 150. Every gift also records what the giver actually paid (`originalAmountMinor`, `originalCurrency`) and the rate that connected the two (decision 26). The Zakat calculator's metal prices (silver KES 200/g, gold KES 16,500/g) are base figures, labelled estimates, converted for display in the member's currency.

24. **One ledger, one confirmation path, three channels.** A gift (`Contribution`) is the member's intent; a `Payment` is one settlement attempt (Stripe Checkout Session or M-Pesa prompt) with its own status (`PENDING`, `SUCCEEDED`, `FAILED`, `EXPIRED`, `NEEDS_REVIEW`) and provider references; a `WebhookEvent` is an inbound provider callback stored before it is acted on, unique per provider and event. Both automatic channels call the same private `settle()` that manual confirmation calls: status → `CONFIRMED`, `receiptNumber`, one append-only `LedgerEntry` (now carrying `channel` and `providerRef`), audit row and giver notification in one transaction. Manual passes the treasurer as actor; automatic confirmation passes no actor and audit metadata `{ fundKind, channel, automatic: true }` — still nothing for Zakat. An inbound callback is never proof: Stripe's webhook is verified against the raw body's signature and the session is re-read from Stripe; Daraja's callback is matched by a per-attempt secret token and then confirmed with Safaricom's STK status query. Duplicate deliveries are no-ops; a second successful payment for an already-confirmed gift, a mismatched amount or an unidentifiable payment is stored as `NEEDS_REVIEW` and notified to the treasurer, never double-credited. Reconciliation on read closes the loop when a webhook is delayed or missed: opening a gift with a pending payment asks the provider directly. Hosted Checkout is Stripe's own page; the sheet handles the return, confirmation and failures. `Payment` never touches the ledger directly.

25. **Daraja, with the lessons from earlier M-Pesa work built in.** Every Safaricom call has a hard timeout; the OAuth token is cached for its lifetime and refreshed once on a 401. The STK push and the status query share one shortcode and one shortcode type (`DARAJA_STK_TYPE=paybill|till`: `CustomerPayBillOnline` / `CustomerBuyGoodsOnline`) — the mismatch that makes status queries fail on Till numbers. `AccountReference` is the 8-character `paymentCode` (`JBJ` + 5 unambiguous characters), because M-Pesa caps it at 12. Prompts are whole shillings only; cents are refused with a plain message (card and bank still accept them). The callback URL carries a 48-hex-character per-attempt token; callbacks are acknowledged even when ignored (Safaricom does not retry them) and the receipt number comes from the callback, so a gift confirmed from the status query alone (reconciliation on read) has no receipt until the callback arrives, which attaches it to the same payment. "Processing" answers from the status query leave the payment pending; failed and cancelled results end the attempt with M-Pesa's own reason ("You cancelled the M-Pesa prompt on your phone."). Retrying sends a fresh prompt; a double tap within 45 seconds reuses the open prompt. Without Daraja credentials the Give page shows the manual M-Pesa Paybill/Till path instead.

26. **One lens per member: a persisted preferred currency over KES books.** A member's currency is a `preferredCurrency` on their profile (KES by default), changed from the selector beside the amount on Give and remembered across devices; it drives the Give page, the Zakat calculator and its nisab, quick amounts, and every project figure via an "≈" conversion with the rate shown. The currencies on offer are KES plus every currency the treasurer has published a rate for (`ExchangeRate`: KES per one unit, treasurer-only to edit, audited as `giving.rates_updated` with codes only). When Stripe is configured the list is narrowed to presentment currencies Stripe supports for the account (`/v1/account` country → `/v1/country_specs`), cached for half a day; if Stripe cannot be asked the published list stands. Every offered currency has two decimal places so cents mean the same everywhere (no JPY or KWD). **What is charged:** card gifts are charged in the member's currency through Stripe; M-Pesa prompts, Paybill/Till and bank transfers are KES rails, so the API refuses a foreign currency on them, and the Give page converts the amount to whole shillings at the published rate and shows both figures before the member continues. **What the books record:** `settle()` writes the ledger in KES — Stripe's own captured conversion when the balance transaction settles into KES (its `amount` and `exchange_rate`), otherwise the treasurer rate captured on the `Payment` when the card page was opened, so a rate change or withdrawal mid-payment never strands a paid gift. A foreign-currency gift with no rate at all is parked as `NEEDS_REVIEW` rather than guessed. The member's notification and history speak the currency they actually paid ("£45.00 for … is confirmed"); the ledger keeps KES 8,580.00 and the rate. With no rates published and no Stripe keys — the concept as deployed — the selector does not appear and everything is KES, exactly as before. *(Rate management was superseded by decision 40: the offered currencies are the fixed twelve in `CURRENCY_CHOICES`, and the effective rate comes from a treasurer override, the latest daily CBK snapshot via Frankfurter, or a legacy published row, in that order.)*

27. **Prayer times and qibla are computed, not fetched or mocked.** `apps/web/src/lib/prayer.ts` implements the Muslim World League method for Mombasa (4.0435° S, 39.6682° E, UTC+3): Fajr 18°, Isha 17°, Shafi'i Asr factor 1, using solar declination and the equation of time for each Nairobi day. The Home card recomputes on a 30-second clock, highlights the next prayer with a live countdown, rolls over to tomorrow's Fajr after Isha, and shows sunrise and the computed qibla bearing (0.3° N from Mombasa — the old static table's "Qibla 341° NW" was wrong and is gone with `data/mock.ts`). It was checked against AlAdhan's MWL / Shafi'i output for 19 December 2026: Fajr 04:52, Sunrise 06:08, Dhuhr 12:18, Asr 15:45, Maghrib 18:29, Isha 19:40. No prayer API is called at runtime. The calculation is for Mombasa only (EAT, no daylight saving); other towns would need their coordinates and timezone passed in.

28. **Hijri dates use Umm al-Qura and are labelled "expected".** The Home date, the Home Islamic-calendar card and the Events grid all convert through `@tabby_ai/hijri-converter` (Umm al-Qura) in `apps/web/src/lib/hijri.ts`, replacing the hand-written tabular approximation; the tabular formula survives only as a fallback outside the library's supported range. Every calculated Islamic date is marked "expected" and explained: "Expected dates follow the Umm al-Qura calendar; local moon sighting may differ by a day." Verified anchors: 1 Ramadan 1446 = 1 Mar 2025, 1 Shawwal 1446 = 30 Mar 2025, 9 Dhu al-Hijjah 1446 = 5 Jun 2025, 1 Muharram 1447 = 26 Jun 2025, 10 Rajab 1448 = 19 Dec 2026, 1 Ramadan 1448 = 8 Feb 2027, 1 Shawwal 1448 = 9 Mar 2027. The seeded "First day of Ramadan" event on 8 Feb 2027 agrees.

29. **The Islamic calendar knows agreed occasions, greetings and reminders — and stays within Sunni-agreed content.** `apps/web/src/lib/islamic.ts` lists only dates Sunni Muslims agree on, each with its source: Islamic New Year (1 Muharram), Ashura (10 Muharram; Sahih Muslim), Ramadan begins (1 Ramadan), the last ten nights (21 Ramadan; Sahih al-Bukhari), Eid al-Fitr (1 Shawwal), the first ten days of Dhul-Hijjah (Sahih al-Bukhari), Arafah (9 Dhul-Hijjah; Sahih Muslim), Eid al-Adha (10 Dhul-Hijjah), the days of Tashreeq (11–13 Dhul-Hijjah; Sahih Muslim) and Jumu'ah every Friday (fixed by the week, not "expected"). Disputed or cultural commemorations (Isra' and Mi'raj, a fixed date for Laylat al-Qadr, Mid-Sha'ban, etc.) are deliberately not generated; if the committee publishes a family event on such a date it stays an ordinary family event. Greetings: "Jumu'ah Mubarak" on Friday, "Eid Mubarak!" on both Eids, "Ramadan Mubarak" through Ramadan. Seasonal reminders appear only when near: "Ramadan is approaching" up to 45 days before 1 Ramadan, and "The first ten days of Dhul-Hijjah are approaching" up to 21 days before 1 Dhul-Hijjah, with the full expected date.

30. **Verse and hadith of the day come from a local canon, not an external API or an approval queue.** `GET /api/daily` selects deterministic daily entries from committed JSON under `apps/api/content/`: the whole Qur'an (6,236 verses, Uthmani script, Saheeh International) and both Sahih hadith collections (7,580 from Sahih al-Bukhari and 7,360 from Sahih Muslim, Arabic with English). Because the pool is only the Qur'an and the two Sahih collections, every entry is authentic by selection and needs no per-entry approval; the pick changes automatically at midnight Nairobi time (verse `dayNumber % 6236`, hadith `dayNumber % 14940`). Runtime behaves offline with no online calls. The API reads the files once, caches the day's pick in memory, and returns surah/verse references, Arabic, English, translation name and collection/book/number. The web card shows the Arabic original (Amiri, right-to-left) and English side by side, labels the English "a translation of the meaning", cites Saheeh International via Quran.com and Sahih al-Bukhari / Sahih Muslim via sunnah.com, offers "Read in full" for long entries, and caches today's payload in `localStorage` (`jbj.daily.v1`) for offline fallback only when its date matches today. Raw downloads, their URLs and SHA-256 hashes are recorded in `apps/api/content/sources.json`; `apps/api/scripts/build-content.cjs` is the only producer of the JSON, and raw downloads stay out of git under `apps/api/.content-sources/` (or `CONTENT_SOURCES_DIR`). The canonical files (about 26 MB) are committed so the API needs no network at boot or at request time.

31. **A Sharia accuracy audit corrected wording, numbers and claims.** Findings applied: (a) Jami' at-Tirmidhi 3895 was quoted incompletely with a bare "hasan sahih" grading — the Community card now carries "The best of you is the best to his family, and I am the best of you to my family.", notes at-Tirmidhi's grading as "hasan gharib sahih (at-Tirmidhi)" and is headed "From the Sunnah" instead of "Daily reminder"; (b) Sahih Muslim 2588 is "Charity does not decrease wealth…" (the narration continues) and is now attributed to the Prophet ﷺ with the ellipsis; (c) the gold nisab was 85 g — corrected to 87.48 g (20 dinars / 7.5 tola) beside silver's 612.36 g (200 dirhams / 52.5 tola); (d) the Zakat panel now cites Sūrah At-Tawbah 9:60 for the eight categories and adds that the calculator is an estimate, not a fatwa, that Zakat is due on wealth held for one lunar year (hawl), and that the metal prices used are static estimates and cases differ; (e) the Messages footer claimed "the committee can only review a message if it is reported", which was untrue because message reporting does not exist — it now says messages are private to the two people in the conversation; (f) the Profile giving card's "once the ledger is switched on" copy was stale and now points to Give. Static Zakat metal prices and the absence of a scholar's review of the calculator remain documented gaps.

32. **Global search is real, with a small new `q` on the notices endpoint.** The top-bar search field had no behaviour; now Enter navigates to `/search?q=…`, ⌘K / Ctrl K focuses it, and the new `/search` page searches three sources in parallel: people through the existing `GET /api/members?q=…` (limit 8, yourself excluded), projects by matching title, category and description on the client from the live project list, and committee notices through `GET /api/community/posts?q=…&filter=notices&limit=10` — a case-insensitive `contains` over the post body (trimmed, max 80 characters, covered by the e2e suite). There is no full-text index; at family scale `contains` is cheap and avoids a new dependency. People results link to `/directory?q=<name>` (the directory reads `q` from the URL and pre-fills its search), project results to the project page, and notice results to `/community?tab=notices`.

33. **Payments flagged for review have a screen, not just a notification.** `GET /api/giving/review` (treasurer only) lists `NEEDS_REVIEW` payments, newest first, with the failure code and reason, provider reference, the amount the provider reported and the gift's giver, channel, fund, destination, expected amount and status. The treasurer's Give page shows a "Needs attention" card whenever anything is flagged, refreshing every 20 seconds, with the plain statement that nothing in it has touched the ledger and how to resolve it by checking Stripe or the M-Pesa statement and refunding or allocating with the member. Refunding, allocation and statement matching stay human actions outside the app for now; the screen makes the queue visible, and the privacy boundary is the same as the manual queue (members, committee and super admin all receive 403).

34. **The Render host is now named for what it is: `jbj-live`, not `jbj-concept`.** The blueprint and documentation target `https://jbj-live.onrender.com`. Render ties an `onrender.com` subdomain to the service at creation and does not change it on rename (renaming `jbj-concept` only changes the dashboard label), so the move is a fresh Blueprint service named `jbj-live` using the same database: copy `DATABASE_URL`, `AUTH_SECRET` and any provider variables from the old service's Environment tab, delete the old web service (not the database), sync the blueprint, paste the values and deploy. `jbj-prod` was the other free name and remains available if a separate production host is wanted later. The new origin means Stripe/Daraja webhook URLs must be updated, invitation links reissued and members sign in once more; database rows are unchanged. The blueprint deliberately keeps `CONCEPT_AUTH_CODES=true` for now because there is still no SMS provider; a live host must not hold real member data until real SMS is wired and concept codes are off. This is a naming and readiness step, not the full production hardening (always-on paid instance, backups, monitoring, live payment credentials, SMS).

35. **A member who forgot their password signs in with a one-time code, then sets a new one on Profile.** `PUT /api/me/password` takes only `newPassword` (min 6 characters, a letter, an uppercase letter and a number, shared policy), hashes it with Argon2id, and updates the signed-in member's own row — no old password is requested because the session already proves identity by password or one-time code. The same transaction revokes every other open session for that account (the session making the change stays usable) and writes an `auth.password_changed` audit row whose metadata holds only the count of sessions signed out, never password material. Profile's **Sign-in & security** card opens a dialog for the new password and its confirmation, with client-side policy and match checks and server errors shown in place. This closes the recovery loop while concept one-time codes are visible on screen; once a real SMS adapter is wired, the same flow works with a texted code. Self-service recovery for someone who cannot receive a code at all (a forgot-password link by email or SMS) is still open.

36. **The showroom is a separate build on a separate database; production never carries demo data.** Instead of seeding demo people or money into live and wiping it later, the showroom is built by `pnpm build:showcase`: the API compiles `src/showcase.ts` to `dist-showcase/` (the showcase files are excluded from the production `tsconfig.build.json`) and the web builds `dist-showcase/` with Vite mode `showcase` (the `__SHOWCASE__` compile constant lets the normal production bundle drop the preview panel and its chunks entirely). Only the showcase build registers `GET /api/showcase/personas` and `POST /api/showcase/login`: the first lists the four seeded personas (Member Amira Salim, Committee Yusuf Mohamed, Treasurer Halima Abdalla, Super admin Idris Baloch), the second creates a normal session cookie only when `SHOWCASE_MODE=true` and the seeded placeholder phone exists. `SHOWCASE_MODE=true` also forces `GET /api/giving/channels` to `{ mpesa: 'off', card: 'off' }`, giving instructions to nulls, and refuses card/M-Pesa start attempts server-side even if provider keys are present. The showcase web bundle shows a sticky gold banner (“Showcase preview — demo family and demo money; not real records. This data is reset before handover.”) on every signed-in screen and a one-tap **Preview showcase** panel on sign-in; neither exists in the production bundle. `apps/api/scripts/seed-showcase.ts` refuses to run unless both `SHOWCASE_MODE=true` and `SHOWCASE_SEED_CONFIRM=jbj-showcase` are set, truncates every application table and seeds the fictional demo family: 26 users (24 active including the four personas, two pending approval) across eight branches, thirteen market-price snapshots (eleven FX and two metals; previously six exchange-rate rows), five projects (75% / 48% / 76% / 10% / 100% funded from 68 contributions and 65 ledger entries), seven Sadaqah causes, 12 community posts — a pinned committee notice with seven acknowledgements, a secret-ballot poll with thirteen votes and a reply thread, a resolved recommendation, notes, comments, replies, all four reactions and one open report — eight events (published, proposed, cancelled and past) with RSVPs, three conversations, 11 notifications, two pending invitations and an audit trail. The production e2e suite asserts that `/api/showcase/*` returns 404. The showroom runs as a separate Render web service at `https://jbj-showcase.onrender.com` (service `jbj-showcase`, Frankfurt free plan) on its own Neon branch `showcase` in the `JBJ` project, with its own `AUTH_SECRET`, no provider keys, `SERVE_WEB=true` and `WEB_DIST_DIR=apps/web/dist-showcase`; `jbj-live` stays clean and returns 404 for `/api/showcase/*`. Production handover is a fresh provision from the repository plus an approved content pack, not a database wipe; this supersedes the earlier preview-on-live idea.
37. **The community feed becomes a calm, full-featured family room (v2), with polls, four reactions, replies and mentions.** Following the approved preview, the feed was rebuilt with the unchanged JBJ identity (emerald, ivory, gold, Cormorant, Manrope, emblem) and Apple-HIG-aligned craft without Apple's glass: a compact composer that expands on focus and persists per-member drafts in `localStorage` (`jbj:community:draft:<userId>:<feed|notice>`, cleared on success), character counter hidden until the last 200 characters, `Ctrl/⌘+Enter` to post, and chips for Poll, Ask the family (kind `RECOMMENDATION`), Notice (moderators) and a disabled Photo placeholder until the media pipeline exists. `PostKind` gains `POLL` and `RECOMMENDATION`; `Reaction` gains a typed `ReactionType` (`DUA`, `MASHALLAH`, `JAZAKALLAH`, `CONGRATULATE`, default `DUA` for existing rows), one per member per post. Pinned notices (`Post.pinnedAt`, committee/super admins only, notices only, at most three) lead every feed page and the notices tab; members acknowledge reading with `PostAcknowledgement` (toggle, shared count, no ranking). Recommendations carry `resolvedAt`/`resolvedById`, set by the author or a moderator. Polls live in `Poll`/`PollOption`/`PollBallot`/`PollSelection` (2–6 options, single or multiple answers with an optional cap, 1/3/7/14-day close defaulting to 7, early close by the author or a moderator, one reminder by the author to active members who have not voted). The API never carries who voted for what; counts and `totalVotes` are zeroed until `resultsVisible` (voted, closed, author or moderator), voters may change their ballot until close, and vote/ballot data is never audited (only close turnout and reminder count are). Comments gain one level of replies (`parentId` normalised to the top-level thread) and exact `@Full Name` mentions resolved against active members (longest name wins); notifications go to mentioned members, then the parent author, then the post author (one per member, most specific title) with links `/community?post=<id>&comment=<id>`; notice notifications deep-link `/community?post=<id>`. A removed comment can be restored only by the member who removed it, within five minutes, while the post is live; replies removed with a top-level comment return with it. New routes: `GET /posts/:id`, `POST /posts/:id/acknowledgement|pin|resolve|poll/vote|poll/close|poll/remind`, `POST /comments/:id/restore`; `POST /posts/:id/reaction` now takes an optional `{ type }` and returns `{ reacted, count, myReaction, reactions }` (tallies with reactor names). Web: optimistic create/reaction/ack/vote/comment/remove with rollback, undo toast for comment removal, confirm for posts, prefetching the next page, a 60-second “New posts since you arrived” pill instead of jumping, a deep-link focused post with gold ring and highlighted comment, a live rail (next published gathering from `/api/events`, From the Sunnah, directory) and an About this room dialog carrying the rules and privacy promise. No algorithmic ranking, dislikes, stories, streaks or leaderboards. Migration `20261220000000_community_polls_reactions`; showcase seed now includes the pinned notice, acknowledgements, poll with 13 votes, reply thread, resolved recommendation and typed reactions; production build and e2e pass.
38. **Zakat becomes an honest estimate, project proposals get a full governance workflow, and notifications deep-link to the thing.** Zakat: the old static metal prices (KES 200/g silver, KES 16,500/g gold), prefilled sample wealth and 17,500 sample amount, and single "Investments at market value" bucket are gone. `packages/shared/src/zakat.ts` holds the pure calculation: metal prices are supplied by the caller — originally typed by the member, now by the scheduled daily snapshots of decision 40 — and the member chooses Hanafi (default until the committee confirms a madhhab) or Shafi‘i, and enters figures in display currency. Hanafi uses 87.48 g gold / 612.36 g silver, combines gold/silver (including jewelry), cash, receivables, long-term shares at zakatable value, trading shares/crypto/resale stock and business goods at market value, deducts debts due now, and compares net wealth with the lower of the two nisab values; nisab is noted as tested at the start and end of the hawl. Shafi‘i uses 85 g gold / 595 g silver, assesses cash/trade, gold and silver separately (each with its own nisab), does not deduct debts (relied-upon view), exempts customary worn jewelry entered by the member in grams, lets cash/trade follow the silver (default) or gold nisab, and requires wealth to stay above nisab through the hawl. A hawl date shows the approximate completion date (354 days); pension schemes, crops, livestock and company asset breakdowns are named as out of scope and the panel says "estimate, not a fatwa". "Use this estimate" now only appears once real figures produce a payable amount. The committee still needs to confirm the madhhab. Governance: new tables `ProjectProposal`, `ProjectProposalBudgetItem`, `ProjectProposalVote`, `ProjectProposalOverrideVote` and enums `ProposalStatus`, `ProposalVoteChoice`, `ProposalHoldResolution` (migration `20261221000000_project_proposals`). Flow: any active member `POST /api/project-proposals` (title, category, summary, story, target in minor units and 1–12 budget lines whose total may not exceed the target) → `SUBMITTED`; active committee members vote `APPROVE`/`REJECT` (`POST .../votes`, changeable) and a simple majority of all active committee members (`floor(n/2)+1`) moves it to `COMMITTEE_APPROVED` or `REJECTED`; the treasurer confirms (`TREASURER_APPROVED`) or declines with a public reason (`BUDGET_DECLINED`); a super admin publishes (`PUBLISHED`, creating one `FUNDRAISING` project with the budget lines and notifying active members) or places a hold with a required public reason (`HELD`, remembering where it paused). Only a super admin releases a hold (`RELEASED`) or executes publication; committee members can override a hold, needing `max(1, ceil(2n/3))` override votes, after which the previous status is restored and the hold is recorded as `OVERRIDDEN`. The proposer alone may withdraw before publication. No delete route exists for proposals or projects, and published projects keep their `Contribution`/`LedgerEntry` restrictions. Every transition writes an audit row inside its transaction (submitted, voted, committee_approved, rejected, withdrawn, budget_confirmed, budget_declined, held, hold_released, hold_override_voted, hold_overridden, published) and sends role-targeted `PROJECTS` notifications linking `/projects?tab=proposals&proposal=<id>`. The web Projects page adds URL-driven Proposals/Projects tabs and status filters, a Suggest a project dialog (shared `projectProposalSchema`), proposal cards with budget breakdown, vote record, hold record and actions for each role, and inline confirmation for withdrawal; the showcase seed adds a submitted proposal, one awaiting the treasurer and one awaiting publication. Deep links: notification links now carry the target — `/events?event=<id>&date=<YYYY-MM-DD>` (publish and cancel notices; lazy "Tomorrow: <title>" reminders are generated once when `/api/events` is read for members who replied Going/Maybe), `/projects/<id>?update=<updateId>` (project updates), `/give?gift=<contributionId>` (giver confirmation/decline notices) and `/give?queue=<contributionId>` (treasurer "Gift waiting for confirmation"). The receiving screens honour them: Events opens the month/day and the gathering sheet, ProjectDetail scrolls to and briefly highlights the update, Give opens the gift sheet or highlights the queue card and tidies the URL. Craft: shared `Input`/`Select`/`Textarea` fields are 16px (no iOS zoom) and 44px high, shared Buttons have ≥40px (small) / ≥44px (default) targets and IconButtons 40px; Zakat inputs are 16px inside 44px fields; Admin's Decline now asks "Decline <name>? This cannot be undone." before submitting. E2E grows to 40 tests and passes.
39. **Home, Events, Messages, Notifications, Directory and Search receive the P1 Apple-approach craft pass.** Home: a **Family pulse** row appears only when there is something to act on — the next unacknowledged committee notice (inline "I’ve read this" calling the acknowledgement route and updating the cached feed) and the open poll closing soonest ("Vote now" or "See results" deep-linking `/community?post=<id>`); "Coming up" links the gathering to `/events?event=…&date=…` and offers one-tap Going / Maybe / Can’t RSVPs with counts and an inline error; the prayer card has a polite screen-reader announcement when the next prayer changes. Events: `?view=calendar|list` (List is the default below 900px) switches between the month grid and an agenda list grouped into Upcoming, Waiting for the committee and collapsed Past & cancelled; rows and the event sheet open the existing detail dialog, which gains Copy link (`/events?event=…&date=…`); day and event selection live in the URL; `EventsService.list` lazily creates a single `Tomorrow: <title>` notification per member/event/day for Going or Maybe RSVPs (body includes time, venue and reply; link deep-links the event). Messages: sends are optimistic (one in-order mutation scope per device; a temporary bubble shows "Sending…" and the list stays in sync on success); on failure the bubble is removed, the draft restored if empty and an inline alert invites a retry; per-conversation drafts persist in `sessionStorage` (`jbj.messages.drafts.v1`); consecutive messages from the same sender within five minutes are grouped; the first unread incoming message is marked with a "New messages" divider (captured before mark-read clears the count); auto-scroll happens only while the reader is near the bottom, otherwise a "Latest" pill appears; composer is 44px with 15px text. Notifications API: `GET /api/notifications?limit=&cursor=` returns `nextCursor` for older pages (default 50, max 50); `POST /api/notifications/:id/unread` marks an own notification unread. Notifications page: infinite inbox (25 per page) with Load older, day groups, kind filter chips with counts, Unread only, a per-row Mark read/Mark unread button that never navigates, Mark all read with Undo (captures the loaded unread ids and restores them via the unread route), and consecutive project-update notifications for one project collapsed into an expandable "N updates on <project>" row. Directory: `?q=` (debounced), `?branch=` and `?member=` are URL state; opening a card pushes `?member=`, the member sheet gains Message (finds or creates the direct conversation and navigates to `/messages?c=`) and Copy link (`/directory?member=<id>`), and controls are 44px/16px. Search: adds a Community posts section (polls, notes, recommendations; notices stay in their own section) and an Events section (matching title, venue, tag or description), highlights matched words with `<mark>`, links results to exact destinations (`/directory?member=`, `/projects/:id`, `/community?post=`, `/events?event=&date=`), adds See-all handoffs (directory with `q`, notices with `tab=notices&q`, feed with `tab=feed&q`, events list), supports ↑/↓/Enter/Escape over a flat result order with `aria-activedescendant`, and shows recent searches (`localStorage` `jbj.search.recent.v1`) plus launch suggestions on the empty state. Community: Feed and Notices lists accept `?q=` (server `q` passed through, cached per query), show a "Search results for …" bar with Clear search, and empty states explain and offer to clear. E2E: 40 tests pass (new tests cover inbox paging/cursor/unread ownership, gift and queue notification deep links, publish/reminder event deep links, and the one-time tomorrow reminder).
40. **Zakat and display prices become automatic, daily and treasurer-overridable; the currency list is trimmed to twelve.** The group’s original concept was Hanafi-shaped (87.48 g gold / 612.36 g silver, debts deducted, lower nisab, everything combined) but declared no madhhab; adding an explicit Shafi‘i branch remains as decided in 38, and the committee still has to confirm which school the Jammat follows (the panel continues to say it is unconfirmed). Member-typed gold/silver prices are gone. `MarketPricesService` runs server-side with no API keys: gold and silver spot come from `goldprice.dev` (Cloudflare, keyless, 15-minute delayed spot per troy ounce, 10 req/min and 100 req/hour without a key; commercial use with a visible link to goldprice.dev) as the primary feed, with `gold-api.com` as fallback after the production Frankfurt instance timed out reaching gold-api.com; metals are snapshotted twice a day at about 08:00 and 15:30 EAT and converted to KES per gram using the effective USD/KES rate, and the Central Bank of Kenya’s daily indicative rates come through Frankfurter (MIT, no key, CBK provider) once a business day at about 09:00 EAT. If the primary metal feed fails or returns an unreadable price, that metal falls back to gold-api.com with a warning; if both fail, the last snapshot stays in use. The Zakat price panel and the treasurer’s Market prices card carry a visible link to goldprice.dev whenever its data is shown. `MarketPriceSnapshot` is append-only (asset, kind METAL/FX, KES per gram or per unit, provider, sourceDate, fetchedAt); a `MarketPriceOverride` takes precedence until cleared. Effective rate = override → newest snapshot → legacy `ExchangeRate` fallback. Checks run every 5 minutes plus once at boot, with single-flight and a short retry cooldown; members never trigger a provider call. Provider failure keeps the last snapshot and returns a warning; a metal move of 20% or more from the previous snapshot is stored but flagged in the treasurer’s panel. The primary metal feed is `goldprice.dev` (keyless spot, 15-minute delayed, visible link) with `gold-api.com` as fallback. `GET /api/market-prices` exposes source, provider, source date, fetch time, stale flag (metals 36 h, FX 120 h), override note and change percentage. The treasurer’s Give card replaces the old rates editor: Refresh now, Set indicative/Edit and Use automatic per asset; all actions are audited (`market_prices.refreshed`, `override_set`, `override_cleared`). Members see the daily price and provenance line in Zakat, never a price field; if no snapshot exists the estimate waits with a read-only Retry. The legacy bulk `PUT /api/giving/rates` is retired. `CURRENCY_CHOICES` is cut to KES, GBP, USD, EUR, AED, SAR, CAD, AUD, ZAR, INR, TZS and UGX; QAR (Qatari riyal), PKR (Pakistani rupee) and NGN (Nigerian naira) were dropped because the community does not use them. Migration `20261222000000_market_prices_and_roles` deletes their legacy rates and resets any member preference to KES; server code only ever considers the offered twelve even if a stale row remains. Every remaining foreign currency is covered by the CBK provider, so no blended non-CBK FX source is needed. Ledger behaviour is unchanged: KES books, Stripe’s captured conversion when it settles in KES, otherwise the rate snapshot captured when the card attempt began.
41. **Committee and super admins can invite for roles; a second person approves elevated invitations; roles are managed from a Members & roles desk.** Four fixed roles remain (no custom role types). Committee and super admins may invite MEMBER, COMMITTEE or TREASURER; only a super admin may invite SUPER_ADMIN. The join preview now shows the offered role, and the account inherits it when approved. Invitations for COMMITTEE, TREASURER or SUPER_ADMIN need a different approver from the inviter: the inviter cannot approve or decline their own elevated invitation; a super-admin invitation needs a super admin, with another active super admin deciding when one exists and the inviting sole super admin confirming only when none other exists. Bootstrap: if the inviter is the only active committee/super-admin governor, they may approve the first elevated invitation. `GET /api/admin/approvals` returns `PendingApprovalDto` with `invitedById`, `canDecide` and `decisionHint`; approvals and rejections use the same rule. `GET /api/admin/members` lists active members with search and role filters plus active counts. Super admins change any other active member’s role via `PATCH /api/admin/users/:id/role` with a required 3–280 character `reason`; self-change and removing the last active super admin are refused, pending members cannot be role-changed, and every change is audited as `member.role_changed` with `from`, `to`, `reason` and `via`, and notified to the member. Demoting another super admin applies directly only with explicit `confirmSuperAdmin: true` when two active super admins remain; with three or more, a `RoleChangeRequest` is created (`member.role_change_requested`) and another active super admin confirms or declines via `/api/admin/role-change-requests/:id/confirm|decline`, audited and notified. The Admin page has a fourth URL-driven tab, Members & roles (`/admin?tab=roles`), with the active member list, role change dialog, pending confirmation banner and motions; the invitation dialog lets committee members choose MEMBER/COMMITTEE/TREASURER and explains that elevated invitations need a second approver. Treasurer still cannot use the member desk.
42. **Committee role motions govern the committee’s own composition with fixed thresholds and automatic application.** `RoleMotion`/`RoleMotionVote` back three-day motions opened by active committee members only: `APPOINT_COMMITTEE` targets an active MEMBER and needs a simple majority of all active committee members (`floor(n/2)+1`); `DEMOTE_COMMITTEE` targets an active COMMITTEE member and needs two-thirds of the other active committee members (`max(1, ceil(2·eligible/3))`), with the subject excluded and unable to vote or open their own demotion. Only one open motion per member is allowed. Eligible committee members may cast or change one APPROVE/REJECT vote while the motion is open; the role changes in the same transaction that reaches the required approvals (`role` updated, `member.role_changed` audited with `via: 'committee_motion'` and the motion id, target notified). A rejection that makes approval mathematically impossible closes the motion as REJECTED immediately, and a motion still open after three days closes as EXPIRED on the next read/vote. All openings, votes, applications and rejections are audited (`role_motion.*`), notifications go to eligible committee members, the opener and the affected member, and neither treasurer nor super admin roles can be changed by a committee motion — super admins still change roles directly. The Members & roles tab shows motion cards with live counts, progress, votes and Approve/Reject buttons, and committee members can open an appointment or demotion form with a reasoned target picker. Showcase seed truncates the new tables and seeds thirteen market-price snapshots instead of legacy rates. E2E now has 43 tests, all passing (market prices with a local fake provider feed, trimmed currencies and overrides; invitations/roles/governance/motions).

---

## Repository layout

```
jbj-platform/
├─ apps/
│  ├─ web/                  Vite + React 19 + TypeScript web application (installable PWA)
│  │  ├─ public/            Self-hosted fonts (woff2), imagery, favicon, manifest.webmanifest,
│  │  │                     sw.js, icons/ (192, 512, maskable, apple-touch-icon 180)
│  │  ├─ src/
│  │  │  ├─ components/     Layout (sidebar, topbar, bottom nav), AuthLayout, RequireAuth,
│  │  │  │                  PageLoading, ui.tsx (re-exports @jbj/ui)
│  │  │  ├─ lib/            api (typed client), auth (session context), format, motion, types,
│  │  │  │                  currencies, hijri (Umm al-Qura), prayer (computed times and qibla),
│  │  │  │                  islamic (occasions, greetings, reminders)
│  │  │  ├─ pages/          One component per route, incl. Join.tsx, SignIn.tsx and Search.tsx; all on real data
│  │  │  ├─ App.tsx         Route table: public /join and /signin, guarded member shell
│  │  │  ├─ main.tsx        QueryClient, AuthProvider, service worker registration
│  │  │  └─ index.css       Tailwind v4, @source for packages/ui, @theme JBJ tokens, base surface
│  │  ├─ index.html         iOS / PWA meta tags and manifest link
│  │  └─ vite.config.ts     /api proxy to 127.0.0.1:4000 for dev and preview
│  └─ api/                  NestJS modular monolith (TypeScript strict, CommonJS build)
│     ├─ prisma/
│     │  ├─ schema.prisma   Identity, branches, invitations, sessions, OTP, audit
│     │  ├─ migrations/     Initial migration SQL
│     │  └─ seed.ts         Branches + optional first super admin from env
│     ├─ content/           Local read-only canon for GET /api/daily: quran.json, hadith.json, sources.json (committed)
│     ├─ scripts/
│     │  ├─ build-content.cjs   Rebuilds content/*.json from raw downloads (.content-sources/, git-ignored)
│     │  └─ export-openapi.cjs  Writes packages/shared/openapi.json from the compiled app
│     ├─ src/
│     │  ├─ admin/          Invitations, approvals, roles, audit endpoints
│     │  ├─ audit/          Append-only audit writer
│     │  ├─ auth/           Registration, OTP, login, sessions, guards, password hashing
│     │  ├─ common/         Decorators, request types, phone normalisation, origin guard,
│     │  │                  throttler/ (optional Redis-backed rate-limit storage)
│     │  ├─ config/         Zod environment schema
│     │  ├─ daily/          Verse and hadith of the day from the local canon (/api/daily)
│     │  ├─ events/         Calendar, suggestions, publish/cancel and RSVPs
│     │  ├─ giving/         Causes, instructions, contributions, treasurer queue, ledger, Stripe/Daraja settlement,
│     │  │                  and the public webhook controller (giving-webhooks.controller.ts)
│     │  ├─ health/         /api/health readiness report
│     │  ├─ jobs/           Queue port: inline or BullMQ on Redis
│     │  ├─ members/        Profile shape, directory, branches and avatar mapper
│     │  ├─ messages/       One-to-one conversations, read state and unread counts
│     │  ├─ notifications/  In-app notification centre and writer
│     │  ├─ payments/       StripeGateway and DarajaGateway: the only code that talks to providers
│     │  ├─ prisma/         PrismaService lifecycle (lazy connection)
│     │  ├─ projects/       Project list/detail with ledger-derived totals, updates
│     │  ├─ sms/            SMS port; console adapter for local development
│     │  ├─ app.module.ts   Modules, throttler storage choice and global guard order
│     │  ├─ app.setup.ts    Shared HTTP, CORS, validation and Swagger setup
│     │  └─ main.ts         Bootstrap
│     ├─ test/app.e2e.ts    End-to-end suite (Node test runner + Supertest)
│     ├─ .env.example       Local environment template — copy to .env
│     ├─ tsconfig*.json
│     └─ package.json
├─ packages/
│  ├─ shared/               @jbj/shared — the rules and the contract
│  │  ├─ openapi.json       Exported OpenAPI document (generated by `pnpm generate:api`)
│  │  ├─ src/
│  │  │  ├─ generated/openapi.d.ts  Typed paths from openapi-typescript
│  │  │  ├─ client.ts       Typed openapi-fetch client + error helpers
│  │  │  ├─ phone.ts        E.164 normalisation, masking, pretty printing, Zod schema
│  │  │  ├─ password.ts     Password policy shared by forms, API and seed
│  │  │  ├─ roles.ts        Roles, labels, `canManageMembers`
│  │  │  ├─ schemas.ts      Zod schemas for join, sign-in and invitation forms
│  │  │  ├─ projects.ts     Project statuses, labels, update form schema
│  │  │  ├─ events.ts       Event/RSVP enums, labels, suggestion schema
│  │  │  ├─ giving.ts       Fund kinds, statuses, methods, gift/paid/decline schemas
│  │  │  ├─ messages.ts     Message limits and body schema
│  │  │  └─ index.ts
│  │  ├─ tsup.config.ts     Dual ESM + CJS build with declarations
│  │  └─ package.json
│  └─ ui/                   @jbj/ui — JBJ primitives and restyled Radix Dialog / Tabs
│     ├─ src/               cn, primitives, form, dialog, tabs, index
│     ├─ tsup.config.ts
│     └─ package.json
├─ qa/                      Local QA evidence and screenshots — git-ignored
├─ .gitignore
├─ package.json             Root scripts (Turborepo for dev/build/typecheck)
├─ pnpm-workspace.yaml
├─ pnpm-lock.yaml
├─ turbo.json               Task graph: build, typecheck, dev, generate:types
├─ render.yaml              Render Blueprint: jbj-live web service (database on Neon)
└─ README.md
```

Planned as the build progresses:

```
apps/
  mobile/                   Expo Android app (later) — consumes @jbj/shared and the same API
```

---

## Getting started

### Requirements

- **Node.js 22.12 or newer** (NestJS 12 and the OpenAPI package require it)
- **Corepack** (ships with Node) — pnpm 10.17.1 is pinned in `package.json`, so no global pnpm install is needed. Run `corepack enable pnpm` once so `pnpm` is on your PATH: Turborepo launches each workspace's scripts with it. If `corepack pnpm` fails with `Cannot find matching keyid`, your Node ships an older Corepack that cannot verify current pnpm signatures — run `npm install -g pnpm@10.17.1` and use `pnpm` directly (or move to a current Node release)
- **PostgreSQL 16** for the API — a local server or the `postgres:16-alpine` Docker image
- **Redis 7** only when `JOBS_DRIVER=bullmq` or `THROTTLE_STORAGE=redis`; the defaults (inline jobs, in-process rate limits) need no Redis

### Run the web app

```bash
corepack pnpm install
corepack pnpm dev:web                      # build @jbj/shared and @jbj/ui, then Vite on http://127.0.0.1:5173
```

The web app calls the API on its own origin at `/api`. Vite proxies `/api` to `http://127.0.0.1:4000` in both dev and preview, so the API and PostgreSQL must be running for every screen — sign-in, join, profile, the committee desk, projects, events, giving, messages and notifications all read and write live data.

### Build and preview the web app

```bash
corepack pnpm build:web                    # build the workspace packages, type-check, then build to apps/web/dist
corepack pnpm preview:web                  # serve the build at http://127.0.0.1:4173 (also proxies /api)
corepack pnpm typecheck:web                # TypeScript only
```

The dev and preview servers bind to `127.0.0.1`. The dev server uses plain HTTP on localhost, which the browser treats as a secure context, so the production bundle's service worker is registered on the preview origin too.

### Walk the whole flow in a browser

With PostgreSQL, the API (port 4000) and the web app (dev on 5173 or preview on 4173) running:

1. Open `http://127.0.0.1:5173` or `http://127.0.0.1:4173`. You are redirected to `/signin`.
2. Sign in as the seeded super admin with the phone number and password you used for `db:seed` (local formats such as `0712345678` are accepted).
3. Open **Administration** in the sidebar, choose **Invitations**, and select **Invite someone**. Pick the offered role and branch; the dialog returns a `/join?invite=…` link once; copy it.
4. Open the link in a private window (or another browser) — it is a different person, so use a separate session. Confirm the invitation, select **Send my code**, enter the 6-digit code shown in the demo hint (or printed in the API console), fill in the password and profile, and submit.
5. That person is now `PENDING_APPROVAL`. Try signing in as them: the API answers with the "waiting for committee approval" message in a calm info panel.
6. Back in the admin session, open **Approvals** and approve them. They can now sign in and land on Home with their own name and initials; their profile shows their real details, and **Administration** is not in their sidebar.
7. Sign in with a one-time code instead of a password from the **One-time code** tab — the same member lands in the same shell.

### Install JBJ on a phone (PWA)

Build and preview (or deploy), then open the site in Safari on iPhone or Chrome on Android:

- **iPhone / iPad (Safari):** Share → **Add to Home Screen**. JBJ opens full screen with the emerald status bar and the JBJ icon, with no browser chrome.
- **Android (Chrome):** menu → **Install app** / **Add to Home screen**.

What ships for this: `public/manifest.webmanifest` (standalone display, theme colour `#0f392d`, 192/512 icons plus maskable variants), `public/icons/apple-touch-icon.png` (180px), the iOS standalone meta tags in `index.html`, and `public/sw.js`. The service worker keeps the app shell available offline: navigations go to the network first and fall back to the cached shell; hashed assets are served from cache and refreshed in the background; `/api/*`, cross-origin requests and non-GET requests are never intercepted and never cached, so member data, sessions and money always come live from the server. It registers only in production builds, so `vite dev` keeps hot reload. Bump the `VERSION` constant in `sw.js` when the shell strategy itself changes; hashed asset names handle normal deploys.

### Publish on Render (jbj-live)

`render.yaml` at the repository root is the Render Blueprint for JBJ's hosted web service, `jbj-live` (`https://jbj-live.onrender.com`): one Node web service whose API also serves the built web app from the same origin (`SERVE_WEB=true`), with PostgreSQL on Neon in Frankfurt. Nothing else is needed — no Redis, no separate web host, no reverse proxy. The service was first published as `jbj-concept`; it is no longer a concept, so the blueprint now targets `jbj-live` (`jbj-prod` was the other free name considered; `jbj-live` reads better to members).

1. Push this repository to GitHub (it already tracks `origin/main`).
2. In Neon, create a project called `jbj-live` in **AWS Europe Central 1 (Frankfurt)** — or keep the existing `jbj-concept` project and rename it; the connection string does not change — and copy its **direct** connection string (the host without `-pooler`, ending in `sslmode=require`). Run migrations and seed the first super admin from your own machine while you are there:

   ```bash
   cd jbj-platform
   export DATABASE_URL='postgresql://...neon.tech/neondb?sslmode=require'   # PowerShell: $env:DATABASE_URL = '...'
   corepack pnpm db:migrate
   SEED_ADMIN_PHONE=+254712345678 SEED_ADMIN_PASSWORD='Use-a-passphrase-1' SEED_ADMIN_NAME='Your Name' \
     corepack pnpm --filter @jbj/api db:seed
   ```

   Neon is reachable over TLS from anywhere, so no Render Shell is involved. The app runs migrations again on every boot and the seed is idempotent, so running either twice is harmless. Never commit the connection string.
3. In Render: **New → Blueprint**, pick the repository and the `main` branch, and apply. Render creates the `jbj-live` web service (at `https://jbj-live.onrender.com`), generates `AUTH_SECRET`, and asks for `DATABASE_URL` (marked `sync: false` in the blueprint) — paste the Neon direct connection string there. Do not set up a Render database.
4. Open `https://jbj-live.onrender.com/signin` (the bare origin lands there too once the app loads), sign in, and walk the flow: invite someone from **Administration → Invitations**, open the link on a phone, and complete the join. Because no SMS provider is wired yet, the blueprint still runs with `CONCEPT_AUTH_CODES=true` in the meantime, so the one-time code is shown on screen.

**The `jbj-concept` URL cannot be renamed.** Render fixes a web service's `onrender.com` subdomain when the service is created; changing **Settings → Name** only changes the display name in the dashboard, not the URL. To actually move to `https://jbj-live.onrender.com`, a fresh service has to be created while the `jbj-live` name is free:

1. On the old `jbj-concept` service, open **Environment** and copy `DATABASE_URL`, `AUTH_SECRET` and any optional provider variables (Stripe, Daraja, giving details) into a safe note.
2. Delete that **web service** (it is now shown under whatever display name you gave it). Do **not** delete the database — Neon (or `jbj-concept-db`) still holds every member, project, gift and ledger row.
3. In Render, sync this Blueprint (or start **New → Blueprint** on `main`). Because `render.yaml` names the service `jbj-live` and the name is free, Render creates a new web service whose URL is `https://jbj-live.onrender.com`.
4. Paste the saved `DATABASE_URL` and `AUTH_SECRET` into the new service's **Environment** tab, save, and wait for the deploy. Migrations are idempotent, so the existing database is picked up as it is.
5. Update anything that pointed at the old host: the Stripe webhook endpoint (`https://jbj-live.onrender.com/api/webhooks/stripe`), the Daraja callback (derived automatically from `RENDER_EXTERNAL_URL` when `WEB_ORIGIN` is unset), and any invitation links already shared. Session cookies do not carry across origins, so members sign in once more — all their records are unchanged.

A failed deploy on the first fresh `jbj-live` attempt is almost always the missing `DATABASE_URL`; add it in **Environment** and trigger a manual deploy. Deleting the old service does not delete `jbj-concept-db`; if a later Blueprint sync offers to remove that unused Render database, let it only after confirming the app's `DATABASE_URL` is the Neon one (or whichever database you kept).

**Before real member data lands:** add a real SMS adapter and its credentials, set `CONCEPT_AUTH_CODES=false`, add live Stripe/Daraja credentials and webhook secrets (and decide the Stripe account country), and move to an always-on paid Render instance or the OVH/Cloudflare architecture. Until then `jbj-live` is the live-named host running in demo sign-in mode (one-time codes shown on screen).

Things worth knowing:

- **Build.** The blueprint installs pnpm with npm (`npm install -g pnpm@10.17.1`) rather than calling Corepack: Node 22.12 and other older releases bundle a Corepack that fails to verify current pnpm signatures (`Cannot find matching keyid`), which stops a Render build before it starts. It pins Node `24.12.0`, builds the workspace packages with plain `pnpm --filter` steps, and runs Prisma's local binary directly in the start command, so neither the build nor the start depends on Corepack.
- **Origin and the service name.** `WEB_ORIGIN` is left unset in the blueprint: on Render the API uses the injected `RENDER_EXTERNAL_URL` (`https://jbj-live.onrender.com`) for CORS, the origin check and invitation links, so no code hardcodes the host. Render sets a service's `onrender.com` subdomain once at creation and does not change it on rename — renaming `jbj-concept` only changes its dashboard label, so the migration is a fresh Blueprint service named `jbj-live` against the same database (steps above). The shorter `jbj` name is held by another Render account; `jbj-prod` remains free if a separate production-named host is ever wanted. After the URL changes, reissue invitation links shared under the old host and update provider webhook URLs (session cookies do not carry across origins). When a custom domain is attached later, set `WEB_ORIGIN=https://your.domain` (comma-separate any extra origins); Render keeps the onrender.com URL alongside it unless the Render Subdomain toggle is disabled.
- **A new version ships with the daily canon.** `/api/daily` reads `apps/api/content/*.json` from the checkout, so keep those three committed files in the repository; the Render build does not regenerate them (it has no raw sources). Rebuilding them is a deliberate local step with `apps/api/scripts/build-content.cjs` (decision 30).
- **Payment channels on Render.** Stripe and Daraja stay off until their environment variables are added in Render → **Environment** (the keys and webhook URLs are listed in the API environment table; `render.yaml` has them as commented entries). Add `STRIPE_SECRET_KEY` (`sk_test_…` first) and `STRIPE_WEBHOOK_SECRET` (from a Stripe webhook endpoint pointing at `https://<service>.onrender.com/api/webhooks/stripe` with the four `checkout.session.*` events) to show the Card option in test mode; add `DARAJA_CONSUMER_KEY`, `DARAJA_CONSUMER_SECRET`, `DARAJA_SHORTCODE`, `DARAJA_PASSKEY` and `DARAJA_STK_TYPE` (with `DARAJA_ENV=sandbox` first) to show M-Pesa prompts. Manual giving works without any of them. Remember that the free instance sleeps: a Daraja callback sent while it is asleep cannot wake it, though an open Give sheet recovers the gift through the status query when it wakes — use an always-on instance for real money.
- **Concept codes.** The blueprint still sets `CONCEPT_AUTH_CODES=true`, even for `jbj-live`, because no real SMS provider is wired yet: with it off in production an invited member would never receive the one-time code, so joining would be impossible. The API logs a warning at boot while it is on. Add the SMS adapter, then set it to `false` (or delete it) before any real member data exists; password sign-in for existing accounts keeps working either way.
- **Free tiers.** Render's free web service sleeps after inactivity (the first visit waits while it wakes). Neon's free plan does not expire: 1 GB of storage, 100 compute-unit hours per project per month, and its compute scales to zero when idle, so the first query after a quiet spell waits a moment. For a review window that must feel instant and stay up, use the cheapest paid Render web plan.
- **What single-origin mode does.** With `SERVE_WEB=true` the API serves `apps/web/dist` (`WEB_DIST_DIR` overrides the path): hashed `/assets/*` is cached for a year as immutable, everything else revalidates (`no-cache`), extension-less `GET` routes fall back to `index.html`, and `/api/*` and missing files keep their normal API or 404 responses. If the web build is missing, the API logs a warning and serves the API only. The same mode works locally: run `corepack pnpm build`, then start the API with `SERVE_WEB=true NODE_ENV=production CONCEPT_AUTH_CODES=true RENDER_EXTERNAL_URL=http://127.0.0.1:4000 node apps/api/dist/main.js`.
- **Render is the live-named single-node host, not the long-term production plan.** The architecture target stays Cloudflare + Caddy on the OVH VPS, as the architecture page says; the Neon database and the free Render instance are the small-family hosting step until then. Both this file and `render.yaml` use `jbj-live`; the old `https://jbj-concept.onrender.com` service stays live until a fresh `jbj-live` Blueprint service replaces it, because Render cannot change an existing service's onrender.com subdomain.

### Showroom build (showcase)

The showroom is a separate artifact and database, never the live environment (decision 36). It uses the same code and API but includes the one-tap persona routes and screens that the production build leaves out.

```bash
# 1. Build the showcase API + web bundles (dist-showcase/)
corepack pnpm build:showcase

# 2. With a dedicated showcase database URL (never jbj-live):
#    apply migrations once, then seed/reset the fictional family
DATABASE_URL='postgresql://…/jbj_showcase' corepack pnpm db:migrate
SHOWCASE_MODE=true SHOWCASE_SEED_CONFIRM=jbj-showcase \
  DATABASE_URL='postgresql://…/jbj_showcase' corepack pnpm db:seed:showcase

# 3. Run the showcase server (single-origin; uses the showcase web build)
SHOWCASE_MODE=true SERVE_WEB=true WEB_DIST_DIR=apps/web/dist-showcase \
  DATABASE_URL='postgresql://…/jbj_showcase' AUTH_SECRET='…' \
  RENDER_EXTERNAL_URL='http://127.0.0.1:4001' PORT=4001 \
  NODE_ENV=production node apps/api/dist-showcase/showcase.js
```

- **Guards:** the showcase entrypoint refuses to boot without `SHOWCASE_MODE=true`; the seed script additionally requires `SHOWCASE_SEED_CONFIRM=jbj-showcase` and truncates every application table before seeding. Treat that command as showroom-only — never point it at the production `DATABASE_URL`.
- **What the seed resets:** all demo users/personas, projects, causes, contributions/ledger/payments, posts, events, conversations, notifications, rates and audit rows. Rerun it before any stakeholder session to restore a pristine, current-dated showroom.
- **What the showroom shows:** a gold preview banner on every signed-in screen, one-tap **Member / Committee / Treasurer / Super admin** entry on sign-in, and populated Community, Directory, Projects, Events, Give, Messages, Notifications, Profile and Administration screens using the demo family. Automatic card/M-Pesa channels are forced off even if provider keys are accidentally present.
- **What never ships:** the production build (`pnpm build:web` / `pnpm build:api`) contains no showcase routes or preview chunks; the e2e suite asserts `/api/showcase/*` is 404 on the production app.
- **Hosting today:** **https://jbj-showcase.onrender.com** — Render web service `jbj-showcase` (free plan, Frankfurt) on its own Neon branch `showcase` in the `JBJ` project. Render build command: `npm install -g pnpm@10.17.1 --no-fund --no-audit && pnpm install --frozen-lockfile --prod=false && pnpm --filter @jbj/api prisma:generate && pnpm --filter @jbj/shared build && pnpm --filter @jbj/ui build && pnpm --filter @jbj/web build:showcase && pnpm --filter @jbj/api build:showcase`; start command: `./apps/api/node_modules/.bin/prisma migrate deploy --schema apps/api/prisma/schema.prisma && node apps/api/dist-showcase/showcase.js`. Environment: `DATABASE_URL` (showcase branch only), `AUTH_SECRET`, `NODE_ENV=production`, `NODE_VERSION=24.12.0`, `SERVE_WEB=true`, `WEB_DIST_DIR=apps/web/dist-showcase`, `SHOWCASE_MODE=true`, `TRUST_PROXY=1`, `THROTTLE_STORAGE=memory`, `JOBS_DRIVER=inline`, `SMS_DRIVER=console`, `SWAGGER_ENABLED=false`. No Stripe, Daraja, giving or SMS keys. The free instance sleeps when idle. `jbj-live` stays clean and returns 404 for `/api/showcase/*`.

### Run the API

The API lives in `apps/api`. It needs PostgreSQL; Redis is optional.

```bash
corepack pnpm install

# Local PostgreSQL 16 (development credentials only)
docker run --name jbj-postgres \
  -e POSTGRES_USER=jbj -e POSTGRES_PASSWORD=jbj -e POSTGRES_DB=jbj \
  -p 127.0.0.1:5432:5432 -d postgres:16-alpine

cp apps/api/.env.example apps/api/.env
# Edit apps/api/.env: set AUTH_SECRET and confirm DATABASE_URL.
# Generate a secret with:
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"

corepack pnpm db:migrate                   # apply prisma/migrations to DATABASE_URL
corepack pnpm dev:api                      # http://127.0.0.1:4000/api
```

Seed the branches and the first super admin. The seed is idempotent; running it again resets that seeded account's password to the value you pass.

```bash
SEED_ADMIN_PHONE=+254712345678 \
SEED_ADMIN_PASSWORD='use-a-long-passphrase-1' \
SEED_ADMIN_NAME='Your Name' \
corepack pnpm db:seed
```

In PowerShell:

```powershell
$env:SEED_ADMIN_PHONE='+254712345678'
$env:SEED_ADMIN_PASSWORD='use-a-long-passphrase-1'
$env:SEED_ADMIN_NAME='Your Name'
corepack pnpm db:seed
```

Once it is running:

- Swagger UI: `http://127.0.0.1:4000/api/docs`
- OpenAPI document: `http://127.0.0.1:4000/api/docs/openapi.json` (also `/api/docs/openapi.yaml`)
- Health: `http://127.0.0.1:4000/api/health`

To walk the flow in Swagger: sign in with `POST /api/auth/login` using the seeded phone and password (local numbers such as `0712345678` are normalised to `+254712345678`), then call `GET /api/auth/me`. As a super admin you can create an invitation with `POST /api/admin/invitations`; the response contains `inviteToken` once. Use that token with the public registration endpoints. Outside production the one-time code is returned as `devCode` and printed by the console SMS adapter, so no SMS provider is needed locally.

For a production-style run:

```bash
corepack pnpm build:api
corepack pnpm start:api                    # runs apps/api/dist/main.js
```

### Generate the API client

The web app consumes the API through generated types. After changing a controller, DTO or response shape, regenerate the contract:

```bash
corepack pnpm generate:api
```

That builds the API, runs `apps/api/scripts/export-openapi.cjs` to write `packages/shared/openapi.json`, regenerates `packages/shared/src/generated/openapi.d.ts` with `openapi-typescript`, and rebuilds `@jbj/shared`. Commit the regenerated `openapi.json` and `openapi.d.ts` with the API change. The export needs no database, Redis or listening port. The `openapi:export` script in `apps/api` runs against `dist`, so build the API first (the root script does).

To run just the pieces:

```bash
corepack pnpm build:api
corepack pnpm --filter @jbj/api openapi:export
corepack pnpm --filter @jbj/shared generate:types
corepack pnpm build                            # turbo: shared → ui → api + web
```

### API environment

Copy `apps/api/.env.example` to `apps/api/.env`. Real environment variables override the file, and `.env.local` overrides `.env`. `.env` files are git-ignored.

| Variable | Default | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `production` turns on `Secure` cookies, stops echoing OTP codes and stops logging codes or invite links |
| `PORT` | `4000` | API port |
| `DATABASE_URL` | — | PostgreSQL connection string; required |
| `WEB_ORIGIN` | local Vite origins, or `RENDER_EXTERNAL_URL` when set on Render | Comma-separated browser origins allowed by CORS and the origin check; the first one is used for invitation links. Leave unset on Render to use the service URL; set it explicitly for a custom domain |
| `AUTH_SECRET` | — | At least 32 characters; signs OTP hashes. Required and must not contain `replace-me` in production |
| `SESSION_TTL_DAYS` | `30` | Web session lifetime |
| `INVITE_TTL_DAYS` | `14` | Default invitation expiry; overridable per invitation (1–90 days) |
| `OTP_TTL_MINUTES` | `10` | One-time code lifetime |
| `SMS_DRIVER` | `console` | Local-only adapter; it logs messages instead of sending them. A real provider plugs in behind `SmsService` |
| `JOBS_DRIVER` | `inline` | `inline` logs accepted jobs; `bullmq` connects to Redis and adds jobs to the `jbj-jobs` queue |
| `THROTTLE_STORAGE` | `memory` | `memory` keeps rate-limit counters in the API process; `redis` shares them across API nodes (requires `REDIS_URL`) |
| `REDIS_URL` | — | Required when `JOBS_DRIVER=bullmq` or `THROTTLE_STORAGE=redis` |
| `COOKIE_DOMAIN` | — | Leave blank on localhost; set a parent domain when web and API share one |
| `TRUST_PROXY` | `0` | Set to `1` behind Caddy so client IPs and rate limits are correct |
| `SWAGGER_ENABLED` | `true` | Serves `/api/docs` and the OpenAPI document. Set to `false` in production or protect the route at the edge |
| `SERVE_WEB` | `false` | Single-origin mode: the API also serves the built web app from `apps/web/dist` (with SPA fallback; `/api/*` untouched). Used by the Render blueprint |
| `WEB_DIST_DIR` | — | Path to the web build when it is not at `apps/web/dist` |
| `MARKET_PRICES_AUTO` | `true` | Runs the server-side market-price fetch schedule (FX once a business day, metals twice a day). Set `false` for tests or a showcase that wants seeded snapshots only |
| `MARKET_FX_API_BASE` | `https://api.frankfurter.dev` | Override for local QA/tests only; production uses Frankfurter’s CBK indicative rates |
| `MARKET_METALS_API_BASE` | `https://api.goldprice.dev` | Override for local QA/tests only; production uses goldprice.dev keyless spot XAU/XAG (15-minute delayed, visible link required) |
| `MARKET_METALS_FALLBACK_API_BASE` | `https://api.gold-api.com` | Override for local QA/tests only; fallback spot XAU/XAG feed used if goldprice.dev fails or returns an unreadable price |
| `CONCEPT_AUTH_CODES` | `false` | Concept demos only: returns one-time codes in API responses and logs them even when `NODE_ENV=production`. Never enable for real members |
| `SHOWCASE_MODE` | `false` | Showroom build only: enables the one-tap demo personas and forces automatic payment channels and giving instructions off. Never set on `jbj-live`; the showcase entrypoint refuses to boot without it |
| `GIVING_PAYBILL` | — | M-Pesa Paybill number shown in the giving sheet. Unset = the sheet says details are not published yet |
| `GIVING_TILL` | — | M-Pesa Till (Buy Goods) number shown in the giving sheet |
| `GIVING_BANK_NAME` | — | Bank name for bank transfer giving |
| `GIVING_BANK_ACCOUNT_NAME` | — | Account name for bank transfer giving |
| `GIVING_BANK_ACCOUNT_NUMBER` | — | Account number for bank transfer giving |
| `GIVING_BANK_BRANCH` | — | Bank branch shown with the instructions |
| `GIVING_BANK_SWIFT` | — | SWIFT/BIC code, useful for diaspora transfers |
| `STRIPE_SECRET_KEY` | — | Stripe secret or restricted key. Card giving is off until this **and** `STRIPE_WEBHOOK_SECRET` are set; `sk_test_`/`rk_test_` keys run in test mode and the sheet says so |
| `STRIPE_WEBHOOK_SECRET` | — | Signing secret of the Stripe webhook endpoint (`/api/webhooks/stripe`); required for card giving |
| `STRIPE_API_BASE` | — | Tests and local QA only: points the Stripe SDK at a stand-in API. Refused when `NODE_ENV=production` |
| `DARAJA_ENV` | `sandbox` | `sandbox` uses Safaricom's sandbox; `production` is the live shortcode. Shown by `/api/giving/channels` as `sandbox` or `live` |
| `DARAJA_CONSUMER_KEY` | — | Daraja app consumer key; M-Pesa prompts are off until the four Safaricom values are set |
| `DARAJA_CONSUMER_SECRET` | — | Daraja app consumer secret |
| `DARAJA_SHORTCODE` | — | Paybill or Till (Buy Goods) shortcode used for both the prompt and the status query |
| `DARAJA_PASSKEY` | — | Lipa na M-Pesa online passkey for that shortcode |
| `DARAJA_STK_TYPE` | `paybill` | `paybill` = `CustomerPayBillOnline`; `till` = `CustomerBuyGoodsOnline` (Buy Goods). Must match the shortcode type |
| `DARAJA_API_BASE` | — | Tests and local QA only: points Daraja calls at a stand-in API. Refused when `NODE_ENV=production` |
| `DARAJA_CALLBACK_BASE` | first `WEB_ORIGIN` | Public origin wrapped around `/api/webhooks/daraja/stk/<token>`; set only when the public API origin differs from the web origin |

**Redis and sessions.** Sessions are stored in PostgreSQL, never in Redis: the `Session` table holds the SHA-256 hash of each cookie token, its expiry, revocation time and last use. Redis is used in two optional, independent ways:

- **Queues.** `JobsService.enqueue()` either logs an inline job or, with `JOBS_DRIVER=bullmq` and `REDIS_URL`, adds it to the `jbj-jobs` BullMQ queue; `/api/health` then reports Redis as `up`. There is no worker yet.
- **Shared rate limits.** With `THROTTLE_STORAGE=redis` and `REDIS_URL`, request counters and block windows live in Redis (`jbj:throttle:*` keys) and are updated by one atomic Lua script, so every API node enforces the same limit. Intended for the second API node and beyond. If Redis is unreachable, the storage falls back to this node's in-memory counters and logs one warning; sign-in keeps working with per-node limits instead of failing.

### API endpoints

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/health` | Public | API, PostgreSQL and queue readiness |
| `GET /api/auth/invitations/:token` | Public | Invitation preview: name, masked phone, branch, status |
| `POST /api/auth/register/start` | Public, 8/min | Send a registration code to the invited phone |
| `POST /api/auth/register/verify` | Public, 12/min | Check the code and return a 20-minute registration ticket |
| `POST /api/auth/register/complete` | Public, 8/min | Set a password and create a `PENDING_APPROVAL` member |
| `POST /api/auth/login` | Public, 10/min | Phone + password; sets the HttpOnly session cookie |
| `POST /api/auth/login/otp` | Public, 6/min | Send a sign-in code to an active member |
| `POST /api/auth/login/otp/verify` | Public, 10/min | Phone + code; sets the HttpOnly session cookie |
| `POST /api/auth/logout` | Public; revokes the session if one is sent | Clear the cookie and revoke the session |
| `GET /api/auth/me` | Session | The signed-in member's own profile |
| `PATCH /api/me` | Session | Update your own name, email, household, town, introduction, branch or preferred currency (`KES` or a currency with a published rate) |
| `PUT /api/me/password` | Session | Set a new password for your own account (min 6 characters with a letter, an uppercase letter and a number); keeps this session, revokes your other sessions, audited as `auth.password_changed` |
| `PUT /api/me/avatar` | Session | Replace your profile photo (JPEG, PNG or WebP data URL, max 1.2 MB decoded) |
| `DELETE /api/me/avatar` | Session | Remove your profile photo |
| `GET /api/members` | Session | Active members only, alphabetical; search `q` (name, household, town, branch), `branchId`, `limit`; never phone or email |
| `GET /api/members/branches` | Session | Branches to choose from in the profile form and directory filter |
| `GET /api/members/:id/avatar` | Session | Photo bytes for an active member (or your own); private cache, versioned URL |
| `GET /api/community/posts` | Session | Feed, pinned notices first then newest first; cursor pagination, `limit` 1–30 (default 10), `filter=all\|notices`, text search `q` (up to 80 characters, case-insensitive) |
| `POST /api/community/posts` | Session | Share a `NOTE`, `RECOMMENDATION` or `POLL` (with `poll { options, allowMultiple, maxSelections?, durationDays }`); `ANNOUNCEMENT` is limited to committee and super admin |
| `GET /api/community/posts/:id` | Session | One live post for permalinks and notification deep links |
| `DELETE /api/community/posts/:id` | Session | Remove your own post; committee and super admin can remove any; settles open reports |
| `POST /api/community/posts/:id/comments` | Session | Comment or reply (`parentId`, one level deep); `@Full Name` mentions and reply/post authors are notified with `?post=…&comment=…` links |
| `DELETE /api/community/comments/:id` | Session | Soft-remove your own comment (replies leave with a top-level comment); committee and super admin can remove any |
| `POST /api/community/comments/:id/restore` | Session, remover only | Undo removing a comment within five minutes while its post is live; replies come back with it |
| `POST /api/community/posts/:id/reaction` | Session | Add, swap or remove your one reaction `{ type }` (`DUA`, `MASHALLAH`, `JAZAKALLAH`, `CONGRATULATE`); returns `{ reacted, count, myReaction, reactions }` with reactor names |
| `POST /api/community/posts/:id/acknowledgement` | Session | Toggle “I’ve read this” on a notice; returns `{ acknowledged, count }` |
| `POST /api/community/posts/:id/pin` | Committee, Super admin | Pin or unpin a notice `{ pinned }`; at most three pinned at once |
| `POST /api/community/posts/:id/resolve` | Session (author or moderator) | Mark a recommendation resolved or reopen it `{ resolved }` |
| `POST /api/community/posts/:id/poll/vote` | Session | Cast or change your secret-ballot vote `{ optionIds }` until the poll closes; counts stay hidden until `resultsVisible` |
| `POST /api/community/posts/:id/poll/close` | Session (author or moderator) | Close a poll early; results become visible to everyone |
| `POST /api/community/posts/:id/poll/remind` | Session (author only) | Send one reminder to active members who have not voted `{ notified, remindedAt }` |
| `POST /api/community/posts/:id/report` | Session | Report a post once (reason + optional note) for committee review |
| `GET /api/community/reports` | Committee, Super admin | Open reports, newest first |
| `POST /api/community/reports/:id/resolve` | Committee, Super admin | Settle an open report as `RESOLVED` or `DISMISSED` |
| `GET /api/admin/branches` | Committee, Super admin | Branches for invitations and approvals |
| `GET /api/admin/invitations` | Committee, Super admin | Invitations, newest first; supports `status` and `limit` |
| `POST /api/admin/invitations` | Committee, Super admin | Create an invitation with an offered role: committee/super admins may invite MEMBER, COMMITTEE or TREASURER; only a super admin may invite SUPER_ADMIN |
| `POST /api/admin/invitations/:id/revoke` | Committee, Super admin | Withdraw a pending invitation |
| `GET /api/admin/approvals` | Committee, Super admin | Members waiting for approval, oldest first, with `invitedById`, `canDecide` and `decisionHint` |
| `POST /api/admin/approvals/:id/approve` | Committee, Super admin | Activate a pending member with the offered role; elevated invitations need a different approver than the inviter (sole active governor may bootstrap) |
| `POST /api/admin/approvals/:id/reject` | Committee, Super admin | Decline a pending member (same second-approver rule as approval) |
| `GET /api/admin/members` | Committee, Super admin | Active members with roles, optional `q`/`role`/`branchId`, plus active committee and super-admin counts |
| `PATCH /api/admin/users/:id/role` | Super admin | Change an active member’s role with a required `reason` and optional `confirmSuperAdmin`; returns applied profile or a pending confirmation request; self-change and removing the last super admin are refused |
| `GET /api/admin/role-change-requests` | Super admin | Recent super-admin demotion requests with `canDecide` for the viewer |
| `POST /api/admin/role-change-requests/:id/confirm` | Super admin (another one) | Confirm a pending super-admin demotion; applies the role with audit and notification |
| `POST /api/admin/role-change-requests/:id/decline` | Super admin (another one) | Decline a pending super-admin demotion; the role is unchanged |
| `GET /api/admin/role-motions` | Committee, Super admin | Role motions newest first with eligible voter count, required approvals, votes, `myVote` and `canVote` |
| `POST /api/admin/role-motions` | Committee only | Open a 3-day motion to APPOINT_COMMITTEE (simple majority) or DEMOTE_COMMITTEE (two-thirds of others; subject excluded); `{ type, userId, reason }` |
| `POST /api/admin/role-motions/:id/votes` | Eligible committee members | Vote APPROVE or REJECT; when the threshold is reached the role changes in the same transaction; a demotion subject cannot vote |
| `GET /api/admin/audit` | Super admin | Audit rows, newest first; supports `limit`, `action` and `actorId` |
| `GET /api/projects` | Session | All projects with ledger-derived `raisedMinor`, target, budget, status and contributor count |
| `GET /api/projects/:id` | Session | One project with budget lines, updates and `canPostUpdate` |
| `POST /api/projects/:id/updates` | Committee, Super admin | Post a progress update; notifies every other active member; notifications link `/projects/:id?update=<updateId>` |
| `GET /api/project-proposals` | Session | All project proposals with vote tallies, hold record, public reasons and the viewer’s possible actions |
| `POST /api/project-proposals` | Session | Suggest a project (title, category, summary, story, target, 1–12 budget lines; budget cannot exceed target); opens for the committee’s vote |
| `GET /api/project-proposals/:id` | Session | One proposal with its current flags |
| `POST /api/project-proposals/:id/votes` | Committee | Vote `APPROVE` or `REJECT` (changeable until a simple majority of all active committee members decides: `COMMITTEE_APPROVED` or `REJECTED`) |
| `POST /api/project-proposals/:id/withdraw` | Proposer | Withdraw before publication (`WITHDRAWN`) |
| `POST /api/project-proposals/:id/budget/confirm` | Treasurer | Confirm the budget of a committee-approved proposal (`TREASURER_APPROVED`) |
| `POST /api/project-proposals/:id/budget/decline` | Treasurer | Decline the budget with a public `reason` (`BUDGET_DECLINED`) |
| `POST /api/project-proposals/:id/hold` | Super admin | Put a proposal on hold with a public `reason` (pause voting/treasurer steps) |
| `POST /api/project-proposals/:id/release` | Super admin | Release the hold with an optional `note`; the proposal resumes where it paused |
| `POST /api/project-proposals/:id/override` | Committee | Vote to override a hold; two-thirds of all active committee members (at least one) restores the proposal |
| `POST /api/project-proposals/:id/publish` | Super admin | Publish a treasurer-approved proposal: creates one live `FUNDRAISING` project with its budget lines, notifies active members, links `/projects/:id` |
| `GET /api/events` | Session | Whole calendar with status, my RSVP, `mine` and `canManage` |
| `POST /api/events` | Session | Suggest an event (`PROPOSED`); committee and super admin events are created `PUBLISHED` |
| `GET /api/events/:id` | Session | One event with its RSVPs and flags |
| `POST /api/events/:id/rsvp` | Session | Set `ATTENDING`, `MAYBE` or `UNABLE` on a published event; capacity-checked, idempotent |
| `POST /api/events/:id/publish` | Committee, Super admin | Publish a proposed event; notifies members |
| `POST /api/events/:id/cancel` | Committee, Super admin (own suggestion: any member) | Cancel an event; notifies members when it was published |
| `GET /api/giving/causes` | Session | Open Sadaqah causes |
| `GET /api/giving/instructions` | Session | Paybill / Till / bank fields from `GIVING_*` env; nulls when unset |
| `GET /api/giving/channels` | Session | Which automatic channels are configured: `mpesa` `off\|sandbox\|live`, `card` `off\|test\|live` |
| `GET /api/giving/currencies` | Session | The books' base (KES), your effective preferred currency, the supported currencies and the effective KES rates (override → latest feed snapshot → legacy) |
| `GET /api/market-prices` | Session | Latest gold/silver KES per gram and all offered FX rates, each with source, provider, source date, fetch time, stale flag, override details and change from the previous snapshot |
| `POST /api/market-prices/refresh` | Treasurer only | Fetch the CBK FX and metal feeds now, append snapshots and return prices plus warnings; audited as `market_prices.refreshed` |
| `PUT /api/market-prices/overrides/:asset` | Treasurer only | Set an indicative price for GOLD, SILVER or a currency code `{ value, note? }` (6 decimals max); overrides the feed until cleared; audited |
| `DELETE /api/market-prices/overrides/:asset` | Treasurer only | Clear an override so the automatic feed applies again; audited |
| `GET /api/market-prices/history` | Treasurer only | Recent feed snapshots newest first; optional `asset` and `limit` (1–100) |
| `GET /api/giving/contributions/mine` | Session | Your own gifts, newest first, with status, reference, payment reference, channel and receipt |
| `POST /api/giving/contributions` | Session | Start a gift against one fund (Zakat; Sadaqah + an active cause; or a project that is not completed); `method` `MPESA`/`BANK` for manual, `CARD` for Stripe; returns the `JBJ-…` reference and the 8-character `paymentCode`. Optional `currency`: KES for M-Pesa/bank claims; any supported currency for card gifts |
| `GET /api/giving/contributions/:id` | Session, own gift | The gift with its latest payment attempt; reconciles a pending Stripe or Daraja payment with the provider first |
| `POST /api/giving/contributions/:id/payments` | Session, own gift | Start an automatic attempt: `{ channel: 'STRIPE' }` returns a hosted Checkout `redirectUrl`; `{ channel: 'DARAJA' }` sends an M-Pesa prompt to the registered phone. Reuses an open attempt; 409 when already confirmed or under manual review |
| `POST /api/giving/contributions/:id/paid` | Session, own gift | Record the payment reference ("I have paid"); allowed from `AWAITING_PAYMENT` or `DECLINED` on M-Pesa and bank gifts (not card gifts) |
| `GET /api/giving/review` | Treasurer only | Payments flagged `NEEDS_REVIEW` (up to 50, newest first) with reason, provider reference, reported amount and the gift's giver, fund, destination, expected amount and status |
| `GET /api/daily` | Session | Today's verse and hadith from the local canon, the same for every member; `{ date, verse, hadith }` |
| `GET /api/giving/queue` | Treasurer only | Gifts awaiting confirmation with giver, fund, destination, references and note |
| `POST /api/giving/contributions/:id/confirm` | Treasurer only | Confirm receipt: ledger entry, receipt number, notification, audit |
| `POST /api/giving/contributions/:id/decline` | Treasurer only | Decline with an optional reason; the member is notified and may resubmit |
| `GET /api/messages/conversations` | Session | Your direct conversations with partner, last message and unread count |
| `POST /api/messages/conversations` | Session | Find or create the direct conversation with `{ memberId }` |
| `GET /api/messages/conversations/:id` | Participant | Messages in a conversation; 404 for anyone else |
| `POST /api/messages/conversations/:id/messages` | Participant | Send `{ body }` (1–2000 chars); notifies the partner |
| `POST /api/messages/conversations/:id/read` | Participant | Advance your `lastReadAt`; idempotent |
| `GET /api/messages/unread` | Session | Total unread messages for the shell badge |
| `GET /api/notifications` | Session | Your notifications, newest first, with `unreadCount`; `limit` 1–50 (default 50) and `cursor`, returning `nextCursor` for older pages |
| `POST /api/notifications/:id/read` | Session, own | Mark one notification read; idempotent |
| `POST /api/notifications/:id/unread` | Session, own | Mark one notification unread again (for Undo after Mark all read); idempotent |
| `POST /api/notifications/read-all` | Session | Mark all your unread notifications read; returns `{ updated }` |

Of the four roles, only `COMMITTEE` and `SUPER_ADMIN` reach `/api/admin/*`. The giving queue, flagged-payment review, confirm and decline reach `/api/giving/*` for the `TREASURER` only — no other role, super admin included, can list or review gifts or flagged payments. Project updates, event publish and event cancellation for moderator decisions are committee/super-admin actions.

Two public provider callbacks sit outside the OpenAPI document because no client should call them: `POST /api/webhooks/stripe` (signed over the raw body — events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`; others are acknowledged and ignored) and `POST /api/webhooks/daraja/stk/:token` (always acknowledged). Both are excluded from the session guard, the origin guard and the rate limiter, and neither can change anything without the verification described in decision 24.

### Test the API

The end-to-end suite boots the real `AppModule` against PostgreSQL, so give it a disposable database and run the migration first. It clears the tables at the start.

```bash
# bash
export DATABASE_URL='postgresql://jbj:jbj@127.0.0.1:5432/jbj_test?schema=public'
corepack pnpm --filter @jbj/api exec prisma migrate deploy
TEST_DATABASE_URL="$DATABASE_URL" corepack pnpm test:api
```

```powershell
# PowerShell
$env:DATABASE_URL='postgresql://jbj:jbj@127.0.0.1:5432/jbj_test?schema=public'
corepack pnpm --filter @jbj/api exec prisma migrate deploy
$env:TEST_DATABASE_URL=$env:DATABASE_URL
corepack pnpm test:api
```

The suite has twenty-eight tests and covers health and OpenAPI, anonymous access (including 404 for the showroom-only `/api/showcase/*` routes on the production app), the full invitation → OTP → password → approval → sign-in journey, OTP sign-in, logout, committee and treasurer boundaries, role changes, invitation withdrawal, audit filters, input validation, member profile edits and photos, the directory's search, privacy and branch rules, the community feed through reports, text search (`q`, including combination with `filter=notices` and the 80-character cap) and moderation, projects and their ledger-derived totals, events (suggest, publish, cancel, RSVP capacity and permissions), giving in KES (fund rules, references and payment codes, instructions, treasurer-only queue, confirm → ledger + receipt, decline → resubmit, Zakat privacy), direct messages (404 for outsiders, unread counts, read state), notifications (mark one, mark all), both automatic channels, the daily canon (`/api/daily` returns Arabic and English from the committed files, 6,236 verses and more than 14,000 hadiths, and the same selection to two members), treasurer-only flagged-payment review (`/api/giving/review` lists the mismatches and duplicates from the payment suites, and every other role gets 403), and password changes (`PUT /api/me/password`: policy validation, unknown fields refused, 401 without a session, other sessions revoked while the current one stays, the stored Argon2id hash matches only the new password, and the audit row carries no password). The daily test reads `apps/api/content/`, so run the suite from `apps/api` (the `test:api` script already does). The two payment suites run the real Stripe SDK and the real Daraja HTTP calls against small local stand-ins started by the test itself (no network, no accounts): hosted Checkout creation and reuse, signed webhooks, replay, amount mismatch, duplicate payment, expiry, reconciliation on read and Zakat audit privacy for Stripe; STK push fields, callback token and status-query verification, "processing" retries, cancellation reasons, amount mismatch, duplicate receipts, late receipt attachment, reconciliation on read and OAuth token caching for Daraja. For schema work, use `corepack pnpm --filter @jbj/api prisma:dev` or `corepack pnpm db:dev`; it reads `DATABASE_URL` and creates a new migration.

### Root scripts

Turborepo drives `dev:*`, `build:*`, `typecheck:*`, `build` and `typecheck`. It builds workspace dependencies first (`@jbj/shared` and `@jbj/ui` before the apps) and caches task output in `.turbo/`. Turbo launches each workspace script with `pnpm`, so `pnpm` must be on your PATH (`corepack enable pnpm` once). The `db:*`, `test:api`, `start:api`, `preview:web` and `generate:api` scripts call `corepack pnpm` directly and work without shims.

| Script | What it does |
|---|---|
| `dev:web` | Build workspace packages, then start the Vite dev server on port 5173 |
| `build:web` | Build `@jbj/shared` and `@jbj/ui`, type-check and production-build the web app |
| `preview:web` | Preview the production build on port 4173 (proxies `/api`) |
| `typecheck:web` | Type-check the web app (builds packages first) |
| `dev:api` | Build `@jbj/shared`, then start the API with watch mode on port 4000 |
| `build:api` | Build `@jbj/shared`, then compile the API to `apps/api/dist` |
| `start:api` | Run the compiled API |
| `typecheck:api` | Type-check the API and tests without emitting |
| `build` | Turbo: build every workspace package and app |
| `typecheck` | Turbo: type-check every workspace |
| `generate:api` | Export the OpenAPI document, regenerate the typed client in `@jbj/shared`, rebuild it |
| `db:generate` | Regenerate the Prisma client from `schema.prisma` |
| `db:migrate` | Apply committed migrations (`prisma migrate deploy`) |
| `db:dev` | Create and apply a development migration (`prisma migrate dev`) |
| `db:seed` | Upsert branches and, when seed env vars are set, the first super admin |
| `db:seed:showcase` | Showroom only: reset and seed the fictional demo family (requires `SHOWCASE_MODE=true` and `SHOWCASE_SEED_CONFIRM=jbj-showcase`; never run against production) |
| `build:showcase` | Build the separate showroom artifacts: `apps/web/dist-showcase` and `apps/api/dist-showcase` |
| `test:api` | Compile and run the API end-to-end suite (twenty-eight tests, including 404 for showcase routes in production) against `TEST_DATABASE_URL` |
| `apps/api` `build-content` | `node apps/api/scripts/build-content.cjs` — rebuild the local canon under `apps/api/content/` from raw downloads in `apps/api/.content-sources/` (or `CONTENT_SOURCES_DIR`); not part of normal builds |

### Where to look first

- `apps/web/src/index.css` — the design tokens, fonts, Tailwind `@source` for `packages/ui`, and base surface
- `packages/ui/src/` — the JBJ primitives plus restyled Radix Dialog and Tabs (re-exported by `apps/web/src/components/ui.tsx`)
- `packages/shared/src/` — shared phone/password/role rules, Zod form schemas, the generated OpenAPI types and the typed client
- `apps/web/src/lib/auth.tsx` — session context built on TanStack Query and `/api/auth/me`
- `apps/web/src/pages/` — every screen is wired to the real API: `Join`, `SignIn`, `Admin`, `Profile`, `Directory`, `Community`, `Home`, `Projects`, `ProjectDetail`, `Events`, `Give`, `Messages`, `Notifications`
- `apps/web/src/lib/format.ts` — money, dates and Africa/Nairobi event helpers; `apps/web/src/lib/hijri.ts` — Umm al-Qura conversion (`@tabby_ai/hijri-converter`) used by Home and Events; `apps/web/src/lib/prayer.ts` — Muslim World League prayer times and qibla for Mombasa; `apps/web/src/lib/islamic.ts` — Sunni-agreed occasions, greetings and seasonal reminders
- `apps/web/src/pages/Search.tsx` — global search over people, projects and notices; `apps/web/src/components/Layout.tsx` — top bar search with ⌘K / Ctrl K
- `apps/api/src/daily/` and `apps/api/content/` — verse and hadith of the day from the committed local canon; rebuild with `node apps/api/scripts/build-content.cjs` (see `content/sources.json` for the upstream files and hashes)
- `apps/web/src/App.tsx` — public `/join` and `/signin`, then the guarded member shell
- `apps/web/public/manifest.webmanifest`, `sw.js`, `index.html` — PWA and iOS Home Screen support
- `apps/web/vite.config.ts` — the `/api` proxy for dev and preview
- `apps/api/prisma/schema.prisma` — the data model and migration source of truth
- `apps/api/src/auth/` — registration, OTP, sign-in, session guard and password hashing
- `apps/api/src/admin/` — invitations, approvals, roles and audit endpoints
- `apps/api/src/members/` — directory listing, branch list, own profile and avatar
- `apps/api/src/community/` — feed, comments, reactions, reports and moderation
- `apps/api/src/projects/`, `events/`, `giving/`, `messages/`, `notifications/` — the domains behind the remaining screens
- `apps/api/src/giving/giving.service.ts` — the single `settle()` that writes the ledger, and `applyStripeSession` / `applyDarajaPayment` / `reconcileLatestPayment` around it
- `apps/api/src/payments/stripe.gateway.ts`, `daraja.gateway.ts` — the only code that talks to Stripe and Safaricom (OAuth token cache, STK push/query, Checkout Sessions, webhook signature check)
- `packages/shared/src/{projects,events,giving,messages}.ts` — shared enums, labels and Zod form schemas for those domains (`GIVING_CURRENCY = 'KES'`; `CURRENCY_CHOICES`, `QUICK_AMOUNTS`, `giftAmountSchemaFor`)
- `apps/web/src/lib/currencies.ts` — `useCurrencies`, `convertMinor`, `fromKes`, `displayKes` and currency symbols behind the member's currency lens
- `apps/web/src/lib/{hijri,prayer,islamic}.ts` — Umm al-Qura conversion, Mombasa prayer times/qibla, and Islamic occasions, greetings and reminders
- `apps/api/src/daily/daily.service.ts` — picks and caches the day's verse and hadith from `apps/api/content/`; `apps/api/content/sources.json` lists upstream sources and hashes
- `apps/web/src/showcase/` (`ShowcaseEntry.tsx`, `ShowcaseBanner.tsx`) — showroom-only UI, loaded lazily only when built with Vite mode `showcase`; `apps/web/vite.config.ts` defines `__SHOWCASE__`
- `apps/api/src/showcase/` and `apps/api/src/showcase.ts` — the separate showroom API entrypoint and one-tap persona routes (excluded from the production build); `apps/api/scripts/seed-showcase.ts` — the guarded fictional-family seed/reset
- `apps/api/src/giving/giving.service.ts` `review()` — the treasurer's flagged-payment list (`GET /api/giving/review`)
- `apps/api/src/members/members.service.ts` `setPassword()` and `apps/web/src/pages/Profile.tsx` `ChangePasswordDialog` — the signed-in password reset (`PUT /api/me/password`)
- `apps/api/src/common/throttler/redis-throttler.storage.ts` — optional shared rate-limit storage and its fail-soft fallback
- `apps/api/src/app.setup.ts` — HTTP security, CORS, validation, Swagger, `buildOpenApiDocument()` and single-origin static serving
- `apps/api/scripts/export-openapi.cjs` — writes `packages/shared/openapi.json`
- `apps/api/src/app.module.ts` — modules, throttler storage choice and global guard order
- `apps/api/test/app.e2e.ts` — the membership lifecycle in executable form
- `turbo.json` — the task graph
- `render.yaml` — Render Blueprint for the `jbj-live` deployment

---

## Roadmap

The build moves in phases, each one shippable and reviewable on its own.

| Phase | What ships | Status |
|---|---|---|
| **1. Shell and design system** | Tokens, fonts, emblem, sidebar/top bar, bottom nav, shared primitives, responsive shell | Done |
| **2. Every screen, mock data** | All eleven screens clickable in the browser with realistic local state | Done |
| **3. Motion and interaction polish** | Motion tokens, press feedback, page rise, nav indicators, sheet spring, count-up, gift seal, emblem draw, direction-aware Give steps, calendar month transitions | Done |
| **4. API, database and web integration** | **Shipped:** Turborepo + pnpm workspaces; `@jbj/shared` (Zod rules, generated OpenAPI client) and `@jbj/ui` (primitives, restyled Radix Dialog/Tabs); PostgreSQL schema and migrations; NestJS bootstrap with OpenAPI export; invite-only auth with OTP, Argon2id, hashed sessions in PostgreSQL, RBAC and audit trail; optional Redis-backed rate limits; BullMQ queue port and SMS port; join, sign-in, editable profile with photo upload and committee desk wired to the real API with TanStack Query, React Hook Form and Zod; installable PWA with an offline shell and no API caching; a real directory with server-side search, branch filter and privacy-safe fields; a real community feed with notices, comments, reactions, reports and moderation; real projects and updates; a real dual-calendar events screen with suggestions, publish/cancel and RSVPs; the manual giving flow with Zakat calculator, Sadaqah causes, project giving, "I have paid", a treasurer-only review queue, ledger entries, in-app receipts and giving history; one-to-one private messages; the notification centre and shell badges; the books in Kenyan shillings with a per-member preferred currency and scheduled daily CBK/metal market snapshots with treasurer overrides (card gifts charged in the member's currency and recorded in KES at Stripe's captured or the captured effective rate, KES rails converting with both figures shown); role-bearing invitations with second-approver rules, a Members & roles desk, super-admin role changes with reasons and co-confirmation, and committee role motions; automatic payment channels — Stripe hosted Checkout and Daraja M-Pesa prompts — confirming through the same ledger path as the manual flow, with a `Payment` record per attempt, a stored `WebhookEvent` inbox, provider verification before confirmation, `NEEDS_REVIEW` flags for anything that does not match, reconciliation on read, and the treasurer's "Needs attention" list; a real Home with computed Muslim World League prayer times, qibla and countdown; Umm al-Qura Hijri dates; the Islamic calendar with Sunni-agreed occasions, Jumu'ah/Eid/Ramadan greetings and seasonal reminders; the verse and hadith of the day served from a committed local canon; global search across people, projects and notices; a Sharia copy audit; password reset for signed-in members after one-time-code sign-in (`PUT /api/me/password`, revoking other sessions); and forty-three end-to-end tests. **Still open:** receipt email delivery, Sharp media pipeline, unauthenticated forgot-password recovery, 2FA, Turnstile, mobile refresh tokens, a production SMS adapter, treasurer exports/refunds, group messages, message reporting, Docker/Caddy/CI | In progress |
| **5. Payments and launch** | Live credentials and go-live: Stripe test keys now, then the live account (country/currency decision) and webhook endpoint; Daraja sandbox then the live shortcode and passkey; optional Pesapal for KES cards and C2B Paybill-menu matching; receipt email; backups, monitoring, user acceptance testing with real members (decisions 22, 24, 25) | In progress |
| **6. Android** | Expo app sharing `packages/shared`, push notifications, deep links, offline tolerance | Planned |

The agreed friends-and-family scope is **web-only**. Manual giving (Paybill / Till / bank details plus an "I have paid" reference that the treasurer confirms) stays as the baseline and fallback; Daraja M-Pesa prompts and Stripe card payments sit beside it and switch on with credentials. Phases 5 and 6 stay in the plan; they are later, not cancelled.

---

## Trust, safety and privacy

The difference between a demo and a platform is what happens when someone forgets a password, a payment fails, or a message is reported. JBJ treats these as part of the product:

- **Identity** — invitation, phone OTP, verified names, 2FA for committee and treasurer roles, self-service recovery.
- **Money** — real payment channels, signed webhooks, an append-only ledger, receipts and reconciliation. No demo money.
- **Privacy** — contact details hidden by default, sharing by consent, export and deletion, retention rules and field-level access.
- **Moderation** — report, review, hide, warn and suspend. A named person owns the queue; a reported message goes to a person, not a void.
- **Audit** — immutable records of who approved, who changed an amount, who published, who deleted.
- **Continuity** — daily backups, a tested restore, uptime monitoring and a runbook someone can follow.

**In development:**

- Never commit `.env` files, credentials, tokens or real member data. Fixtures use fictional people only.
- Do not put secrets in the web bundle; only public configuration belongs in Vite env variables.
- Contact details and giving history are private fields. Treat them as sensitive in every new screen and endpoint.

---

## Working agreements

- **Branching.** Work on a branch, open a pull request, keep `main` deployable.
- **Commits.** Short, plain-language messages that say what changed and why. One concern per commit.
- **TypeScript** is strict; run `typecheck` and `build` before pushing.
- **Design.** New UI uses the JBJ tokens and the primitives in `packages/ui` (re-exported from `apps/web/src/components/ui.tsx`) before inventing new ones. If a screen could belong to any generic app, it is not finished yet.
- **Contract.** After changing an endpoint or DTO, run `corepack pnpm generate:api` and commit the regenerated `packages/shared/openapi.json` and `packages/shared/src/generated/openapi.d.ts`.
- **Documentation.** The README is the only Markdown tracked in this repository; notes, working documents and QA screenshots stay local and git-ignored. Decisions that differ from the architecture documents are recorded in [Decisions and divergences](#decisions-and-divergences) and mirrored there.
- **Review.** Every design change is checked at desktop, tablet and mobile widths before it is merged.

---

*Jamnagar Baloch Jammat — built with care, verified at the door, and made to last.*
