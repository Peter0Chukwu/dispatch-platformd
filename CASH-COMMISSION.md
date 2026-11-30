# Cash-on-delivery commission

**What this answers.** On a cash-on-delivery job the rider collects the money at the
door. The company's commission on that job never reaches a bank account — it sits in
the rider's pocket until he pays it over. This document describes how the platform
guarantees that commission is collected, how the rider is told about it, and how his
account pauses and un-pauses itself.

---

## 0. The rate, and the fee it is NOT

**The commission is 5% of the delivery charge.** (`DEFAULT_COMMISSION_PCT=5`; a rider
with his own `commissionRatePct` keeps that rate instead. An admin can also version a
pricing rule, but the env var is what the dispatcher actually charges unless a rider
carries an override.)

**It is not the payment gateway's fee, and the two are never added together, netted
off each other, or shown as one number.**

| | Commission (5%) | Gateway fee |
| --- | --- | --- |
| Who takes it | us | Paystack / Flutterwave |
| When | on every delivery, cash or prepaid | only on a payment that goes through a gateway |
| Account | `5000_RIDER_COMMISSION_COST` (rider side) / revenue side | `5100_GATEWAY_FEES` |
| On a cash job | the rider owes it to us — the debt in this document | **nothing** — no gateway was involved |
| Where staff see it | Finance → "Commission kept" | Finance → "Gateway fees" |

A cash-on-delivery job has a 5% commission debt and **no** gateway fee at all. A
prepaid job has both lines in the books and neither is the other.

---

## 1. The rule, in one paragraph

Every cash job creates a **debt the rider owes the company**: one
`rider_cash_commissions` row, dated, priced at exactly the commission on that job.
The debt is visible on his dashboard with the amount and the due date. He clears it
one of three ways — out of earnings we already hold, by declaring a bank transfer, or
by handing cash to an agent. If he has not cleared it after the grace period
(`CASH_COMMISSION_GRACE_DAYS`, 7 by default) his account is **paused automatically**;
the moment the debt is settled it is **released automatically**. No staff member is
needed for either.

---

## 2. What changed in the money model

Before this, a cash job posted:

```
Dr 1000_CASH_CLEARING      (whole bill)   ← "we have the cash"
Cr 4000_DELIVERY_REVENUE
```

and separately credited the rider's net earnings as a payable. Both were wrong for a
cash job: the company never received that cash, and the rider had already paid himself
his share out of it. Nothing recorded the fact that the rider was holding our money.

Now, on completion of a cash job:

```
Dr 1100_RIDER_CASH_RECEIVABLE   commission   ← the money in his hand that is ours
Dr 5000_RIDER_COMMISSION_COST   net          ← his share; he was paid at the door
Cr 4000/4100 revenue            whole bill   ← revenue recognised on delivery
```

and the rider's earning is written as `PAID_IN_CASH` instead of `PENDING`.

Consequences, all intentional:

| Thing | Before | Now |
| --- | --- | --- |
| Rider's cash earnings in "withdrawable" | yes (could be paid out twice) | **no** — he already has the money |
| `2100_RIDER_EARNINGS_PAYABLE` for a cash job | credited | never touched (no payables arises) |
| `1100_RIDER_CASH_RECEIVABLE` | did not exist | equals the sum of outstanding debts, to the kobo |
| Commission owed by a rider | invisible | a row, a screen, a deadline, an automatic pause |

Prepaid (gateway or wallet) jobs are untouched: their earnings still go `PENDING →
AVAILABLE → PAID` through the withdrawal flow.

---

## 3. The rider's side

**`/rider/cash`** ("Cash owed" in the nav)

* what he owes, how many jobs that is, and the next due date;
* **Take it from my earnings** — nets the two debts off. Offsets are oldest-first and
  never partial, so "you owe on 2 jobs" is always true. A negative `RiderAdjustment`
  is recorded, so the withdrawal screen immediately shows less: he cannot settle and
  then withdraw the same kobo.
* **I have sent a transfer** — records the bank reference and settles at once; finance
  reconciles it later against `1000_CASH_CLEARING` (see §5);
* the statement, one line per cash job.

**Completion screen.** The completion response carries
`cashCommission: { amountKobo, dueAt, message }` and the app sends him straight to
Cash owed with a warning toast, instead of the usual "you earned ₦X" — because on a
cash job he has already been paid, and telling him otherwise is a lie.

**Overview.** A card shows the running total owed; once the pause has fired, a red
banner says the amount and that offers will keep coming but cannot be accepted.

**Offers.** A warning banner across the top, plus the accept refusal that walks him to
Cash owed (see §4).

---

## 4. The grace period and the account-wide pause

`CashCommissionScheduler` runs the same way as the earnings sweep: once at boot, then
every 60 seconds (`CASH_COMMISSION_SCHEDULER=off` disables it).

**What "paused" means: he cannot accept a job.** Nothing else. He can sign in, see his
earnings and his documents, go online, browse, and — deliberately — he still receives
offer alerts. The wall is at *accept*.

| While paused | Result |
| --- | --- |
| Sign in | allowed |
| Go online (`/rider/availability`) | **allowed** — the toggle is not a lie |
| Receive an offer alert (push / SMS / on screen) | **allowed** — he sees the job he is losing |
| Appear first in dispatch ranking | **no** — every rider who can work is ranked ahead of him |
| Accept an offer | **refused**, `403 CASH_COMMISSION_PAUSED`, with the amount he must pay |
| Finish a job already in his hands | allowed — a customer's parcel outranks the books |

**The detour is the point.** When he taps accept and is refused, the rider app does not
just print a red toast: it moves him to **Cash owed** (`/rider/cash?from=offer`) with the
outstanding amount at the top and a banner — *"That job was not accepted. You tapped
accept, but the company's commission on your cash deliveries is still unpaid. Pay it and
the next offer is yours to take."* Missing one or two jobs is the incentive to pay;
hiding the work from him would remove it.

The offer screen carries the same warning before he taps, so a rider is never surprised:
*"Pay ₦796.50 to accept jobs — offers will keep arriving, but you cannot accept one until
it is cleared."*

* **Pause:** every rider with an `OUTSTANDING` debt past its `dueAt` gets
  `riders.cashBlockedAt` stamped, an audit row, and a push pointing at `/rider/cash`.
  His `availability` is **not** changed — see the table above.
* **Release:** settling the last debt clears `cashBlockedAt` in the same transaction and
  logs it. The very next offer is his to take; no staff member and no sweep is involved.
* `CASH_COMMISSION_GRACE_DAYS=0` switches the automatic pause off while keeping the
  debt, the screen and the manual tools.

`dueAt` is stored per debt at the moment it is created, so changing the setting can never
move a deadline a rider is already racing.

## 5. Why a declared transfer credits "clearing" and not the bank

A rider saying "I have sent it" is a declaration, not a reconciliation. The journal
therefore posts:

```
Dr 1000_CASH_CLEARING     (amount)   ← money we have been told about, not yet matched
Cr 1100_RIDER_CASH_RECEIVABLE
```

exactly as the existing admin "record offline payment" flow does. The rider is not
stranded waiting for an accountant to open a bank statement, and the books never claim
cash the bank has not confirmed. Finance moves `1000 → 1030_BANK_MAIN` when the
transfer lands on the statement.

| Method | Debit | Credit |
| --- | --- | --- |
| `EARNINGS_OFFSET` | `2100_RIDER_EARNINGS_PAYABLE` | `1100_RIDER_CASH_RECEIVABLE` |
| `BANK_TRANSFER` | `1000_CASH_CLEARING` | `1100_RIDER_CASH_RECEIVABLE` |
| `CASH` (agent) | `1000_CASH_CLEARING` | `1100_RIDER_CASH_RECEIVABLE` |
| `ADJUSTMENT` (write-off) | `4900_OTHER_INCOME` | `1100_RIDER_CASH_RECEIVABLE` |

Every settlement is idempotent on the ids of the debts it clears, so a double tap
returns "This commission has already been cleared", never a second journal entry.

---

## 6. The office's side

**Admin → Finance → Cash owed**, or:

| Endpoint | Permission | Purpose |
| --- | --- | --- |
| `GET /admin/finance/cash-commissions?status=OUTSTANDING\|OVERDUE\|SETTLED` | `finance:read` | the queue, with rider, job, amount, due date, pause state |
| `GET /admin/finance/cash-commissions/summary` | `finance:read` | total held, total overdue, paused accounts, recovered to date |
| `POST /admin/finance/cash-commissions/:riderId/settle` | `finance:refund:write` | record a handover (`CASH`) or a write-off (`ADJUSTMENT`) |
| `POST /admin/finance/cash-commissions/run-sweep` | `finance:refund:write` | run the pause/release pass now |

A rider cannot reach any of these; a support agent cannot wipe a debt.

---

## 7. Settings

| Env | Default | Meaning |
| --- | --- | --- |
| `CASH_COMMISSION_GRACE_DAYS` | `7` | days before an unpaid debt pauses the account; `0` = never |
| `CASH_COMMISSION_SCHEDULER` | on | `off` stops the automatic pause/release, keeps everything else |
| `DEFAULT_COMMISSION_PCT` | `5` | the commission rate (a rider's own `commissionRatePct` wins) |

The debt is always the commission actually applied to that job, so changing the rate
changes future debts only. Changing it does **not** touch a rider's past debts, and it
does not touch the gateway fee, which is whatever Paystack/Flutterwave charge.

---

## 8. Tests that prove it

`backend/test/cash-commission.e2e.spec.ts` (7 tests) covers: the debt and its amount;
the receivable in the ledger; the offset path and the reduced withdrawable balance; the
insufficient-balance refusal; the declared transfer landing in clearing rather than the
bank; the account-wide pause (still allowed to go online, **still receives the offer**,
accept refused with the amount, idempotent sweep), the automatic release, and the next
offer being accepted straight afterwards; no pause inside the grace window; and the
finance totals.

`backend/test/payments.e2e.spec.ts` and `backend/test/dispatch.e2e.spec.ts` assert the
`PAID_IN_CASH` earning and the debt at completion. `e2e/cash-owed.spec.ts` checks the
rider's screen in a real browser.

---

## 9. Applying this to a live database

The four migrations ship in `backend/prisma/migrations/`:

```
20261130120000_earning_status_cash
20261130120100_rider_cash_commission
20261130120200_adjustment_system_recorder
20261130130000_commission_default_five_percent
```

**Nothing runs them for you on the API container's boot.** `deploy/Dockerfile.api` ends
in `node dist/main.js`; the comment in that file says so, and the migrations are applied
by a separate one-shot compose service instead:

```bash
docker compose up -d migrate     # runs `prisma migrate deploy`, prints, exits 0
docker compose up -d api         # only then start/replace the API
```

On a managed host (Northflank and the like) the equivalent is a one-off job or a
release step in the same image:

```bash
cd backend && npx prisma migrate deploy
```

`prisma migrate deploy` is safe to re-run: already-applied migrations are skipped by
name. It never drops data and never prompts.

**If the database is Supabase** (you turned the Supabase app on), the statement above is
unchanged in substance but the *connection* matters:

* run the command with `DATABASE_URL` pointing at the **direct** connection
  (`db.<ref>.supabase.co:5432`) if you have it, otherwise the **session pooler**
  (`...pooler.supabase.com:5432`), and append `?sslmode=require`;
* do **not** use the transaction pooler (`:6543`) for migrations — Prisma needs a
  session for DDL and advisory locks;
* there is no "apply on deploy" button in Supabase. Either run `prisma migrate deploy`
  yourself (locally against the Supabase URL, or as a one-off job), or paste the four
  `migration.sql` files into the Supabase SQL editor **in name order** — the second
  option skips Prisma's `_prisma_migrations` bookkeeping, so pick one and stay with it.

**Changing the rate on an existing database.** `DEFAULT_COMMISSION_PCT=5` is a code/env
default, not a data change: it applies from the next process start, to jobs priced after
it. Old debts keep the amount that was actually charged. If a rider carries an explicit
`commissionRatePct`, that still wins — clear it, or set it to 5, in Admin → Riders.
