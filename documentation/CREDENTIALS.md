# WHERE THE PRODUCTION CREDENTIALS LIVE

This file replaces every password that used to be written down in this repository.

**Nothing in this repository can sign in to production.** If that ever stops being true, it
is a bug, and it is the expensive kind.

---

## 1. The one staff account

Production has exactly **one** staff account, and it belongs to the owner of the business.

| What | Where it is |
| --- | --- |
| Email address | the owner's own address, held in a password manager |
| Password | the same password manager — never in this repo, never in a chat, never in a text file |
| Recovery | the email address itself (password reset); keep 2FA on that mailbox |
| Staff code | `STF-0001`, `isSuperAdmin = true` — from the original seed, renamed in place |

### History, so nobody repeats the mistake

The platform was seeded with a demonstration super admin (`admin@dispatch.test` with a fixed
password). Both were written into this documentation, which was reasonable for a local
database and catastrophic for a live one: months later a plain `POST /api/v1/auth/login`
against the public site still returned an `ADMIN` access token with those credentials. An
account that can approve riders, move money and read every delivery is not a demo.

**Closed.** The account was kept — same `staffCode`, same roles, same `isSuperAdmin`, same
history in the audit log — with the email address and password rotated. Verified afterwards
from the open internet:

```
old address, old password        → 401
new address, old password        → 401
```

`documentation/LAUNCH-READINESS.md` §0 keeps the record of the finding.

---

## 2. How the first admin is created on a new environment

`npm run db:seed` creates one super admin from two environment variables:

```
SUPER_ADMIN_EMAIL=you@yourcompany.com
SUPER_ADMIN_PASSWORD=<a real password>
SUPER_ADMIN_PHONE=+234…
```

If those are unset, the seed falls back to the demonstration defaults. That fallback exists
so a fresh clone works offline — and it is exactly why the seed is now fenced:

> **`prisma/seed.ts` refuses to run when `NODE_ENV=production`** unless
> `SEED_ALLOW_PRODUCTION=true` is explicitly set, and it refuses to use the default password
> in production even then. Setting those env vars to a real address is what makes a re-seed
> harmless: the seed upserts **by email**, so it finds the existing admin and changes nothing.

The API also audits for it: on boot, if any `@dispatch.test` account is `ACTIVE`, the log says
so in plain words (`common/demo-accounts.ts`). It warns rather than deletes, because silently
removing a staff account is worse than naming it.

---

## 3. Rotating the admin's identity

Order matters. Password first — otherwise the old password stays valid on the new address for
as long as the two steps are apart.

**Step 1 — password, through the app** (Settings → Change password, or `PATCH /auth/password`).
The app hashes with argon2id, signs out every other device and writes `PASSWORD_CHANGED` to the
audit log. Never `UPDATE users SET "passwordHash" = '…'` in SQL: that column holds an argon2id
hash, and a plaintext string there locks the account out permanently and silently.

**Step 2 — email address, in SQL** (there is no API route for it; `PATCH /auth/me` accepts only
first and last name):

```sql
UPDATE users
SET email = 'you@yourcompany.com',
    "emailVerifiedAt" = COALESCE("emailVerifiedAt", now()),
    "updatedAt" = now()
WHERE id = (SELECT "userId" FROM staff WHERE "staffCode" = 'STF-0001')
RETURNING id, email, status;
```

`users.email` and `users.phone` are both `UNIQUE` — check first:

```sql
SELECT id, email, phone FROM users
WHERE email = 'you@yourcompany.com' OR phone = '+2348012345678';
```

**Step 3 — verify from outside:**

```bash
# must be 401
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://traderswelfarelogistics.online/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"identifier":"the-old-address","password":"the-old-password","audience":"ADMIN"}'
```

**Step 4 — leaving the account.** Do not delete a staff row: audit logs, resolved complaints,
reviewed riders and processed refunds all point at it, and a suspended account is a dead
account. **Admin → Team → Suspend** revokes every session and closes live sockets immediately.
The API refuses to suspend your own account, and refuses to suspend the last active super
admin — create the replacement first.

---

## 4. Other secrets

| Secret | Rotate from | What breaks if it leaks |
| --- | --- | --- |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | platform env, then restart | Anyone can mint valid sessions. Rotating signs out every device everywhere — do it while you have no customers |
| `TERMII_API_KEY` | Termii dashboard | Someone sends SMS on your balance and sender ID |
| `RESEND_API_KEY` | Resend dashboard | Someone sends email as your domain |
| Supabase S3 access key pair | Supabase → Storage → S3 access keys | Someone reads or deletes rider ID documents. This is the one that actually matters |
| `PAYSTACK_SECRET_KEY` | Paystack dashboard | Money moves. Rotating changes the webhook HMAC key — update both together or every webhook is silently rejected |
| `DATABASE_URL` | Supabase → database password | The whole business |

**Rule for the future:** a key that has appeared in a screenshot, a chat, a support ticket or
a document is a key that has leaked. Rotate it the same day. The cost of rotation is a restart;
the cost of the alternative is a story you tell a regulator.

---

## 5. What must never happen again

1. Seeding production. (Now fenced; keep the fence.)
2. Writing a credential into a document, then committing the document.
3. A `@dispatch.test` address reaching `ACTIVE` in production — the boot audit will name it;
   treat that line in the log as an incident, not a warning.
