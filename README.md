# Termsplain

Paste a lease. See the clauses that could cost you, in plain words, with the
exact line each one comes from.

**[Try it](https://www.termsplain.com)** · [Backend notes](backend/README.md) · [Accessibility](ACCESSIBILITY.md)

![The Termsplain home page showing a late fee clause and what it means](docs/home.png)

Termsplain explains leases to renters. It does not give legal advice, and it
does not say whether a clause is legal.

## If the AI fails, it says so

People may act on what this app tells them about a lease, so a made-up answer
is worse than no answer.

- **No sample results.** If the AI cannot be reached or sends back nothing useful, the app answers with an error and asks you to try again. It never fills the gap with sample text.
- **Quotes are checked.** When an answer says which part of the lease it used, the server looks for those words in the lease. Quotes that are not there are dropped, and an answer with no real quote is not shown.
- **This does not prove an answer is right.** The AI can still misread a real quote. The page shows the words from the lease around it so you can check.
- **Risk flags do not come from the AI.** Ten written rules in [`flags.ts`](backend/src/flags.ts) look for things like early exit fees, automatic renewal and notice periods. Each flag shows the text that set it off.

The tests for this are in [`routes.http.test.ts`](backend/src/routes.http.test.ts)
and [`gemini.grounding.test.ts`](backend/src/ai/gemini.grounding.test.ts).

## What it does

- **Analyze:** paste a lease, get a short summary and the risk flags, then ask questions about it.
- **Explain:** paste one clause, get its meaning and questions to ask your landlord.
- **Exit Board:** signed-in renters can post a lease they want someone to take over.

## Run it

You need Node 20. Start the backend in one terminal:

```sh
cd backend
npm ci
npm run dev
```

Start the site in a second terminal:

```sh
cd frontend
npm ci
npm run dev
```

The backend listens on http://localhost:4000 and the site opens at
http://localhost:3000.

It runs without any keys, but the AI answers will say they are unavailable. To
turn them on, put `GEMINI_API_KEY=your_key` in `backend/.env`. The Exit Board
needs a Supabase project, described in [frontend/README.md](frontend/README.md).

## Test it

```sh
cd backend
npm test
```

The backend tests replace the AI with a stand-in, so they need no key and cost
nothing. They show how the app treats good and bad answers from the AI. They
do not measure how good the real AI's answers are.

## How it is built

| Folder | What is in it |
|---|---|
| `frontend/` | The site: Next.js and React |
| `backend/` | The API: Express and TypeScript. It holds the flag rules, the Gemini calls and the checks on what comes back |
| `supabase_setup.sql` | The Exit Board table and who may read or change it |

## What is not done

- You paste text. There is no PDF upload.
- Leases over 20,000 characters are cut off without a notice.
- No one has yet measured how often the AI's explanations are right.

## Licence

[MIT](LICENSE)
