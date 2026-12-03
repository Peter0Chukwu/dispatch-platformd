# THE LEGAL PAGES

Two public routes, written as real documents rather than placeholders:

| Route | File | What it is |
| --- | --- | --- |
| `/terms` | `frontend/src/pages/legal/TermsPage.tsx` | Terms of service — the agreement, including rider commission, cash settlement, claims, liability |
| `/privacy` | `frontend/src/pages/legal/PrivacyPage.tsx` | Privacy and NDPR policy — what is collected, why, who sees it, where it is stored, how long, your rights |

Both render from **one content file**: `frontend/src/content/legal.ts`. Edit that, not the
pages. It holds the company details, the 5% commission, the seven-day settlement window, the
claim cap and the two documents' sections. Nothing is fetched at runtime — a person must be
able to read what they are agreeing to even if the API is down.

## Where they are linked

- the footer of the landing page
- every authentication screen (`layouts/AuthLayout.tsx`)
- the customer sign-up checkbox
- the rider sign-up checkbox
- the delivery-terms tick on the booking screen

All of those open in a new tab, so nobody loses a half-filled form.

## Before you deploy: five edits

In `frontend/src/content/legal.ts`, `LEGAL_ENTITY`:

1. `registeredName` — exactly as it appears on your CAC certificate, including the suffix.
2. `rcNumber` — `RC 1234567`.
3. `registeredOffice` — the address on your CAC filing.
4. `supportEmail`, `privacyEmail`, `supportPhone` — these must be real. The two addresses are
   published on a public page; if they bounce, a regulator and a customer both find out.
   Cheapest route: Cloudflare Email Routing to your Gmail (free), or change the constants to
   addresses that already exist.
5. `lastUpdated` — the day you publish.

## What a lawyer should look at

The document is written against the platform's actual behaviour, but two clauses carry real
money and should be read by a Nigerian lawyer at least once:

- **§9 of the terms, the liability cap** — `${CLAIM_CAP_NAIRA} per delivery` in the constant
  `CLAIM_CAP_NAIRA`, and the exclusions around it.
- **§7 of the privacy policy, storage outside Nigeria** — the database lives in Supabase's
  London region, and the NDPA requires stated safeguards for a transfer.

Also worth a decision rather than a lawyer: whether riders must accept a separate, signed
rider agreement in addition to ticking the box at sign-up. Vetting documents are already
collected; a signed agreement is the natural companion.

## After deploying

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://traderswelfarelogistics.online/terms     # 200
curl -s -o /dev/null -w "%{http_code}\n" https://traderswelfarelogistics.online/privacy   # 200
```

A `200` that returns the app shell is not proof the page renders — open both in a browser and
click every heading in the index. The routes are static and public, so they also work signed
out, which is the point: a stranger must be able to read the terms before creating an account.
