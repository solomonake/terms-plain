# Termsplain site

The Next.js site. Start the backend first, then:

```sh
npm ci
npm run dev
```

Open http://localhost:3000.

## Settings

All are optional. Put them in `frontend/.env.local`.

| Name | What it is for |
|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | Where the backend is. The default is `http://localhost:4000` |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project, for sign-in and the Exit Board |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The public key of that project |

## Exit Board

Listings live in Supabase. To set it up, create a project, open its SQL editor
and run [`supabase_setup.sql`](../supabase_setup.sql). The rules in that file
decide who can do what:

- Anyone can browse active listings.
- You must sign in to post, and you can only change or delete your own.
- Deleting hides a listing. The row stays, marked `deleted`. This needs the
  "read their own listings" rule in `supabase_setup.sql`. Without it the
  database refuses.

Listings are posted by users and are not checked by anyone.

## Tests

```sh
npx playwright install chromium
npm test
```

## Fonts

Space Grotesk is served from `src/app/fonts/space-grotesk/`.
