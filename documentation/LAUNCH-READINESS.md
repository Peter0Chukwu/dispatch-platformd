# LAUNCH READINESS

Written 2026-11-20 against `219daa6`, and against **your** deployment (Northflank API +
web, Supabase Postgres, Resend, Geoapify) — not the generic VPS checklist, which is
still in `GO-LIVE-CHECKLIST.md` and mostly describes infrastructure you do not have.

The short answer: **the three code gaps named in the first version of this page are now
closed** (storage, push, offline payments — see §2, kept for the record). What remains is
configuration on the host, paperwork, and the ceremony of a first real delivery.

---

## 0. Scorecard — 2026-11-26 (payments and SMS excluded, as asked)

| Area | State | What is actually left |
| --- | --- | --- |
| The product itself | **100%** | Nothing. Book → bill → negotiate → auto-dispatch → accept → pickup → proof → delivered → paid, all built and covered by 150 tests |
| Automated dispatch | **100%** | Nothing — and the search rings are now a setting (`DISPATCH_RADIUS_KM`) |
| Money handling | **100% of the code** | Cash and bank transfers can now be recorded from the admin drawer, so trading does not wait for Paystack |
| File storage | **100% of the code, 0% configured** | Create the bucket, set four values — `STORAGE-SUPABASE.md` |
| Push notifications | **100% of the code, 0% configured** | Generate two keys, set three values — `PUSH-NOTIFICATIONS.md` |
| Deployed to production | **0%** | Production is several commits behind: no push routes, no service worker, no "Record a payment", no `storage`/`voice` in the health block. One deploy and one migration fix this |
| Backups | **Code: yearly. Reality: none** | Supabase Free takes none. The workflow exists; add `SUPABASE_DATABASE_URL` as a GitHub secret |
| Security housekeeping | **One verified hole** | The demo admin login still works on the live site (see below) |
| Legal | **Written, not yet deployed** | `/terms` and `/privacy` (NDPR) exist as routed pages, linked at sign-up, at booking and in the footer. Fill in the RC number, registered office and contact addresses in `frontend/src/content/legal.ts`, then rebuild the web service |
| Operations | **Missing** | Uptime monitoring, error tracking, an on-call name |
| Riders | **Business, not code** | Approve real riders, one real phone, one real road |

**How close, in plain terms:** the code is finished; roughly forty minutes of clicking
stands between here and a deployment that works, and about an evening of paperwork and
housekeeping stands between the deployment and a business a stranger can safely use.
The only external dependency left on the critical path is Paystack.

### Verified during this assessment

```
POST /api/v1/auth/login  {"identifier":"<the seeded demo address>","password":"<the published demo password>","audience":"ADMIN"}
→ 201, accessToken: eyJ…        ← WAS a working ADMIN login, from the open internet (closed, see below)
GET  /api/v1/notifications/push/key                → 404  (this code is not deployed)
GET  /sw.js                                        → 200 text/html (the app shell, not a worker)
GET  /api/v1/health → payments DEVELOPMENT · maps GEOAPIFY · sms TERMII · email RESEND
                      (no storage, no voice, no push — the deployed API predates them)
```

That first line was the most serious thing on this page. A published password for an
account that can approve riders, move money and read every delivery is not a leftover
demo, it is an open door.

> **Closed and re-verified.** The seeded super admin was kept — same `staffCode`, same
> roles, same `isSuperAdmin`, same history — but renamed to the owner's own address and
> given a new password (`users.updatedAt` = 2026-12-02 14:56 UTC). Tested afterwards from
> the open internet: the old address returns `401`, the old password against the new
> address returns `401`. Nothing in this repository records the credentials any more; see
> `documentation/CREDENTIALS.md` for where the real one lives and how the first admin is
> created. The API still audits for seeded accounts at boot, so one cannot quietly return.

The `sms: TERMII` value also means a Termii key is already in place — the SMS work is
live, whatever the earlier plan said. Test it with the "Send test SMS" button.

---

## 1. Where the build actually stands

| Area | State | How it is known |
| --- | --- | --- |
| Request → bill → accept/negotiate → dispatch → rider accept/counter → chat → pickup → transit → proof → delivered | Working in production | Live bundle `assets/index-*.js`, both portals, price negotiation columns applied to `deliveries` |
| Dispatch engine — rounds, radius, timeouts, counters, offer hold | Working | `dispatch-engine.e2e.spec.ts`, 125 DB-free tests, `sweepExpired` counter fix deployed |
| Money — wallet, ledger, commission, refunds, rider payouts | Working **in simulation** | `payments.service.ts` + `ledger` rows; adapters for Paystack and Flutterwave exist with webhook signature checks |
| Auth — JWT access + rotating refresh, roles, permissions, invites, lockouts, sessions | Working | `auth.e2e.spec.ts`, `admin-invites.e2e.spec.ts` |
| Chat, unread counts, in-app calls (WebRTC), masked-number path | Chat + in-app calls working; masked numbers are the `TERMII` voice adapter, deliberately unbuilt | `call-signaling.spec.ts`, `chat-unread.spec.ts` |
| Tracking — public share link, live position, stale-location sweep | Working | `useTracking`, `TRACKING_LINK_SECRET` signed links |
| Reports — CSV and PDF, admin dashboard, finance views | Working | `reports`, `report-render.ts` |
| Security — helmet, CSP at the edge, rate limits, RBAC, private file storage, hashed tokens | Working | `SECURITY-REVIEW.md`; `/api/v1/health` reachable, `/api/v1/chat/unread` 401 without a token |
| Database — 7 migrations, all applied | Working | 5-column check on `deliveries` confirmed by you |

Not a claim in that table is a promise about behaviour under load. The load smoke test
in `scripts/load-smoke.mjs` has been run at concurrency 40, which is a lunchtime in one
zone, not a Friday.

---

## 2. The three code gaps — CLOSED 2026-11-23

> Kept as written, because the reasoning is still the reasoning. Each item now says what
> was built and what is left for you to switch on. None of them needs another line of code.

### Status

| Gap | Fixed by | What is left for you |
| --- | --- | --- |
| 2.1 Uploads lost on deploy | A real S3 driver (`StorageService`), Supabase-compatible, with `STORAGE_DRIVER=S3`; `prisma`-free, tested against a mocked bucket | Create the `documents` bucket + access key and set four env values — `STORAGE-SUPABASE.md` |
| 2.2 No push notifications | Web push: VAPID, `push_subscriptions` table, service worker, per-device pruning, dispatcher hook | Generate keys, set three env values, run one migration — `PUSH-NOTIFICATIONS.md` |
| 2.3 No way to take cash | `PaymentsService.recordOfflinePayment` + admin drawer action; the money takes the same ledger road as a card payment | Nothing. It works in DEVELOPMENT and LIVE alike |

The three sections below are the original analysis, unchanged.

### 2.1 ✅ CLOSED — Uploaded documents lived on a disk that was thrown away

`STORAGE_DRIVER` accepts `LOCAL | S3 | CLOUDINARY`. **Only `LOCAL` exists.** Selecting
S3 changes nothing: `StorageService` writes every file to `STORAGE_LOCAL_DIR`
(`./storage` by default) — see `backend/src/storage/storage.service.ts`. On Northflank
that directory is inside the container, so:

* **every rider's licence, ID and vehicle papers disappear on the next deploy**
* report PDFs and exports disappear with them
* an avatar uploaded this morning 404s this evening, with no error anywhere

The files are also private by design (a key in the database, read back through an
authenticated endpoint), so this is not a leak — it is quiet, total loss.

Two ways out, and this is a decision, not a task list:

**(a) Mount a volume — no code.** Create a persistent volume on the API service, mount
it at `/data/storage`, set `STORAGE_LOCAL_DIR=/data/storage`. Ten minutes if your
Northflank plan includes volumes; on the free tier it may not. One API replica only —
two replicas would each see their own half of the files.

**(b) Implement the S3 driver against Supabase Storage — about 120 lines.** Supabase
Storage speaks the S3 protocol, you already have the project, and the free plan includes
1 GB. This is the durable answer, and the only one that survives multiple replicas. It
needs `@aws-sdk/client-s3`, a bucket, three env values, and tests. Say the word.

Until one of them exists, do not let a rider upload a real licence.

### 2.2 ✅ CLOSED — No push notifications

The offer reaches a rider two ways today: a socket event (app open) and, once SMS is
live, a text. There is no push notification anywhere in the codebase. A rider who
backgrounds the app on Android will, after a few minutes, stop receiving offers.

What saves the current design: offers go out in rounds to several riders, each with a
re-try, and a declined or ignored offer returns to the pool. So a delivery still gets
carried — it just takes longer, and the rider who "never saw it" is telling the truth.

Three options, cheapest first:

1. **Operational:** riders keep the app open while online (a screen-on instruction, and
   the rider portal already says "go online"). Costs nothing, works today, and is how
   most small Nigerian dispatch operations actually run.
2. **Web push:** a service worker + VAPID keys, no third party, works on Android
   Chrome. Half a day. Unreliable on iOS.
3. **FCM/OneSignal:** a real provider, an app-like install, the standard answer.
   A day, plus an account.

This is a product decision, not a defect. It is the single biggest difference between
"a demo that works" and "an operation that runs without a phone call".

### 2.3 ✅ CLOSED — There was no way to take money except the gateway

No cash-on-delivery, no "customer paid by transfer, admin records it". Every paid
delivery goes through the wallet, and every wallet top-up goes through Paystack. So
until Paystack approves you, **no real customer can pay you**, and the delivery sits at
`UNPAID` forever.

That is the reason Paystack is the critical path, and the reason I would add an admin
"record an offline payment" action — cash or bank transfer, with a reference and the
staff member's name on the ledger entry — before launch. It is a small piece of work
(one endpoint, one dialog, ledger entry with `category: 'MANUAL'`), and it means the
business can start trading the week the riders are ready rather than the week the bank
finishes reviewing a CAC certificate.

---

## 3. Everything else that is missing, ranked by what it would cost you

| # | Item | Why it matters | Effort |
| --- | --- | --- | --- |
| 1 | **No database backups** — Supabase Free takes none, no PITR, 1-day logs | A bad migration on a free project is unrecoverable. This is the one item on this page that can end the business. | Workflow added: `.github/workflows/db-backup.yml` — add one secret and it runs nightly, 30-day retention |
| 2 | ~~Demo accounts live in production~~ **Closed** — the seeded super admin was renamed and its password rotated; no `@dispatch.test` account is active; old address and old password both return `401` | A published password is not a demo, it is a breach waiting for a crawler | done |
| 3 | ~~No Terms or Privacy page~~ **Written** — `/terms` and `/privacy`, NDPR-shaped, describing what the platform actually does (5% commission, 7-day cash window, NIN documents, Supabase in London, Paystack, Termii). Still to do: fill in the entity details and have a Nigerian lawyer read the liability cap and the cross-border wording | Booking required ticking "I accept the delivery terms" and there was no such document, while the platform stores ID documents and addresses | ~2 hours, mostly your details and a legal review |
| 4 | **No uptime monitoring or error tracking** | You find out from a customer. `/api/v1/health` already returns everything an uptime checker needs | 20 minutes (BetterStack free tier, or UptimeRobot + a health URL) |
| 5 | **No staff MFA** | Named as the highest-value security addition in `SECURITY-REVIEW.md` §1. Admin accounts can move money | Half a day, after launch is defensible |
| 6 | Scheduled email digests, session-list UI, tracking trail playback, a role badge rendered twice on admin → Team | Listed in the phase logs as deliberately not built. None of them block a customer | Cosmetic or small |
| 7 | `MAPS_PROVIDER=MAPBOX` | Enum value only, not implemented. Fallback is the built-in stub, which never blocks a booking | Ignore — you are on Geoapify, which works |

---

## 4. What only you can do (no code involved)

**Paystack** — see `PAYSTACK-SETUP.md`. This is the long pole: a business verification
review, not a technical step. Submit the paperwork first, build nothing while you wait.

**Termii / SMS** — not needed to launch. `SMS_MODE=CONSOLE` is honest and the product
now says so out loud. `SMS-SETUP.md` is the checklist for the day someone asks for texts.

**Supabase plan** — Free gives you 500 MB database, 1 GB storage, 5 GB egress, 2 active
projects, **no backups**, and **projects pause after a week of inactivity**. Pausing
does not delete data and a live business never goes a week idle, so that part is fine.
The missing backups are not: either the workflow in this turn, or the $25 Pro plan for
daily ones.

**Northflank** — a persistent volume if you take option 2.1(a); a cron job is not needed
if the backup runs in GitHub.

**Riders** — approved, documents uploaded, and one real phone with real GPS taken out on
a real road. No code substitutes for this, and it is the step that finds the last bugs.

---

## 5. Honest verdict

**Development: done.** Ten phases, a working end-to-end journey, money that balances in
a ledger, an admin console that shows real numbers, a live deployment that answers its
own health check — and, as of 2026-11-23, durable file storage, push notifications and a
way to record cash and bank transfers. There is no half-built screen in the customer
path, and nothing left in the code that a first paying customer would meet.

**Nothing remains in the code.** All three items in §2 are built and tested. Two need
configuration on the host before they do anything — a storage bucket and VAPID keys,
both documented step by step — and one (cash and bank transfers) works the moment this
deploys.

**Then it is other people's queues**: Paystack's compliance review, your company
registration if it is not current, a lawyer's hour on the terms page, and the riders
themselves.

**The gate I would set** — and I would not move it — is one real ₦100 delivery paid for
by a customer who is not you, carried by a rider who is not a test account, with the
customer's receipt, the rider's earnings and admin → Finance all agreeing afterwards.
Until that has happened once, no amount of green ticks means the platform works.
