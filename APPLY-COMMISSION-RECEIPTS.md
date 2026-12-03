# Commission: pay by transfer with a receipt, confirmed by the office

Two changes, one zip.

**A. Riders can now pay their commission by bank transfer with a receipt**, and an admin
confirms it against the bank before the debt clears.
**B. The settlement window is now 24 hours**, not seven days.

---

## 1. What a rider sees

`/rider/cash` (Cash owed) now has three things it did not have before:

1. **The company account**, pulled from configuration — bank, account name, account number.
   Served by the API, so the number on his screen is the number in the office's records, not
   something forwarded on WhatsApp.
2. **Pay by transfer** — amount, transfer reference, date paid, and a photo/screenshot/PDF of
   the receipt (5 MB cap, JPEG/PNG/WebP/PDF).
3. **A clear statement that nothing is cleared until finance confirms it**, plus his list of
   submissions with status: *Awaiting confirmation*, *Confirmed*, *Rejected* (with the reason).

The app does **not** un-pause him on upload. It does something better: **while a receipt is
waiting for review, the automatic pause is suspended.** The office's backlog cannot become
his penalty. If the receipt is rejected, the pause applies at that moment, not before.

## 2. What an admin sees

New screen: **Admin → Commission payments** (`/admin/finance/cash-payments`), plus a 60-second
poll so the queue fills itself.

| Column | What it shows |
| --- | --- |
| Rider | name, rider code, phone — the phone is there because you will sometimes ring the bank |
| Amount / reference / date paid | what he claims |
| Sent | when he submitted it, and whether a receipt is attached |
| **View receipt** | the image or PDF, fetched with your session (private storage, never a public URL) |

**Confirm** opens a modal that will not let you proceed until you tick:

> *"I have seen this credit in the company's bank account, and the amount and reference match."*

The API enforces that too: `POST .../confirm` refuses a request without `bankVerified: true`
(a 400, not a silent success), so nothing can settle a debt on the strength of a screenshot.

On confirm the system applies the payment **oldest debt first, whole debts only**, posts the
ledger entry, clears the pause if that was everything, writes an audit row with your name and
note, and texts the rider. Anything left over is reported as *unapplied* rather than quietly
absorbed. Confirming the same receipt twice is a `409`, not a second settlement.

**Reject** asks for a reason (minimum four characters) which is sent to the rider verbatim by
SMS and shown on his screen. The debt stays where it was.

## 3. The 24-hour window

`CASH_COMMISSION_GRACE_HOURS` replaces days as the unit:

| Setting | Meaning |
| --- | --- |
| `CASH_COMMISSION_GRACE_HOURS=24` | new default — one working day to get to a bank |
| `CASH_COMMISSION_GRACE_HOURS=0` | automatic pause off (debt, screen and tools still work) |
| `CASH_COMMISSION_GRACE_DAYS` | **deprecated**: still honoured if set, converted to hours |

`dueAt` is still stamped per debt when it is created, so changing the setting never moves a
deadline a rider is already racing. The terms now say 24 hours, and so does the rider screen.

---

## 4. Apply it

### 4.1 Set the environment variables (API service)

```
COMPANY_BANK_NAME=Your bank
COMPANY_BANK_ACCOUNT_NAME=Traders Welfare Logistics Limited
COMPANY_BANK_ACCOUNT_NUMBER=0123456789
CASH_COMMISSION_GRACE_HOURS=24
```

Leave the three bank values empty if the account is not ready — the rider screen then warns
him *not* to send money to a number he was given informally, rather than showing a dead account.

### 4.2 Run the migration

One new table, one new enum, six indexes/constraints. No existing table is touched.

**Northflank:** run the `migrate` job for the new commit (target `migrate`, empty command), or
from a shell with the production `DATABASE_URL`:

```
npx prisma migrate deploy --schema backend/prisma/migrations/..\schema.prisma
```

**Supabase SQL editor alternative** — the exact migration SQL is in
`backend/prisma/migrations/20261203120000_cash_commission_payments/migration.sql`. It is
idempotent (`IF NOT EXISTS`, exception-guarded), and it was **validated against your live
database inside a transaction that rolled back** — it applies cleanly and creates nothing
until you run it for real.

### 4.3 Rebuild

| Service | Why |
| --- | --- |
| **api** | new endpoints, new table, grace in hours |
| **web** | rider cash screen, admin queue, terms wording |

No other service changes.

### 4.4 Check it

```bash
# signed in as a rider with a cash debt
GET  /api/v1/rider/cash                 → bank{configured,accountNumber}, graceHours: 24, awaitingReview
POST /api/v1/rider/cash/payments        → { status: "PENDING" }

# signed in as finance
GET  /api/v1/admin/finance/cash-commissions/payments?status=PENDING   → the queue, oldest first
POST /api/v1/admin/finance/cash-commissions/payments/<id>/confirm  {} → 400  (bankVerified required)
POST .../confirm  {"bankVerified": true}                              → 201, debts settled, rider un-paused
```

A one-naira test is the honest way to try it: pay ₦1 to your own company account from your own
bank app, upload the screenshot as a rider, confirm it, watch the debt clear and the rider
un-pause.

---

## 5. What was verified, and what was not

**Verified here:**

- backend `tsc --noEmit` clean; frontend `vite build` (which runs `tsc -b`) clean
- Prisma schema valid; client generated at **6.19.3**
- the migration SQL **ran against your live Postgres in a rolled-back transaction** — it applies
  cleanly, and afterwards both the table and the enum were confirmed absent
- the new screens and copy are present in the built bundle

**Not verified here:** the e2e suite. `backend/test/cash-commission.e2e.spec.ts` was updated
(gap in the 23-hour/25-hour window, the confirm-without-`bankVerified` refusal, the
double-confirm `409`, rejection keeping the debt, rider blocked from the office queue, and the
pending-receipt-no-pause rule) — but this sandbox has no Postgres or Redis, so I could not run
it. **Run it on your machine before you trust the money path:**

```
cd backend
npm run test:e2e -- cash-commission
```

If anything fails there, tell me the output and I will fix it before you deploy.

---

## 6. Files in this zip

**Backend** — `prisma/schema.prisma`, the new migration, `src/config/{env,app}.config.ts`,
`src/messaging/messaging.service.ts`, `src/common/errors/app-error.ts`,
`src/cash/{cash-commission.service.ts, cash-commission.controller.ts, admin-cash.controller.ts}`,
`test/cash-commission.e2e.spec.ts`

**Frontend** — `src/hooks/{useRider.ts, usePayments.ts}`,
`src/pages/rider/CashOwedPage.tsx`, `src/pages/admin/CashPaymentsPage.tsx` (new),
`src/pages/admin/nav.ts`, `src/App.tsx`, `src/content/legal.ts`,
`src/pages/legal/TermsPage.tsx`

**Also included, in case the earlier zip did not land** — `frontend/src/main.tsx` (no yellow
ribbon), `frontend/src/content/legal.ts` + `src/pages/legal/*` (terms and privacy),
`backend/prisma/seed.ts` (production seed fence), and the seven scrubbed documentation files.

**Docs** — `documentation/CASH-COMMISSION.md` (rewritten §4 and §5), `.env.example`.
