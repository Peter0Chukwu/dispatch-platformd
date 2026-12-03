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

## Before you deploy: two edits, three optional

In `frontend/src/content/legal.ts`, `LEGAL_ENTITY`:

**Must do now**

1. `registeredName` — exactly as it appears on your CAC certificate, including the suffix.
2. `lastUpdated` — the day you publish.

**Optional, and the pages render correctly without them**

3. `rcNumber` — an **empty string** omits the RC number entirely, which is better than
   printing a fake one: an RC number is a checkable statement about a registered company.
   Set it the moment you have it and every document picks it up (`registrationLabel`).
4. `registeredOffice` — the address on your CAC filing. It is currently a city, which is not
   wrong, but the full office address is what a regulator expects.
5. `supportPhone` — empty omits the phone line; set it in `+234` form when you have one you
   actually answer.

**Already working, swap when you have the mailbox**

`supportEmail` and `privacyEmail` are set to Gmail `+tag` aliases:

```
peterexchukwu+support@gmail.com
peterexchukwu+privacy@gmail.com
```

Both land in one inbox and sort themselves, which is why they are a better placeholder than
`support@traderswelfarelogistics.online` — that address does not receive mail yet, and a
published contact address that bounces is worse than none. When you have a real mailbox on
your own domain (Cloudflare Email Routing is free), change those two lines and nothing else:

```ts
supportEmail: 'support@traderswelfarelogistics.online',
privacyEmail: 'privacy@traderswelfarelogistics.online',
```

Nothing else in either document hard-codes a contact detail — every mention comes from this
block.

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
