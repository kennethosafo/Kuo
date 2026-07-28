# Kuo Web

The public web presence for Kuo — a campus social app for Ghanaian university students.

This is **not** the product and not a marketing site. It exists to serve:

- `/events/[id]` — public share pages for events created in the app, with Open Graph/Twitter card metadata so links unfurl nicely in chats and social feeds. Each page deep-links back into the app (`kuo://events/[id]`).
- `/privacy` and `/terms` — the legal pages required for App Store submission.
- `/og-fallback` — a generated branded OG image for events with no media of their own.

Event data is fetched server-side through a deliberately minimal public view
(`public_event_shares`) using the Supabase anon key — the same non-secret key shipped in the
mobile app bundle.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in SUPABASE_URL and SUPABASE_ANON_KEY
npm run dev
```

## Checks

```bash
npx tsc --noEmit
npm run lint
npm run build
```

## Deploy

Deployed on Vercel. No custom domain yet — absolute URLs (needed for OG images) are derived
from `VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL` at runtime (see `lib/site.ts`), so a plain
Vercel deploy works with no extra configuration beyond the two env vars above.
