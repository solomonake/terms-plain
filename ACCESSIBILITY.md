# Accessibility

Termsplain is a web app that explains lease clauses in plain English for renters: you paste a lease or a single clause, it flags fees and restrictive terms by severity, and you can ask questions about the text or post a lease takeover on the Exit Board. We aim for WCAG 2.2 Level AA in the web app under `frontend/`. That is a goal we are working toward, not a claim that the app conforms today.

## Where things stand

Last reviewed: 2026-11-29.

This review was a code read of `frontend/src/` (every page, the shared layout and `globals.css`), contrast ratios computed from the colour tokens in `frontend/src/app/globals.css`, a read of the Playwright and axe tests in `frontend/tests/` and the CI workflow, and a fetch of the rendered text of https://termsplain.com, which serves the current home page. The raw HTML of the live site could not be fetched, so the live check covered only the page title, headings, links and labels as rendered text. The backend API was not reviewed for accessibility because it has no UI. No screen reader testing has been done, and no keyboard-only pass of the results, Explain or Exit Board screens has been done.

## Supported environments

- Responsive web. The MVP spec says the mobile experience is the responsive website only (`MVP_SPEC.md`); there is no separate mobile app yet.
- No `browserslist` is set, so Next.js 16 defaults apply.
- Automated tests run only in Chromium, at 390 by 844, 768 by 1024 and 1440 by 900 (`frontend/tests/lease-preview.spec.ts`). Firefox, Safari and real phones have not been tested.
- Input methods: mouse and keyboard. Touch has not been tested on a device.
- Assistive technology: none tested.

## Known limitations

Ordered by impact.

1. **Flag severity labels are low contrast, worst for yellow flags.** The "YELLOW FLAG" pill is #d79b2b on its tinted background, about 2.2:1. Red pills are about 4.3:1 and green about 4.2:1, both under the 4.5:1 needed for their 0.8rem text (`frontend/src/app/globals.css:13`, `.flag-pill` rules at lines 249-262). These pills are the main result of an analysis. The severity is also written in the next line ("Severity: yellow"), which is the workaround today. The axe test in CI scans the home page before any results exist, so it does not catch this.
2. **Results and errors are not announced.** After "Analyze Lease", "Ask" or "Explain Clause", the results appear further down the page with no live region and no focus change (`frontend/src/app/analyze-page.tsx:163`, `:231`, `frontend/src/app/explain/page.tsx:92`). API error banners appear the same way (`analyze-page.tsx:154`, `explain/page.tsx:76`). There is no `aria-live`, `role="status"` or `role="alert"` anywhere in `frontend/src/`. Screen reader users have to search the page to find out whether anything happened. The button text changes to "Analyzing..." while it works, which is the only feedback.
3. **Form errors are not tied to their fields.** Error messages are plain paragraphs under the field, with no `aria-invalid` or `aria-describedby`, and focus is not moved to the first error. This affects the lease and question boxes (`analyze-page.tsx:145`, `:214`), the clause box (`explain/page.tsx:68`) and the 12 error messages on the Exit Board post form (`frontend/src/app/exit-board/new/page.tsx`, for example line 241). On the long post form, a screen reader user who submits with a missing field may not learn which one.
4. **Every page except the home page has the same title, "Termsplain", and the same `h1`.** Only `/` sets its own title (`frontend/src/app/page.tsx:4`); Explain, Exit Board, listing and sign-in pages inherit `frontend/src/app/layout.tsx:7`, and their `h1` is the shared "Termsplain" heading (`frontend/src/app/section-header.tsx:9`). Screen reader and tab-switching users cannot tell pages apart by title.
5. **The site navigation is missing until JavaScript has checked the sign-in session.** `AuthNav` renders nothing while loading (`frontend/src/components/AuthNav.tsx:40-42`), so the links are absent from the server-rendered page; the live fetch of termsplain.com found no navigation links. If the session check is slow or scripts fail, there is no way to reach Explain or Exit Board from the header.
6. **Text field borders are faint.** Inputs, textareas and selects use #e2ded5 on white, 1.34:1, below the 3:1 needed to see a field's edge (`globals.css:9`, `:154`).
7. **Some helper text is just under 4.5:1.** `.muted` text is #4f5662 at 80% opacity, about 4.46:1 on white (`globals.css:269-272`).
8. **No skip link.** The header and nav come before `<main>` on every page (`layout.tsx:22-29`). Impact is low because the nav has four links.
9. **No reduced-motion handling.** There is no `prefers-reduced-motion` rule; motion is limited to short hover transitions and a 2px lift on Exit Board cards (`globals.css`, `.listing-card:hover`).

## What already works

- `<html lang="en">` is set (`layout.tsx:19`) and the home page has a descriptive title, confirmed on the live site ("Termsplain | Check lease clauses and fees before signing").
- Landmarks: `<header>`, `<nav>` and `<main>` in the shared layout.
- Every form field in `frontend/src/` has a `<label htmlFor>`: the lease, question and clause boxes, sign-in and sign-up fields, Exit Board filters and all 14 controls on the post form.
- A global `:focus-visible` outline (3px, #2a5b54) is set and not removed anywhere (`globals.css:421-424`).
- Buttons and nav links have a 44px minimum height (`globals.css`).
- Main text is 17.4:1, secondary text 6.4:1 or better, and the disclaimer is checked at 4.5:1 by a test. Primary buttons are 7.7:1.
- No viewport zoom restriction; the page fits without horizontal scroll at 390px, which a test checks.
- The "Check my lease" link moves focus to the lease box, and the HUD example link moves focus to the example; both are tested.
- There are no images in the app UI, so there is no missing alt text.

## Expectations for contributors

These apply to people and coding agents changing anything under `frontend/`.

- Tab through every screen you changed. Each control must be reachable, show the focus outline and work with Enter or Space.
- Every field needs a `<label htmlFor>`. When you show an error, set `aria-invalid` on the field and point `aria-describedby` at the message.
- When results or errors load after a request, announce them with `role="status"` or `role="alert"`, or move focus to the new heading.
- Check any new colour pair: 4.5:1 for text, 3:1 for borders and icons. Do not reuse `--warning` (#d79b2b) for text on a light background.
- Give each new route its own `metadata.title`.
- Run before opening a PR, from `frontend/`: `npm run lint` (Next's core web vitals config, which includes a few jsx-a11y rules), then `npm run build` and `npm test`. `npm test` runs `tests/lease-preview.spec.ts`, which includes an axe scan of the home page at three widths and fails on serious or critical violations. CI runs build and test on every pull request (`.github/workflows/backend-tests.yml`, job `frontend`); lint is not run in CI yet.
- Axe only covers the home page today. If you change results, Explain or Exit Board, say in the PR what you checked by hand.

## Reporting a barrier

Open an issue in this repository and add the `accessibility` label. You do not need to tell us about any disability, and screenshots are optional.

Details that help:

- what you were trying to do and on which page (for example "posting a listing on the Exit Board")
- what happened and what you expected
- browser and version, operating system, and device
- any assistive technology or setting you use (screen reader, zoom level, keyboard only, high contrast, reduced motion)

Please do not paste your real lease text into a public issue; describe the clause or use the app's sample text instead.

## How we respond

Termsplain is maintained by one person, so these are realistic targets:

- We acknowledge new accessibility issues within 5 business days.
- Barriers that stop someone from finishing a task (analyzing a lease, reading a flag, posting a listing) are triaged first.
- We keep the issue updated as work moves and link the fix when it ships.
- We ask the reporter to confirm the fix works for them before closing.

## Ownership

This statement is maintained by the repository owner, SRL Studio. It is reviewed whenever UI changes ship and at least every 6 months.
