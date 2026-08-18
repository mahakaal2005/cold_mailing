# Remote Jobs Dashboard — Phase 1 Design

Status: approved by user, 2026-08-18
Supersedes/extends: existing "Internship Radar" build in `workspace.zip`

## Context

An existing full-stack app (React/Vite frontend, Node/Express backend, JSON-file
storage) already implements: job scraping from several sources, a companies
pipeline, multi-step email sequences with SMTP sending, and optional AI-personalized
email generation. It was scoped to Android internship outreach specifically.

We are re-scoping and re-planning this from scratch, in phases, broadening it into
a general remote-jobs dashboard + cold-email tool. The existing code is reused
wherever it fits rather than rewritten.

## Phase 1 goal

Get as many real remote job postings as possible (internship + full-time +
contract, not just Android) onto a single dashboard, filterable, with a simple
apply-tracking + bulk-cold-email workflow. No AI/LLM matching yet — that's a later
phase.

## Scope & data model

- One unified job feed across all posting types and all sources — no artificial
  separation between "internship" and "job."
- **Pipeline entity is the posting, not the company.** A `Posting` is the
  primary tracked object: `{ id, companyId, title, tags, stack, source,
  listingUrl, applyUrl, postedAt, status }`. Status per posting:
  `new → applied → emailed → replied/rejected`.
  - `applied` is set **manually** by the user after using the company's own
    posting/application form directly (`applyUrl`). The app never auto-applies
    — it only tracks that the user did.
  - Marking `applied` does **not** gate emailing. It's a signal for future
    follow-up sequencing, not a lock.
  - Two postings from the same company (e.g. Android Intern + Backend Intern
    at Acme) are tracked and emailed **independently**. This is a schema
    change from the existing company-level `store.js`/`routes/companies.js`
    model, not a drop-in reuse — see Architecture below.
- `Company` becomes a lighter reference entity keyed by normalized domain:
  `{ id, name, domain, verifiedEmails[], guessedEmails[] }`, resolved once per
  domain and attached to every posting from that company. Email
  resolution (Hunter.io + MX + Kickbox, same as today) runs per **company**,
  not per posting, so it isn't repeated for every role at the same company.
- A **bulk "cold email all"** action works on any selection (all postings, a
  filtered subset, or specifically ones marked `applied`) independent of
  status. Sends are capped at a **configurable daily limit, default 45
  (range 40–50)**, with randomized jitter — same throttle mechanism as today's
  mailer, carried forward explicitly rather than assumed.
- Filtering: by tag, technology/stack keyword. Resume-based filtering is a later
  phase (see below).

## Architecture

We're moving off the current flat `routes/` + `research/` layout to a
**feature-based, modular architecture** on both sides — same philosophy as
Android MVI/clean architecture: unidirectional data flow, features isolated
behind clear interfaces, no cross-feature reach-into-internals. This is a
deliberate restructure, not a "reuse unchanged" — existing logic (scrapers,
mailer, store) is migrated into it, not rewritten from scratch.

**Backend — feature modules, each with adapter → service → store layers**

```
backend/src/
  features/
    discovery/       # sourcing postings
      adapters/       # one file per source: feed-based + firecrawl-based
        feeds/         (weworkremotely.js, workingNomads.js, ...)
        firecrawl/      (remoteHabits.js, wellfound.js, ...)
        ats/, internshala.js, hn.js, ...   # existing scrapers, moved as-is
      normalize.js     # maps every adapter's raw output -> canonical Posting shape
      dedupe.js        # cross-source dedup (existing util.js logic, extended)
      service.js       # orchestrates adapters in parallel, per-source try/catch
      routes.js
    postings/         # the pipeline: status, apply-tracking
      store.js         # posting-level persistence
      service.js
      routes.js
    companies/        # lightweight domain-keyed entity + email resolution
      resolveEmail.js  # Hunter.io + MX + Kickbox, run once per domain
      store.js
      service.js
    email/            # sequences, bulk send, daily cap + jitter
      mailer.js         # existing mailer.js, moved as-is
      service.js
      routes.js
    ai/               # deferred-phase personalization (ai.js, moved as-is)
    settings/, auth/  # existing modules, moved as-is
  shared/
    store/            # underlying persistence primitive (JSON-file today)
    http/, config/
```

- Each feature exposes only `service.js` + `routes.js` to the outside;
  adapters/store internals are private to the feature. `discovery` never
  imports from `postings` directly — it emits normalized postings, and
  `postings.service` is what persists them, so sourcing and pipeline-state
  stay independently testable/replaceable.
- Existing scrapers (ATS boards, Internshala, HN, Remotive, RemoteOK,
  Himalayas, Jobicy, Arbeitnow) move into `discovery/adapters/` unchanged in
  logic — only relocated.
- New sources split by acquisition method:
  - **Feed/API adapters**: We Work Remotely, Working Nomads, DailyRemote,
    Startup Jobs, AI Jobs, Web3 Career, Crypto Jobs List, Y Combinator Jobs,
    Braintrust, Peerlist, SimplyHired, Jobspresso — verify feed availability
    per-site during implementation; fall back to Firecrawl if a claimed feed
    doesn't hold up.
  - **Firecrawl adapters** (scrape/crawl/map instead of hand-rolled HTML
    scraping): RemoteHabits, Remote4Me, Pangian, Remotees, RemoteCrew, Europe
    Remotely, RemoteLeaf, NoDesk, SkipTheDrive, JustRemote, Wellfound,
    Remote.co, FlexJobs, Virtual Vocations, Outsourcely, and similar
    feed-less sites. Budget: 20k Firecrawl credits available — generous, but
    every adapter still caches its last successful crawl with a TTL (default
    6h) so a manual "refresh dashboard" click doesn't re-burn credits
    needlessly; scheduled runs (below) respect the same cache.
  - **Excluded from Phase 1**: freelance/gig marketplaces (Upwork, Fiverr,
    Toptal, Freelancer, PeoplePerHour, Guru, Workana, Truelancer, Codeable,
    Lemon.io, A.Team, Crossover, Contra, Arc, Gun.io) — different data shape
    (gigs, not postings). LinkedIn — excluded, ToS risk around scraping;
    revisit only via official API/partner access if ever needed.
- **Discovery scheduling**: runs on both a manual "Run Discovery" trigger and
  a background interval (default every 4h), sharing the same per-adapter
  cache/TTL so scheduled runs stay cheap.
- **Email resolution** (`companies/resolveEmail.js`) runs for every new
  company domain surfaced by discovery, not just the original ~108 ATS
  companies — this is what makes "cold email all" actually have addresses to
  send to for the new sources.
- Storage stays JSON-file for Phase 1 (`shared/store/`) — flagged as a scaling
  risk given the target volume (thousands of postings across 20+ sources);
  first candidate to swap for SQLite if write contention or file size becomes
  a real problem, but out of scope to pre-build now.

**Frontend — feature modules with MVI-style unidirectional flow**

```
frontend/src/
  features/
    discovery/    # Intent: run/filter -> reducer -> State -> View
    postings/     # the unified dashboard: list, filters, apply-toggle, bulk email
    companies/
    email/
    settings/
  shared/
    api/, components/, state/   # generic reducer/store helper
```

- Each feature owns a single reducer-driven state container (Intent → reducer
  → State → View), replacing ad hoc `useState` scattered across the current
  page components. User actions (filter change, mark-applied, select-for-bulk-
  email) dispatch intents; the reducer is the only thing that mutates state;
  the view is a pure function of state.
- The existing Discovery/Companies/Email pages are restructured into
  `features/postings` (the new unified dashboard: job list, tag/stack/keyword
  filters, "Applied" toggle, "Cold email all" bulk action) and
  `features/email` (sequence editor, send), rather than kept as-is.

## Deferred to later phases

- Resume upload + parsing.
- AI/LLM-based semantic match-and-rank of postings against the resume (`ai.js`
  already has multi-provider LLM key support to build on).
- AI-personalized cold email generation per company/role (`ai.js` partially
  implements this already) — reuse once resume matching lands.

## Testing

- Each `discovery/adapters/*` module gets a smoke test asserting it returns
  well-formed postings (title, company, domain, url, source) without erroring
  when the upstream is reachable, and returns `[]` (not a throw) when it
  isn't.
- `dedupe.js` gets unit tests covering: same posting via two sources, same
  company/domain with genuinely different roles (must NOT merge), and
  near-duplicate title variants.
- `companies/resolveEmail.js` gets a test confirming it's called once per
  unique domain even when multiple postings share that domain (no redundant
  Hunter.io/Kickbox calls).
- `email/service.js` gets a test asserting the daily cap (40–50, configurable)
  is enforced across a bulk send that targets more postings than the cap.
- Manual verification: run discovery, confirm postings land in the unified
  dashboard, confirm filters narrow results correctly, confirm "applied"
  marking and bulk cold-email both work end-to-end against dry-run mode before
  live sending, confirm a bulk send stops at the daily cap.

## Error handling

- Per-adapter failures must not block other adapters — `discovery/service.js`
  runs all adapters in parallel with per-adapter try/catch (same pattern as
  today's `research/index.js`, relocated) so one broken source never kills a
  discovery run.
- Firecrawl failures (rate limit, site down, blocked) degrade gracefully: log
  and skip that adapter for the run, serve the last cached result if one
  exists within TTL, rather than failing discovery entirely.
- Email resolution failures (Hunter.io down, no MX record) leave a company
  with no usable email — its postings stay eligible for `applied` tracking but
  are excluded from "cold email all" with a visible reason in the UI, not a
  silent drop.
