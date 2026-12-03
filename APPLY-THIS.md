# What is in this zip, and what to do with it

**11 frontend files, 1 backend file, 9 documentation files.** Extract over the root of your
repository — every file is at its real path, so nothing moves.

```
powershell -NoProfile -Command "Expand-Archive -Path $HOME\Downloads\twl-legal-pages.zip -DestinationPath . -Force"
```

---

## 1. The yellow ribbon is gone

`frontend/src/main.tsx` no longer mounts `DevModeBanner`, so the amber strip
*"TEST MODE · no real money moves and no real messages are sent"* is deleted from the app.
It had also stopped being true: SMS, email, storage and push are live, and only card payments
are simulated.

Nothing is lost by removing it, because the warning still appears **where money is charged** —
`PaymentPanel.tsx` prints "Payments are in test mode, so no real money leaves any account" on
the payment screen itself, and only when the gateway really is simulated. A warning at the
point of payment is worth more than a strip across every page.

Tidy-up, if you want a clean tree (nothing imports it any more):

```
del frontend\src\components\layout\DevModeBanner.tsx
rmdir frontend\src\components\layout
```

## 2. The details you were told to leave for later are now harmless

| Field | Behaviour today | What to do later |
| --- | --- | --- |
| `rcNumber` | **empty** — the pages omit it. No `RC 0000000` anywhere | paste it in when the certificate is in hand |
| `supportPhone` | **empty** — the phone line is omitted | set it in `+234` form when you have a line you answer |
| `supportEmail` | works **now**: `peterexchukwu+support@gmail.com` | swap to `support@traderswelfarelogistics.online` when that mailbox exists |
| `privacyEmail` | works **now**: `peterexchukwu+privacy@gmail.com` | swap to `privacy@traderswelfarelogistics.online` |
| `registeredName` | `Traders Welfare Logistics Limited` | match the CAC certificate exactly |
| `lastUpdated` | `2 December 2026` | the day you publish |

Why aliases rather than the domain addresses: `support@traderswelfarelogistics.online` does not
receive mail yet, and a published contact address that bounces is worse than none — NDPR
requires that a data subject can reach the controller. The `+tag` aliases arrive in your
existing inbox and keep support mail and privacy requests apart. When you set up Cloudflare
Email Routing (free, ~10 minutes), change two lines in `frontend/src/content/legal.ts` and
nothing else.

## 3. Build it before you push

```
npm ci --include=dev --workspace @dispatch/web --workspace @dispatch/shared --include-workspace-root
npm run build -w @dispatch/web
```

Verified here: `vite build` (which runs `tsc -b` first) is clean, both legal pages render
server-side with no placeholder text surviving, and the ribbon copy is absent from the built
bundle.

## 4. Deploy

Only the **web** service needs rebuilding — no migration, no API code changed.

```
git add -A
git commit -m "legal pages, optional entity details, remove test-mode ribbon, credential scrub"
git push
```

Northflank → **web** service → **Rebuild** with the new commit SHA.

## 5. Check it live, signed out

- `https://traderswelfarelogistics.online/terms`
- `https://traderswelfarelogistics.online/privacy`
- `https://traderswelfarelogistics.online/` — no amber strip at the top of any page

## 6. What else changed

- `documentation/CREDENTIALS.md` — where the production admin credentials live (nowhere in the
  repo), how to rotate the identity in the right order, what to rotate after a leak.
- `documentation/LEGAL-PAGES.md` — how the pages work, where they are linked, what a lawyer
  should read, and the exact two-line swap for the contact addresses.
- `documentation/LAUNCH-READINESS.md` — the demo-admin item is marked closed with the
  verification; the legal row is no longer "Missing".
- `DEMO-SCRIPT.md`, `OPEN-IN-BROWSER.md`, `LOCAL-SETUP.md`, `RUNBOOK.md`, `PHASE-LOG/*` — the
  published demo pair is gone; local-development mentions sit under an explicit warning.
- `backend/prisma/seed.ts` — refuses `NODE_ENV=production` unless `SEED_ALLOW_PRODUCTION=true`,
  and refuses the published password even then.
