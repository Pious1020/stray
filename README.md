# Stray

Campus lost & found.

Two sides, deliberately asymmetric:

- **Finders are anonymous and never asked for anything.** They see something left behind,
  photograph it, and the sighting is saved the moment the shutter closes. Target: under
  fifteen seconds, no install, no account, no typing.
- **Losers have an account and a standing report.** They describe what they lost; the report
  persists and is matched against every sighting that arrives afterwards. Before an exact
  location is released, an automated ownership check asks about details deliberately hidden
  from the listing.

Status: working prototype. It runs end to end locally with no configuration, but it has not
been deployed or used by real finders and losers. See "Not built yet" below.

## Stack

- Next.js 15 (App Router) and React 19, TypeScript, Tailwind CSS 4
- PostgreSQL through `pg`, or embedded PGlite when `DATABASE_URL` is unset
- Vercel AI SDK through AI Gateway (`openai/gpt-4.1-mini` for chat and vision,
  `openai/text-embedding-3-small` for embeddings), with a deterministic local mock
- Vercel cron hitting `/api/cron` hourly (`vercel.json`)

The full design, and the reasoning behind every decision, is in [DESIGN.md](./DESIGN.md).
The behavioural research those decisions rest on is section 19; the prompts that produced
it are in [`research/`](./research).

## Running it

```bash
npm install
npm run db:push     # apply the schema
npm run db:seed     # a plausible campus: 6 buildings, 18 sightings
npm run dev
```

**No configuration is required.** With no environment at all, Stray runs on an embedded
PGlite database written to `./.stray-data` and a deterministic mock model layer. Both are
real rather than stubbed: the mock produces hashed bag-of-words embeddings, so retrieval
ranking genuinely works, and grading really does compare answers against the answer key.
What it cannot do is look at a photograph, which is why the seed data carries its own
descriptions.

To use real models and a real database:

```bash
cp .env.example .env
# set AI_GATEWAY_API_KEY and/or DATABASE_URL
```

Everything degrades rather than breaks — if a model call fails, that call falls back to the
mock instead of taking the request down.

## Testing

```bash
npm test        # reset, seed, build, then six suites
npm run risk    # the pure one, no server or database needed
```

The suites assert behaviour rather than status codes: that a plausible guesser is refused and
told nothing, that a reserved item is invisible to everyone but its claimant, that silence on
a claim is never counted as a recovery, that no high-risk item is ever offered as claimable,
and that the empty state renders and never tells anyone to check back tomorrow.

They mutate seeded data, so `npm test` owns the reset. PGlite holds its directory in one
process — stop the dev server before running scripts, or set `DATABASE_URL`.

## Layout

```
app/
  page.tsx              router screen: found something / lost something
  f/                    finder flow — shoot, then confirm
  search/               loser flow — one prompt, staged retrieval, results or empty state
  claim/                ownership check
  resolved/             recovery, and the pay-it-forward ask
  item/                 an item and its movement chain
  api/
lib/
  db/schema.sql         the whole data model, commented
  matching.ts           retrieval, in both directions
  ai/                   typed model interface, real impl, deterministic mock
  copy.ts               every user-facing string
  policy.ts             attempt limits, thresholds, decay, high-risk categories
scripts/
  push · seed · sweep · smoke
```

## Three things worth knowing before changing anything

**A sighting is an observation, not an inventory entry.** Nothing in this system knows where
any object *is* — only where someone *saw* it, and when. Items move, and none of the people
who move them are on the network. An **item** is an inferred cluster of sightings. Any change
that treats a record as "the item is here" will make the product lie to users. See DESIGN 4.

**`lib/copy.ts` is a research output, not placeholder text.** Several obvious-sounding
improvements are actively harmful, and DESIGN 19.7 lists them with citations — reassuring
people the QR code is safe measurably *reduces* engagement, "check back tomorrow" hands the
monitoring burden back to a stressed person, and the identifiable-victim framing failed
preregistered replication. Read section 19 before rewording anything.

**The failure mode is capture, not copy.** Before optimising anything on the loser side,
confirm the launch gate in DESIGN 19.10: that a meaningful fraction of reported-lost items
eventually produce a sighting at all. If most misses are "nothing ever entered the database",
every screen in here is rearranging furniture.

## Not built yet

Deliberate omissions, each with a reason in DESIGN.md:

- **Desk-side tooling** for building lost-and-found staff (16.9)
- **Contested claims** — two people passing on a generic item (12.6)
- **Junk filtering** — everything is stored, unfiltered, until junk is actually observed (9.4)
- **Real photo storage** — files go to `.stray-data/uploads`; swap `lib/storage.ts` for Vercel
  Blob before deploying anywhere with an ephemeral filesystem
- **Real notification delivery** — notifications are written to the database and rendered
  in-app; no email or push transport is wired up
