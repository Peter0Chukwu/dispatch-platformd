# PAYSTACK — what to open the account with

The documents depend on **which kind of business Paystack thinks you are**. Pick one
route, not both. (Source: Paystack's own compliance page for Nigeria, and its article on
requirements for holding a balance — both checked 2026-11-20. Requirements move; confirm
in the dashboard's Compliance screen before you scan anything.)

---

## Decide first: Starter Business, Business Name, or Registered Company?

| | Starter Business | Business Name (CAC BN) | Registered Company (CAC RC) |
| --- | --- | --- | --- |
| CAC registration needed | No | Yes | Yes |
| Who it suits | You, personally, testing the market | A sole trader / enterprise | A limited company |
| Settlement | Your personal bank account | The business account | The company account |
| Taking money at volume | Collection limits apply | Normal | Normal, no limit |
| Payouts to riders | Personal, and you are personally the merchant of record | Works | Cleanest |

For a dispatch platform **paying riders out and holding customer float**, the Registered
Company route is the one that will not cause you problems later: the money that sits in
your account belongs to a business, not to you personally. If the company is already
registered, use it. If it is not, that registration is now the critical path — it takes
days to weeks and Paystack cannot start without it.

---

## Route A — Starter Business (no CAC)

Personal details only, and **every one of them must belong to the same person**:

- [ ] Government-issued ID — **one of**: NIN slip, Driver's Licence, Voter's Card, Passport
- [ ] **BVN** (11 digits) — validated through iGree consent, see below
- [ ] **Personal bank account number** — in that same person's name
- [ ] Contact details: full name, email, phone, business/owner information

Application: minutes. Review: usually 24–48 hours.

---

## Route B — Business Name (CAC BN)

- [ ] **Certificate of Business Name** (shows the BN number)
- [ ] **Form CAC BN 1** — the application for registration of the business name
- [ ] Information on **at least one owner**
- [ ] **Proof of address** — electricity, water, waste or cable TV bill, **not older than
      six months**, bearing the business name and current address
- [ ] BVN of the owner (iGree consent)
- [ ] Owner's government-issued ID
- [ ] Bank account details matching the business or owner
- [ ] **TIN** — see the note below; Paystack asks for it on the compliance form and on
      the balance/transfers side regardless

---

## Route C — Registered Company (CAC RC) — recommended

For a company incorporated **December 2020 to date** (the common case):

- [ ] **RC Number**
- [ ] **Certificate of Incorporation**
- [ ] **Memorandum and Articles of Association**
- [ ] **Tax Identification Number (TIN)** — issued by FIRS
- [ ] **CAC Status Report** (the CAC portal prints it; a few hundred naira)
- [ ] **Information on at least one director** — name, date of birth, ownership %,
      contact, matching the CAC record exactly
- [ ] **That director's BVN**, with consent (below)
- [ ] **That director's government-issued ID** — Driver's Licence, NIN slip, Voter's
      Card or Passport. BVN alone is not accepted as the ID
- [ ] **Proof of address** — utility bill (electricity/water/waste/cable TV), not older
      than six months, showing the business name and address
- [ ] **Business bank account** in the company's name
- [ ] If you plan to pay people out (you do — rider withdrawals): **also** the
      balance-holding requirements below

Older incorporations (pre-December 2020) additionally want Form CAC 2 / CAC 7 or CAC 1.1
depending on the year, and identification of everyone owning at least 50% together.
The dashboard tells you which set applies once you enter the RC number.

---

## The two things people get rejected for

**1. BVN consent through iGree.** Every director's BVN must be validated, and the CBN
requires the director to consent through NIBSS's iGree platform. In Paystack you press
"Provide BVN consent", you are sent to iGree, you authorise, then an **OTP goes to the
phone number or email registered to that BVN** — not the one you use every day,
necessarily. If you cannot receive that OTP, the fix is a visit to the bank to update
the BVN contact details. Do this before you start the application; it is the single most
common stall.

**2. Names must match everywhere.** BVN name = ID name = bank account name = CAC record
= the name on the compliance form. "Traders Welfare Logistics Ltd" and "Traders Welfare
Logistics Limited" are the same company to you and two different strings to a reviewer.

---

## Because you will pay riders out — the "keep a balance" requirements

Paystack holds merchant funds in a real bank account, so businesses that use
**Transfers** (rider withdrawals), manual payouts, or top up the Paystack balance must
supply, in addition to the above:

- [ ] **BVN of a director**
- [ ] **Company TIN**
- [ ] **Form CAC 2A and Form CAC 7A** — current directors and shareholders
- [ ] **The company's physical address**

Send these in the same submission. Being approved for collections but blocked on
payouts is the most annoying possible outcome: customers pay you, riders cannot be paid,
and the fix is another review cycle.

---

## When approval lands — the part that is code

1. **Keys into the Northflank API service only.** Never the frontend, never a repo file,
   never a chat message:
   ```dotenv
   PAYMENTS_MODE=SANDBOX        # test keys first
   PAYSTACK_SECRET_KEY=sk_test_...
   PAYSTACK_PUBLIC_KEY=pk_test_...
   PAYSTACK_WEBHOOK_SECRET=...
   ```
2. **Webhook URL in the Paystack dashboard:**
   `https://traderswelfarelogistics.online/api/v1/webhooks/payments/paystack`
3. **One ₦100 sandbox transaction**, then a refund, then check `admin → Finance` that the
   ledger still sums to zero. `PAYMENTS_MODE=SANDBOX` moves no real money.
4. **Prove the webhook rejects a bad signature**: send an event with a deliberately wrong
   `x-paystack-signature` with `curl` and confirm it is refused. The verification is in
   `payment-providers.ts`; a webhook that accepts anything is how balances get invented.
5. **Switch to `PAYMENTS_MODE=LIVE` with `sk_live_`/`pk_live_` keys**, restart, and do one
   real ₦100 delivery end to end. Record the reference. That is the launch gate.

`/api/v1/health` reports `payments: SANDBOX` or `LIVE`, so you can confirm the switch
from a terminal rather than guessing.

---

## While you wait

The simulated flow already exercises every path the live one will: initialise, verify,
webhook, ledger posting, refund, rider payout. That is what `PAYMENTS_MODE=DEVELOPMENT`
is for, and it is why switching to live should be a configuration change rather than a
week of debugging.

If approval will take longer than the riders need, ask me for the **offline payment
action** (admin records a cash or bank-transfer payment against a delivery, with a
reference and the staff member's name in the ledger). That is how the business can start
trading before the review finishes.
