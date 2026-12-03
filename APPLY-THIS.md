# What is in this zip, and what to do with it

**10 frontend files, 1 backend file, 9 documentation files.** Nothing else in the project
changes. Extract it over the root of your repository — every file is at its real path, so
`frontend/src/App.tsx` overwrites `frontend/src/App.tsx` and nothing moves.

```
powershell -NoProfile -Command "Expand-Archive -Path $HOME\Downloads\twl-legal-pages.zip -DestinationPath . -Force"
```

(run it from the folder that contains `frontend`, `backend`, `packages`, `documentation`)

---

## 1. Five details only you can fill in

Open `frontend/src/content/legal.ts` and edit the block at the top:

```ts
export const LEGAL_ENTITY = {
  registeredName: 'Traders Welfare Logistics Limited',  // exactly as on your CAC certificate
  rcNumber: 'RC 0000000',                               // your real RC number
  registeredOffice: 'Benin City, Edo State, Nigeria',   // the address on the CAC filing
  supportEmail: 'support@traderswelfarelogistics.online',
  privacyEmail: 'privacy@traderswelfarelogistics.online',
  supportPhone: '+234 000 000 0000',                    // a number you answer
  lastUpdated: '2 December 2026',                       // the day you publish
};
```

Those two email addresses are now published on a public page. If they bounce, a customer
finds out and so does a regulator. Cheapest fix: Cloudflare Email Routing (free) sending
`support@` and `privacy@` to your Gmail — or point both constants at an address you already
own.

## 2. Build it before you push

```
npm ci --include=dev --workspace @dispatch/web --workspace @dispatch/shared --include-workspace-root
npm run build -w @dispatch/web
```

Green means the pages compile. (Verified here: `tsc --noEmit` clean, `vite build` clean,
`/terms` and `/privacy` both return 200 from a production build.)

## 3. Deploy

Only the **web** service needs rebuilding — no database migration, no API code changed:

```
git add -A
git commit -m "legal pages + credential scrub"
git push
```

Then Northflank → your **web** service → **Rebuild** with the new commit SHA. The API service
does not need touching, though rebuilding it is harmless (`prisma/seed.ts` gained a guard).

## 4. Check it live

Open, signed out:

- `https://traderswelfarelogistics.online/terms`
- `https://traderswelfarelogistics.online/privacy`

Both must render as documents, not a blank app shell. Click two or three headings in the
right-hand index. Then sign out and open `/register`: the two links in the checkbox must open
the pages in a new tab.

## 5. What else changed

- `documentation/CREDENTIALS.md` — **read this one.** Where the production admin credentials
  live (nowhere in the repo), how to rotate the identity in the right order, and what to
  rotate after a leak. It replaces every password that used to be written down here.
- `documentation/LEGAL-PAGES.md` — how the pages work, where they are linked, what a lawyer
  should read.
- `documentation/LAUNCH-READINESS.md` — the demo-admin item is marked closed with the
  verification, and the legal row is no longer "Missing".
- `documentation/DEMO-SCRIPT.md`, `OPEN-IN-BROWSER.md`, `LOCAL-SETUP.md`, `RUNBOOK.md`,
  `PHASE-LOG/PHASE-2.md`, `PHASE-LOG/PHASE-4.md` — the published demo pair is gone from the
  demo instructions; the local-development mentions keep an explicit "local only" warning.
- `backend/prisma/seed.ts` — refuses to run against `NODE_ENV=production` unless
  `SEED_ALLOW_PRODUCTION=true`, and refuses the published password even then. So a re-seed
  can no longer recreate `admin@dispatch.test` on a live database.

## What this does not do

It does not make the terms legally perfect. It states, in plain language, what the platform
actually does — the 5% commission, the 7-day cash window and the automatic pause, the ID
documents riders upload, the London database, the payment and messaging processors — and it
gives a Nigerian lawyer something worth marking up. Two clauses deserve that attention
before you scale: the liability cap (terms §9) and the cross-border transfer wording
(privacy §7).
