#!/usr/bin/env node
/**
 * WIRE UP /status AND /health/strict
 *
 * Why a script instead of "here are the edited files": your working copy has moved
 * on since the copy I can see (legal pages, commission pages), and replacing whole
 * files would quietly undo that. This inserts three small pieces and touches
 * nothing else.
 *
 * Run from the repository root:
 *
 *   node scripts/add-status-page.mjs
 *
 * Safe to run twice: every change is skipped if it is already there, and each
 * file gets a one-time `.before-status` backup.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const results = [];
function note(file, message) {
  results.push(`  ${file}: ${message}`);
}

function read(file) {
  const path = join(root, file);
  if (!existsSync(path)) {
    note(file, 'MISSING — skipped');
    return null;
  }
  const text = readFileSync(path, 'utf8');
  // Keep the file's own line endings. Rewriting a CRLF file as LF turns a 3-line
  // change into a 300-line diff, which is how real edits get lost in a review.
  return { path, text, eol: text.includes('\r\n') ? '\r\n' : '\n' };
}

function backup(file, src) {
  const bak = join(root, `${file}.before-status`);
  if (!existsSync(bak)) writeFileSync(bak, src.text);
}

function toLines(src) {
  return src.text.split(src.eol);
}

function save(src, lines, file) {
  backup(file, src);
  writeFileSync(src.path, lines.join(src.eol));
}

/* ── 1. frontend/src/App.tsx ────────────────────────────────────────────── */

{
  const file = 'frontend/src/App.tsx';
  const src = read(file);
  if (src) {
    const lines = toLines(src);
    let changed = false;

    if (!src.text.includes('pages/StatusPage')) {
      // After the last `const X = lazy(...)` line, which is where the other pages live.
      let lastLazy = -1;
      lines.forEach((line, i) => {
        if (/^const \w+ = lazy\(/.test(line)) lastLazy = i;
      });
      const insertion = 'const StatusPage = lazy(() => import("./pages/StatusPage"));';
      if (lastLazy >= 0) {
        lines.splice(lastLazy + 1, 0, insertion);
        changed = true;
      } else {
        note(file, 'could not find a lazy() line to sit beside — add the import by hand');
      }
    }

    let routeAdded = false;
    if (!/path="\/status"/.test(src.text)) {
      // The catch-all is usually spread over several lines:
      //     <Route
      //       path="*"
      //  so find `path="*"` first and step back to its opening `<Route`.
      const marker = lines.findIndex((line) => /path="\*"/.test(line));
      if (marker >= 0) {
        let at = marker;
        if (!/<Route/.test(lines[at])) {
          while (at > 0 && !/^\s*<Route\s*$/.test(lines[at])) at -= 1;
        }
        lines.splice(at, 0, '        <Route path="/status" element={<StatusPage />} />', '');
        routeAdded = true;
      } else {
        note(file, 'could not find the catch-all route — add this by hand inside <Routes>:');
        note(file, '    <Route path="/status" element={<StatusPage />} />');
      }
    }

    if (changed || routeAdded) {
      backup(file, src);
      writeFileSync(src.path, lines.join(src.eol));
      if (changed) note(file, 'StatusPage import added');
      if (routeAdded) note(file, 'route /status added');
    } else {
      note(file, 'already wired — unchanged');
    }
  }
}

/* ── 2. frontend/src/pages/LandingPage.tsx — a footer link ──────────────── */

{
  const file = 'frontend/src/pages/LandingPage.tsx';
  const src = read(file);
  if (src) {
    if (src.text.includes('to="/status"')) {
      note(file, 'footer link already there — unchanged');
    } else {
      const lines = toLines(src);
      const anchor = lines.findIndex((line) => line.includes('Staff access is by invitation'));
      if (anchor >= 0) {
        const indent = (lines[anchor].match(/^\s*/) ?? [''])[0];
        lines.splice(
          anchor,
          0,
          `${indent}<Link to="/status" className="transition-colors hover:text-white">`,
          `${indent}  System status`,
          `${indent}</Link>`,
        );
        save(src, lines, file);
        note(file, 'footer link added');
      } else {
        note(file, 'footer anchor not found — add a "System status" link to the footer by hand');
      }
    }
  }
}

/* ── 3. backend/src/health/health.controller.ts — 503 when degraded ─────── */

{
  const file = 'backend/src/health/health.controller.ts';
  const src = read(file);
  if (src) {
    if (src.text.includes("@Get('strict')")) {
      note(file, 'strict endpoint already there — unchanged');
    } else {
      const lines = toLines(src);
      let changed = false;

      // 3a. imports — `+ Res` before the closing brace, with the comma that the
      // naive string replace forgets (which produced `HttpStatus Res` and a TS error).
      const importAt = lines.findIndex((line) => line.startsWith('import {') && line.includes('@nestjs/common'));
      if (importAt >= 0 && !/\bRes\b/.test(lines[importAt])) {
        lines[importAt] = lines[importAt].replace(/(\w)(\s*\}\s*from)/, '$1, Res$2');
        if (/\bRes\b/.test(lines[importAt])) {
          lines.splice(importAt + 1, 0, "import type { Response } from 'express';");
          changed = true;
        } else {
          note(file, 'could not add Res to the @nestjs/common import — add it by hand');
        }
      }

      // 3b. the handler, before the liveness probe
      const anchor = lines.findIndex((line) => line.includes('Liveness probe'));
      if (anchor >= 0) {
        const block = `  /**
   * GET /api/v1/health/strict
   *
   * Same answer as /health, but with an honest status code: 503 when a dependency
   * is down. /health must keep returning 200 — container orchestrators poll it, and
   * a momentary Redis blip should not restart every container. The price of that is
   * that a monitor checking "did I get a 200?" cannot see a database outage, so
   * monitoring watches this instead. Every free uptime service understands a 503.
   */
  @Get('strict')
  async strict(@Res({ passthrough: true }) res: Response) {
    const body = await this.health();
    if (body.status !== 'ok') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return body;
  }
`;
        // Before the comment line, NOT before the `};` that closes the previous method.
        lines.splice(anchor, 0, ...block.trimEnd().split('\n'), '');
        changed = true;
      } else {
        note(file, 'liveness anchor not found — add the strict route by hand');
      }

      if (changed) {
        save(src, lines, file);
        note(file, 'GET /health/strict added');
      }
    }
  }
}

console.log('\nStatus page + monitoring endpoint\n');
for (const line of results) console.log(line);
console.log(`
Next:
  1. Check the edits:            git diff --stat
  2. Backend types:              cd backend ; npx tsc -p tsconfig.json --noEmit
  3. Frontend build:             cd .. ; npm run build -w @dispatch/web
  4. Commit, push, let Northflank rebuild api and web.
  5. Then point UptimeRobot at:  https://traderswelfarelogistics.online/api/v1/health/strict
     Expect HTTP 200 while healthy and 503 when Postgres or Redis is down.
`);
