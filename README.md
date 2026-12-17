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
8. [Repository layout](#repository-layout)
9. [Getting started](#getting-started)
10. [Roadmap](#roadmap)
11. [Trust, safety and privacy](#trust-safety-and-privacy)
12. [Working agreements](#working-agreements)

---

## What JBJ is

The Jamnagar Baloch Jammat is a scattered family: Mombasa and the coast, Nairobi, the Gulf, the UK and beyond. WhatsApp groups hold the chatter, but they cannot hold the things that matter most — who is a verified member, what the committee has decided, which project still needs funding, who has given what, who needs help, and what happens next.

JBJ gives the family one private place for all of it:

- **Belonging.** Every member is invited, verified and approved before a profile appears.
- **Gathering.** A private feed, notices, polls, a shared calendar and messages that stay in the family.
- **Giving with a destination.** Projects, Sadaqah and Zakat — each gift recorded against one fund, with a receipt. Zakat is a separate fund and can never pay for projects or administration.
- **Records.** An append-only giving ledger, clear committee roles, and an audit trail for every privileged action.

**What JBJ is not:** a public social network, a payment processor, a generic dashboard painted in the family colours, or a small website project. It is a member platform with identity, money, private data, moderation and an administration back office.

**The shape of the work is honest:** a family platform is judged by whether people trust it with the small things — a du'a, a photo, a question, a £10 gift — not only the big campaigns. The screens earn the first click; the plumbing earns the second year.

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
| **Member** | Directory, projects, notices, events, polls, own giving | Give, RSVP, vote, post, comment, message, update own profile |
| **Committee** | Everything a member sees, plus approvals and content | Approve members, publish notices, manage events, moderate content |
| **Treasurer** | All funds, donations, receipts, reconciliation | Confirm, refund, export, reconcile, publish financial updates |
| **Super admin** | Everything, including settings and audit | Roles, platform settings, security, recovery, integrations |

Least privilege is a rule, not a preference: the person who publishes an announcement does not automatically see the Zakat ledger, and the committee never sees an individual's Zakat detail. Every role sees enough to serve and nothing more.

### The member journey

The first five minutes decide everything. There is no open registration.

1. **Invitation** — a committee member invites by phone or link.
2. **Verification** — a one-time code confirms the number; the name is checked against the family list.
3. **Approval** — the committee confirms the person; only then does a profile appear.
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

Both surfaces share one backend, one database and one typed contract. There is no second system to maintain.

### Product map

| Web route | Screen | What it answers |
|---|---|---|
| `/` | **Home** | What is happening now, when is the next prayer and event, and what can I do next? |
| `/community` | **Community** | The private family room: notices, posts, photos and polls |
| `/directory` | **Directory** | Who is in the family, which branch and household, and how to reach them if they choose |
| `/projects` | **Projects** | What the family is building together and how far along each project is |
| `/projects/:id` | **Project** | What is this, how much is left, what happens to my money? |
| `/events` | **Events** | Islamic dates, committee meetings and family gatherings on one calendar, with RSVP |
| `/give` | **Give** | Zakat with a clear calculator, Sadaqah causes and project giving |
| `/messages` | **Messages** | One-to-one and group conversations within the family |
| `/notifications` | **Notifications** | Everything the Jammat has shared with you, in one centre |
| `/profile` | **Profile** | A member's identity, household, giving history and privacy |
| `/admin` | **Administration** | The committee's desk: approvals, reports, finance and audit |

Three journeys hold the product together:

- **Member:** notice → event → RSVP → reminder.
- **Giving:** project → amount → M-Pesa or card → receipt.
- **Committee:** request → approval → audit.

---

## What is built today

The web application is a complete, clickable shell with every screen above, running on local mock data so that design and flows can be reviewed before the backend exists.

- Every route renders and is responsive from 390px to wide desktop.
- Working in-browser interactions: Zakat calculator with silver and gold nisab, Sadaqah and project giving, Give review modal, RSVP state, event selection, directory search and filters, community post composer with likes and saves, message composer, admin approvals, notification read state.
- **Nothing is persisted yet.** There is no API, authentication, database or real payment in this repository at this stage. Mock members are fictional.

What is deliberately not here yet: the NestJS API, Prisma schema, invite-only auth, media pipeline, real payments and the Android app. They are the next milestones, not omissions.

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
- **Shell.** A labelled 204px sidebar from 900px upward, with a slim top bar carrying search, Give, notifications and the member avatar. Below 900px the sidebar gives way to a five-tab bottom navigation bar. There is no manual sidebar collapse.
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
- **Calendar.** Previous and next month move the grid with a directional slide and fade, and the month header updates with it. Hijri dates are computed from the tabular Islamic calendar anchored so 12 December 2026 = 2 Rajab 1448 AH, so the whole year can be browsed without a lookup table.
- **Count-up (animation 1).** The three home figures and the project spotlight percentage count up from zero over 820ms on mount, ease-out, with the progress bar filling alongside.
- **Gift seal (animation 2).** On a confirmed gift the emerald ring draws itself, the tick follows 250ms behind, and a soft echo ring fades outward.
- **Emblem draw (animation 3).** On the first load of a session the JBJ emblem draws its four strokes in sequence, once. Hidden copies (sidebar on mobile, topbar on desktop) do not spend the draw.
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
  Web app — Vite + React 19 (the desk)          Android — Expo, later (the pocket)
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
  PostgreSQL 16 — source of truth, ledger integrity, full-text search
  Redis 7 — rate limits, queues, sessions, socket adapter
  Worker — email, SMS, push, media jobs, reminders
  Media — local Docker volume + Sharp variants (R2 behind the same seam at growth)
        │
        ▼  webhooks, signed and idempotent
Providers
  Daraja (M-Pesa STK / C2B) · Pesapal (M-Pesa + cards) · Stripe (cards, phase 2)
  FCM (push) · email · SMS
```

### The settled stack

| Layer | Decision | Why |
|---|---|---|
| **Repo** | pnpm workspaces + Turborepo-ready layout: `apps/web`, `apps/api`, `packages/shared`, `packages/ui` | One type-safe brain for web, API and later mobile |
| **Web** | Vite + React 19 + TypeScript, React Router, Tailwind CSS v4. TanStack Query, React Hook Form and Zod join with the API | Static, fast, no SSR to maintain |
| **Design** | Tailwind v4 `@theme` JBJ tokens, self-hosted Cormorant Garamond / Manrope / Amiri, accessible primitives restyled to JBJ | Exact palette and type, accessible by default |
| **API** | NestJS modular monolith, OpenAPI → generated client, class-validator at the edge, Zod in shared packages | Guards, queues, sockets and payments stay organised as it grows |
| **Data** | PostgreSQL 16 + Prisma (one pinned version), Redis 7, BullMQ, Sharp media variants | Ledger integrity, full-text search and jobs without heroics |
| **Auth** | HttpOnly session cookie (web), rotating refresh token (mobile), Argon2id, phone OTP, 2FA for privileged roles, RBAC + audit | One authority. No tokens in localStorage |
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
- **Channels behind ports.** Daraja (M-Pesa), Pesapal and Stripe each implement the same payment-channel interface. A **manual Paybill / Till / bank mode** is a first-class channel for v1: the member pays from their phone or bank, submits the reference with "I have paid", and the treasurer confirms it against the statement. Confirmation posts the ledger entry and issues the receipt.
- **Signed, idempotent webhooks.** Provider callbacks are verified, de-duplicated and processed through an outbox so a retried webhook can never double-credit a fund.
- **Receipts by email.** Every confirmed gift produces a receipt; a pending gift is never left in limbo.
- **The Zakat calculator** takes cash, bank balances, gold, silver, investments, business assets, money owed to the member, and deductible liabilities. Nisab is shown with its source — silver or gold basis, the metal price and the date checked.

### Identity and access

- **Invite-only.** No public sign-up form. A committee member invites by phone or link.
- **Phone OTP** confirms the number; the name is checked against the family list; committee approval completes the door.
- **Web sessions** are HttpOnly, `Secure`, `SameSite` cookies. No tokens in localStorage, no tokens in URLs.
- **Mobile sessions** use a rotating refresh token stored in the platform keystore.
- **Passwords** are hashed with Argon2id; privileged roles can enable 2FA.
- **RBAC** is enforced server-side by guards on every route; the client only reflects what the API allows.
- **Audit** records actor, action, target and time for every privileged change — who approved whom, who changed an amount, who published or deleted something.

### Media

- Uploads are stored outside the web root and served only through the API, so private photos stay private.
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

## Repository layout

```
jbj-platform/
├─ apps/
│  └─ web/                  Vite + React 19 + TypeScript web application
│     ├─ public/            Self-hosted fonts (woff2), imagery, favicon
│     ├─ src/
│     │  ├─ components/     Layout (sidebar, topbar, bottom nav) and shared primitives
│     │  ├─ data/           Mock domain data used until the API exists
│     │  ├─ lib/            Motion helpers (count-up hook, reduced-motion check)
│     │  ├─ pages/          One component per route
│     │  ├─ App.tsx         Route table
│     │  ├─ main.tsx        Entry point
│     │  └─ index.css       Tailwind v4, @theme JBJ tokens, base typography and surface
│     ├─ index.html
│     └─ vite.config.ts
├─ packages/                shared/ and ui/ arrive with the API and the Android app
├─ qa/                      Local QA evidence and screenshots — git-ignored
├─ .gitignore
├─ package.json             Root scripts
├─ pnpm-workspace.yaml
├─ pnpm-lock.yaml
└─ README.md
```

Planned as the build progresses:

```
apps/
  api/                      NestJS modular monolith
  mobile/                   Expo Android app (later)
packages/
  shared/                   Zod schemas, types, shared constants
  ui/                       Shared design primitives
```

---

## Getting started

### Requirements

- **Node.js 20 or newer**
- **Corepack** (ships with Node) — pnpm 10.17.1 is pinned in `package.json`, so no global pnpm install is needed

### Run the web app

```bash
corepack pnpm install
corepack pnpm --filter @jbj/web dev        # http://127.0.0.1:5173
```

### Build and preview

```bash
corepack pnpm --filter @jbj/web build      # type-check and build to apps/web/dist
corepack pnpm --filter @jbj/web preview    # serves the build at http://127.0.0.1:4173
corepack pnpm --filter @jbj/web typecheck  # TypeScript only
```

If pnpm shims are enabled (`corepack enable`), the root scripts are shorter:

| Script | What it does |
|---|---|
| `pnpm dev:web` | Start the Vite dev server on port 5173 |
| `pnpm build:web` | Type-check and production-build the web app |
| `pnpm preview:web` | Preview the production build on port 4173 |
| `pnpm typecheck:web` | Type-check without emitting |

The dev and preview servers bind to `127.0.0.1`. The web app reads only local assets and fonts; it makes no network calls while the API does not exist.

### Where to look first

- `apps/web/src/index.css` — the design tokens, fonts and base surface
- `apps/web/src/components/ui.tsx` — emblem, avatar, button, pill, card, progress, chips
- `apps/web/src/components/Layout.tsx` — sidebar, top bar, bottom navigation, content column
- `apps/web/src/App.tsx` — the route table
- `apps/web/src/pages/` — one file per screen

---

## Roadmap

The build moves in phases, each one shippable and reviewable on its own.

| Phase | What ships | Status |
|---|---|---|
| **1. Shell and design system** | Tokens, fonts, emblem, sidebar/top bar, bottom nav, shared primitives, responsive shell | Done |
| **2. Every screen, mock data** | All eleven screens clickable in the browser with realistic local state | Done |
| **3. Motion and interaction polish** | Motion tokens, press feedback, page rise, nav indicators, sheet spring, count-up, gift seal, emblem draw, direction-aware Give steps, calendar month transitions | Done |
| **4. API, database and media** | Prisma schema, NestJS modules, invite-only auth with OTP and RBAC, audit trail, Sharp media pipeline, manual Give reconciliation | Next |
| **5. Payments and launch** | Daraja and Pesapal channels, receipts, backups, monitoring, user acceptance testing with real members | Planned |
| **6. Android** | Expo app sharing `packages/shared`, push notifications, deep links, offline tolerance | Planned |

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
- **Design.** New UI uses the JBJ tokens and primitives in `ui.tsx` before inventing new ones. If a screen could belong to any generic app, it is not finished yet.
- **Documentation.** The README is the only Markdown tracked in this repository; notes, working documents and QA screenshots stay local and git-ignored.
- **Review.** Every design change is checked at desktop, tablet and mobile widths before it is merged.

---

*Jamnagar Baloch Jammat — built with care, verified at the door, and made to last.*
