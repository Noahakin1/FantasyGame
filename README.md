# TradeOrbit

A daily fantasy football game that runs locally or on Vercel with Supabase. Make seven trade decisions, earn up to 7,000 accuracy points, and fly from Earth toward the edge of the universe.

## Run locally

Use **Node.js 22.13 or newer** (Node 24 recommended). SQLite uses Node’s built-in `node:sqlite`, so no database service or native SQLite installation is needed.

```sh
npm install
npm run dev
```

Open **http://localhost:3000**. The development server binds to loopback. No API keys, accounts, fonts, or image downloads are required for the bundled game.

```sh
npm run build
npm start
```

Production mode runs on the same address and disables `/admin` and its API routes. The API uses the Node runtime. Local SQLite requires persistent writable disk; hosted deployments use PostgreSQL instead.

## Deploy to Vercel with Supabase

1. Create a Supabase project. Open **Connect → Transaction pooler** and copy its PostgreSQL connection string (normally port **6543**).
2. Replace the password placeholder with your **database password**, not an API key. Percent-encode reserved characters in the password. If you forgot it, reset it in Supabase's database settings.
3. In **Vercel → Project → Settings → Environment Variables**, add **`DATABASE_URL`** with that complete connection string. Enable **Production** and any Preview environments that should use the same database. Use a separate database/project for isolated previews if needed.
4. Deploy the latest commit, or redeploy after changing the environment variable. Environment changes do not change an already running deployment.
5. Open the site. The first API request creates the private **`tradeorbit`** schema, all tables and indexes, and the demo valuation snapshot automatically. No manual SQL setup or table creation is required.

Example shape (use the actual host and project reference supplied by Supabase):

```dotenv
DATABASE_URL=postgresql://postgres.PROJECT_REF:ENCODED_PASSWORD@POOLER_HOST:6543/postgres
```

Do **not** prefix this variable with `NEXT_PUBLIC_`. The app connects exclusively from its server routes, so Supabase's publishable/anon and service-role API keys are not needed. Keep `tradeorbit` out of Supabase's exposed Data API schemas. It is private by default and does not use the public schema.

The adapter uses TLS, a small connection pool, and `prepare: false` for compatibility with the transaction pooler. Serializable transactions and uniqueness constraints protect concurrent answers and daily attempts. The original SQLite backend remains the default when running locally without `DATABASE_URL`.

Vercel cannot host a persistent local SQLite file. Setting `TRADEORBIT_DB` to `/tmp` would lose or split games across function instances, so the app deliberately requires `DATABASE_URL` on Vercel instead of using that workaround. A missing connection now returns a setup message instead of the `/var/task/data` filesystem error.

## Play

- Select Redraft PPR, Dynasty 1QB, or Dynasty Superflex. Values never fall back across formats.
- Daily missions contain value matching, a trade decision, a player comparison, a two- or three-player package, ranking, a missing piece, and an auction.
- Every question has 30 seconds. Submit an answer, inspect the benchmark, and continue when ready. The next timer starts when you continue.
- A refresh, closed tab, or navigation does not reset a running timer. The server records an expired question as unanswered when the flight is recovered. Unstarted questions do not silently expire while on an answer reveal.
- Each format has one official daily attempt per local profile. A repeat launch resumes that attempt or displays its result. Unlimited practice uses separate seeds and does not affect daily statistics.
- Ranking supports drag-and-drop, up/down buttons, and keyboard dragging (Space, arrows, Space).
- Sound starts muted. Sound and reduced-motion preferences persist in local storage. The system reduced-motion preference is honored on first use.

Scores, deadlines, snapshots, daily missions, answers, community votes, and statistics live in SQLite locally or PostgreSQL when `DATABASE_URL` is configured. Local storage holds preferences, the latest session ID, and unfinished player selections. An HTTP-only, same-site cookie identifies the browser profile. The server is authoritative for scoring, duplicate submissions, and deadlines.

## Data: explicitly a demonstration by default

The included **120-player** roster contains original, hand-authored **demonstration values**, with historical metadata dated **August 1, 2025**. These are **not live market values**, and historical teams/injuries may differ from today. Source labels and timestamps are visible in the game. There are no fabricated community votes, league users, or global rankings.

See [the provider research](docs/DATA-SOURCES.md) for the investigated sources, documentation, licensing observations, and integration decisions. The application does not scrape KeepTradeCut or FantasyPros or call an undocumented FantasyCalc endpoint.

`src/lib/providers.ts` defines a replaceable `ValuationProvider`. A permitted feed can be configured in `.env.local`:

```dotenv
VALUATION_FEED_URL=https://your-licensed-provider.example/values.json
VALUATION_FEED_SOURCE=Your permitted provider name
```

The configured feed must serve the import schema described below over HTTPS. Refresh is manual in `/admin`, has a timeout, and preserves the existing snapshot on failure. Provider-specific conversion belongs in an adapter, not in the scoring engine.

The optional Sleeper metadata refresh uses its documented `/v1/players/nfl` endpoint, caches responses for 24 hours, and is intended for the API’s permitted noncommercial use. Metadata joins use a supplied Sleeper ID first, or a unique normalized name plus position; matched Sleeper IDs are then stored without changing the canonical player ID. Metadata refresh never replaces trade values. Player headshots are displayed only if the import supplies an HTTPS URL that you have permission to use. Original initials are the offline fallback.

## Import CSV or JSON

Open **http://localhost:3000/admin** in development. Export the existing dataset for a complete template, or upload/paste your own data. Supply source attribution and an honest data timestamp. An import creates an immutable snapshot; it does not rewrite previously generated questions.

```csv
id,name,position,team,redraftValue,dynastyValue,superflexValue,lastUpdated
provider:123,Example Player,WR,BUF,5000,6500,5900,2026-12-01
```

The same keys are accepted in a JSON array or `{ "players": [...] }` object. Optional keys: `age`, `sleeperId`, `imageUrl`, `injuryStatus`, `positionalRank`, `overallRank`, and `active`. Positions: QB, RB, WR, TE. Team aliases such as JAC are normalized. IDs must be unique and stable. Values must be positive finite numbers; fractional values are preserved. A missing format-specific value makes that player ineligible in that format; it does not inherit another format’s value.

Use at least 24 eligible players per supported format, with a sufficiently broad distribution of values. The engine validates solvable matching/packages/missing pieces, affordable auctions, and sufficiently separated binary comparisons. A small or unsuitable dataset returns a useful error rather than an arbitrary question. Inactive players are excluded; injured players with a provider value remain eligible and show their injury designation.

## Scoring and daily consistency

Matching uses the requested `round(1000 * exp(-4 * abs(submitted - target) / target))`. The default package multiplier is 0.90 for any side containing multiple players. Auctions add raw player values: a package at or below budget earns `round(1000 * sum / budget)`; over-budget packages earn zero. Rankings score the fraction of correctly ordered pairs, with equal-value pairs accepted in either order. Expired/unanswered questions score zero. There is no speed bonus.

Daily decision questions require at least a 12% calculator preference. Close manually authored trades award 500 points for the nonpreferred choice and 1,000 for the preferred choice. Reveals explain that a calculator preference is not an objective roster decision. Average valuation error covers answered matching/package/missing-piece/auction questions; “perfect answers” means 1,000 points.

Distance is separate from accuracy: by default, each point produces 12 stylized **orbit km**. Milestones advance every 500 points through the requested 15 destinations. Neither distances nor travel times are scientifically scaled.

Daily seeds use the **America/New_York** calendar date, format, and locked snapshot ID. Both databases enforce one daily challenge per date/format and one official attempt per profile/challenge. Scoring parameters are locked with the challenge. Updating the active snapshot/settings affects future challenges only. Midnight calculations account for daylight saving transitions. Weekly rankings begin Monday in New York and sum real completed daily scores.

Community consensus is experimental and available through custom practice scenarios. It uses calculator scoring until at least five distinct real local profiles establish a non-tied preference. Once sufficient votes exist, a new flight locks that sample for scoring; later votes do not change its benchmark. Votes are deduplicated by local profile and scenario. No sample is synthesized.

## Local development tools

`/admin` provides player/value inspection, JSON/CSV imports and exports, manual feed and Sleeper refresh, cached-snapshot metadata, deterministic daily generation with question previews, custom trade/consensus scenarios, scoring controls, completed-flight inspection, progression/warp previews, and a confirmed local-history reset. Admin routes require development mode and a loopback host; cross-origin mutations are rejected. The default dev/start scripts bind only to `127.0.0.1`.

The database is created at `data/tradeorbit.sqlite`. Override its location with `TRADEORBIT_DB`. History reset preserves imported snapshots and settings. Back up the SQLite database and its WAL while the server is stopped, or use SQLite’s backup tools while running.

## Verification

```sh
npm run typecheck
npm test
npm run build
```

The automated engine/persistence tests cover the scoring curve, deterministic and achievable generation across a month in every format, duplicate-player prevention, CSV/JSON validation, metadata joins, fuzzy search, daylight saving boundaries, locked snapshots, official-attempt uniqueness, server deadlines, duplicate submissions, and separation of practice statistics. PostgreSQL integration tests run against the real PostgreSQL engine provided by PGlite, exercise complete flights and statistics updates, and require no cloud credentials. They do not test the Supabase network/password configuration itself.

With the dev server running, browser tests are available:

```sh
npx playwright install chromium
npm run test:e2e
```

Browser coverage includes an entire seven-question daily flight, draft/refresh recovery, clipboard results, stats, local rankings, mobile search/filters/layout/preferences, admin validation, question previews, and custom scenario launch. Browser tests create real **test profiles and flights in the configured local database**. Use a separate `TRADEORBIT_DB` for test runs if you have scores you want to keep. Screenshots/traces are written to ignored `test-results/`.

## Architecture

```text
src/lib/types.ts        Shared domain contracts
src/lib/providers.ts    Provider interface, imports, metadata adapters
src/lib/database.ts     Schema initialization, snapshots, settings, transactions
src/lib/storage.ts      Local SQLite / hosted PostgreSQL adapters
src/lib/generator.ts    Seeded generation and question validation
src/lib/scoring.ts      Pure scoring and answer validation
src/lib/service.ts      Sessions, deadlines, daily locks, stats, leaderboards
src/lib/game-config.ts  Formats, New York dates, milestones, sharing
src/components/space.tsx       Procedural SVG/Canvas environment
src/components/questions.tsx  Reusable question types
src/app/api/[...path]/route.ts Local HTTP application boundary
```

The schema has players, valuation snapshots, challenges, questions, local users, sessions, answers, player statistics, votes, leaderboard entries, settings, and custom scenarios. JSON payloads preserve immutable challenge/snapshot contracts; key relationships and uniqueness are enforced relationally. Both storage adapters preserve the same provider, generation, scoring, and frontend contracts. Authentication can replace the cookie-based identity at the API boundary. Existing local SQLite game history is not automatically transferred to a new Supabase database.

## Known limits

- This is a local MVP. Clearing cookies or creating another browser profile creates another identity; it is not a global anti-cheat or authentication system. Local administrators can inspect values and reset history.
- No live valuation subscription is bundled. The import/feed system is operational, but a production market-value source needs verified permission and format mappings. Two-QB data is not silently treated as superflex data.
- Imports are whole snapshots; combine your permitted data into one import if different sources cover different formats. Archived snapshots remain available to existing daily missions.
- The 120 demonstration players are the complete searchable eligible demo database, not every current NFL player. Larger permitted imports expand the search universe.
- Daily challenges are generated lazily on first launch or admin generation. The next date uses the active snapshot at generation time. An unfinished previous-day flight remains recoverable by its URL; each new date has its own official flight.
- Sound uses synthesized browser audio. All space illustrations are original procedural SVG/CSS/Canvas; no proprietary game artwork is included.
- Native `node:sqlite` may print an experimental-feature notice on some supported Node releases. Supabase deployments use the hosted PostgreSQL adapter. Production authentication and rate limiting remain future work; browser profiles are anonymous, not verified accounts.
