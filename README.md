# Kuo

A campus social app for Ghanaian university students — a feed (Kasa), communities (Kuo), events, stories, DMs, and voice channels, built on Expo/React Native + Supabase.

## Requirements

- Node 22 (see `.nvmrc`)
- [Supabase CLI](https://supabase.com/docs/guides/cli) (`brew install supabase/tap/supabase`)
- Docker Desktop, running — the Supabase CLI uses it to run the local Postgres/Auth/Storage/Realtime stack
- Xcode (iOS simulator) and/or Android Studio, if you want to run on a simulator/emulator rather than a device via Expo Go / a dev build

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the env template and fill in real values (see [Environment variables](#environment-variables) below):

   ```bash
   cp .env.example .env.local
   ```

3. Link this repo to your Supabase project and push the schema (see [Database](#database) below).

4. Start the dev server:

   ```bash
   npx expo start
   ```

   From the CLI output you can launch a [development build](https://docs.expo.dev/develop/development-builds/introduction/), the iOS simulator, an Android emulator, or Expo Go.

The app lives in `src/app` (Expo Router file-based routing) — not `app/`, despite what a stock Expo README says.

## Environment variables

Set these in `.env.local` for the app itself (see `.env.example`):

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable/anon key — safe to ship in the client, RLS is the real boundary (see [Security model](#security-model)) |
| `EXPO_PUBLIC_UNIVERSITY_EMAIL_DOMAIN` | Email domain gating signup (e.g. `st.university.edu.gh`) |
| `EXPO_PUBLIC_WEB_URL` | Base URL of the deployed web share-page build, used for share links |

Voice channels (`src/lib/voice-channels.ts`) go through a Supabase Edge Function (`supabase/functions/mint-livekit-token`) rather than talking to LiveKit directly from the client, so the LiveKit secret never ships in the app. Set these as *Supabase project secrets* (`supabase secrets set`), not in `.env.local`:

| Secret | Purpose |
| --- | --- |
| `LIVEKIT_API_KEY` | LiveKit API key |
| `LIVEKIT_API_SECRET` | LiveKit API secret |
| `LIVEKIT_URL` | Your LiveKit server URL |

## Database

All schema is defined as sequential, numbered SQL migrations in `supabase/migrations/` — there's no ORM. Every RLS policy, SECURITY DEFINER function, view, and trigger the app depends on lives there, in order; read the file headers before touching anything security-related, several document a real bug that was found and fixed live.

**Link to your project and push the schema:**

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

**Local development stack** (isolated Postgres/Auth/Storage/Realtime, replays every migration from scratch):

```bash
supabase start   # first run, or after stopping
supabase db reset  # re-applies every migration from 0001 forward against a clean local db
```

`supabase start` prints local API/DB URLs and keys — use those in a local `.env.local` if you want the app pointed at the local stack instead of a real project.

### Database tests (pgTAP)

`supabase/tests/` holds a pgTAP regression suite covering the security-critical paths in this schema: privilege-escalation guards (a user can't grant themselves the official/verified badge or a community owner role), the moderation-view access boundary, anonymous-post identity redaction, and DM/connection IDOR boundaries. Every file's header comment names the exact bug class it guards against.

Run it against the local stack:

```bash
supabase start        # if not already running
supabase test db
```

This is also what CI runs on every push/PR (`.github/workflows/ci.yml`) — a fresh Postgres, every migration replayed in order, then the full pgTAP suite. If a migration ever reintroduces one of these bugs, or a fresh environment can't even stand up the schema, this is what catches it before a human has to.

When adding a new privileged column, a new `security_invoker = false` view, or a new SECURITY DEFINER function: add a pgTAP test for it here. Every instance of "can a non-privileged user do X they shouldn't" found in this codebase so far has been the *same* underlying pattern (an UPDATE/INSERT policy with no column-level `with check`, or a view that bypasses RLS with no internal auth check) — assume the next one will be too, and test for it explicitly rather than relying on code review to catch it.

## CI

`.github/workflows/ci.yml` runs on every push and PR:

- `npx tsc --noEmit`
- `npm run lint` — see `eslint.config.js` for why a few React Compiler rules are downgraded to warnings rather than left as errors (they're structurally incompatible with this codebase's Reanimated usage, not real bugs)
- the full pgTAP suite above, against a freshly-provisioned local Supabase stack

## Project structure

- `src/app/` — screens, Expo Router file-based routing
- `src/components/` — shared UI components
- `src/hooks/` — data-fetching and stateful logic, one hook per feature area
- `src/lib/` — Supabase query/mutation helpers, kept thin (auth checks live in RLS/SECURITY DEFINER functions, not here)
- `src/types/database.ts` — generated Supabase types; keep in sync with the schema (`supabase gen types typescript --linked > src/types/database.ts`)
- `supabase/migrations/` — the schema, in order
- `supabase/tests/` — pgTAP regression tests
- `supabase/functions/` — Edge Functions (currently just LiveKit token minting)

## Security model

The client (including the anon key) is fully untrusted. Every read/write path is gated by Postgres RLS policies or SECURITY DEFINER functions in `supabase/migrations/` — never by anything in the app code. If you're adding a feature that touches a new table or a privileged field, the question to ask is "what stops an authenticated user from doing this to someone else's data via a raw API call, bypassing the UI entirely" — then write a pgTAP test proving the answer.
