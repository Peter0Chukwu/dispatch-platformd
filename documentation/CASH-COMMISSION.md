# Cash-on-delivery commission

**What this answers.** On a cash-on-delivery job the rider collects the money at the
door. The company's commission on that job never reaches a bank account — it sits in
the rider's pocket until he pays it over. This document describes how the platform
guarantees that commission is collected, how the rider is told about it, and how his
account pauses and un-pauses itself.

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

**Overview.** A card shows the running total owed; if the pause has fired, a red banner
says exactly what to pay to get back to work.

---

## 4. The grace period and the pause

`CashCommissionScheduler` runs the same way as the earnings sweep: once at boot, then
every 60 seconds (`CASH_COMMISSION_SCHEDULER=off` disables it), and lazily on the read
paths.

* **Pause:** every rider with an `OUTSTANDING` debt past its `dueAt` is paused:
  `riders.cashBlockedAt` is stamped and, if he was `ONLINE`, he is set `OFFLINE`.
* A rider **mid-delivery keeps the job** — a customer's parcel in transit outranks
  bookkeeping. He is blocked from new work instead.
* **Blocked means blocked in three places:** `/rider/availability` refuses `ONLINE`
  with `CASH_COMMISSION_PAUSED` and a sentence naming the amount; the dispatcher's
  candidate query excludes `cashBlockedAt` riders; accepting an offer that was already
  on his phone is refused too.
* **Release:** settling the last debt clears `cashBlockedAt` in the same transaction
  and logs it. Nothing else is required — he taps "Go online" and he is back.
* `CASH_COMMISSION_GRACE_DAYS=0` switches the automatic pause off while keeping the
  debt, the screen and the manual tools.

`dueAt` is stored per debt at the moment it is created, so changing the setting can
never move a deadline a rider is already racing.

---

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
| `DEFAULT_COMMISSION_PCT` | `20` | the rate itself (a rider's own `commissionRatePct` wins) |

> The platform's seeded default is 20%; set `DEFAULT_COMMISSION_PCT=5` if 5% is the
> agreed rate. The debt is always the commission actually applied to that job, so
> changing the rate changes future debts only.

---

## 8. Tests that prove it

`backend/test/cash-commission.e2e.spec.ts` (7 tests) covers: the debt and its amount;
the receivable in the ledger; the offset path and the reduced withdrawable balance; the
insufficient-balance refusal; the declared transfer landing in clearing rather than the
bank; the automatic pause, the go-online refusal, idempotency, and the automatic
release; no pause inside the grace window; and the finance totals.

`backend/test/payments.e2e.spec.ts` and `backend/test/dispatch.e2e.spec.ts` assert the
`PAID_IN_CASH` earning and the debt at completion. `e2e/cash-owed.spec.ts` checks the
rider's screen in a real browser.
