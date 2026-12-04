# STATUS PAGE — APPLY THIS

Two files, one command, no edits by hand. Your working copy has moved on since the copy I can
see (legal pages, commission pages), so nothing here replaces an existing file — the script
inserts three small pieces and refuses to insert them twice.

## 1. Copy the files in

Unzip this archive over the repository root. It adds:

```
frontend/src/pages/StatusPage.tsx      the page itself (new file)
scripts/add-status-page.mjs            the wiring script (new file)
```

Nothing is overwritten. If a `git status` shows a modified file after unzipping, stop and tell me.

## 2. Run the wiring script

```
cd C:\Users\USER\Documents\dispatch-platform
```
```
node scripts/add-status-page.mjs
```

Expected:

```
  frontend/src/App.tsx: StatusPage import added
  frontend/src/App.tsx: route /status added
  frontend/src/pages/LandingPage.tsx: footer link added
  backend/src/health/health.controller.ts: GET /health/strict added
```

Run it a second time and everything should say `already ... — unchanged`. That is the proof it
is safe.

Each touched file gets a one-time backup next to it (`App.tsx.before-status` and so on), so
`git checkout <file>` is not your only way back. Delete them once you are happy.

## 3. Check the diff before you build

```
git diff --stat
```

You should see four files, and the App.tsx change should be **two lines**: one `const StatusPage
= lazy(...)` beside the other lazy imports, and one `<Route path="/status" ... />` just above the
catch-all. If the diff is larger than that, stop and paste it to me — the script matched
something unexpected.

## 4. Build both halves

```
cd C:\Users\USER\Documents\dispatch-platform\backend
```
```
npx tsc -p tsconfig.json --noEmit
```
```
cd C:\Users\USER\Documents\dispatch-platform
```
```
npm run build -w @dispatch/web
```

Both must be silent. I have run both of these here against the same changes and both are clean.

## 5. Commit, push, rebuild

```
git add -A
```
```
git commit -m "Add public status page and a 503-when-degraded health endpoint"
```
```
git push
```

Then redeploy **api** and **web** on Northflank. After the deploy:

- `https://traderswelfarelogistics.online/status` — the page
- `https://traderswelfarelogistics.online/api/v1/health/strict` — must return **200** with
  `"status":"ok"`
- `https://traderswelfarelogistics.online/api/v1/health` — unchanged, still always 200

## 6. Re-point the monitor

UptimeRobot → the `traderswelfarelogistics.online` monitor → **Edit** → URL:

```
https://traderswelfarelogistics.online/api/v1/health/strict
```

Type: **HTTP(s)** — no keyword needed, which is the whole point: free plans lock keyword
monitors behind a paid upgrade, but every plan understands a `503`.

Keep a second monitor on `https://traderswelfarelogistics.online/` so you also learn when the
web app itself is gone, even if the API is fine.

**Prove it fires.** Stop the api service on Northflank for two minutes (or scale it to zero).
The monitor must go DOWN and email you. Start it again. A monitor you have never seen fire is
decoration.

---

## What the two pieces do

**`/status`** reads the platform's own `/api/v1/health` every minute and translates internal
mode strings into sentences. It never prints a host, a key or a mode name. Its rules:

| Situation | What it says |
| --- | --- |
| Everything answering | "Everything is working" — green |
| Postgres down | "Some of the platform is down" — red, booking and tracking affected |
| Redis down | amber, booking still works, live positions reduced |
| SMS provider not configured | "Text messages — not switched on", *codes arrive by email instead* |
| Card payments not live yet | "Card payments — not switched on", *pay on delivery is available* |
| Browser cannot reach the API at all | red: "We cannot reach our servers right now" |

That last one matters: the page does not keep showing a stale green tick when it has lost
contact. A status page that lies during an outage is worse than no status page.

**`GET /api/v1/health/strict`** is the same JSON as `/health` with an honest status code — `503`
when Postgres or Redis is down. `/health` deliberately keeps returning `200` because Northflank
polls it and a moment of Redis trouble must not restart every container. The trade-off is that a
monitor watching for a `200` cannot see a database outage through `/health`; `strict` is the
endpoint that closes that gap.

## Why a page and not a pop-up

A pop-up on a dispatch site interrupts the one thing the customer came to do, and it is shown to
everybody forever, including the 99% of the time when nothing is wrong. A page:

- can be linked from the footer, so it is found when somebody is worried;
- is the URL you paste into a WhatsApp reply ("check twl…/status, we're on it");
- is the thing your uptime monitor can be compared against, so you are never guessing.

**The one exception, and it is worth building later:** an *incident strip* — a single line across
the top of the customer and rider apps that appears **only while the API reports degraded** and
disappears by itself. That is not a pop-up; it is the same information, shown only when it is
true. I have deliberately not built it yet: it needs the health signal cached on the client so a
customer mid-booking does not see the banner flicker on a single failed request.

---

## Honestly verified, and what is not

- `npx tsc -p tsconfig.json --noEmit` in `backend/` — **clean** with the new endpoint.
- `npm run build -w @dispatch/web` — **clean** with the page, route and footer link.
- The script — run twice here: first run applies four changes, second run changes nothing.
- **Not verified:** the page rendered in a real browser (no headless browser in this sandbox)
  and the `503` actually appearing with Postgres stopped (no database here). The static preview
  `status-page-preview.html` shows the layout and both states; the first thing to check after
  the deploy is that `/api/v1/health/strict` returns `200` and the page shows green.
