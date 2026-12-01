/**
 * THE ACCOUNT THAT NOBODY REMEMBERS CREATING
 *
 * The platform shipped with demo logins so the portals could be demonstrated:
 * `admin@dispatch.test / Admin@12345` and a rider beside it. They work. They were still
 * working on the live site months later, with the password written in a text file —
 * verified, not assumed: a plain POST to /api/v1/auth/login with those credentials
 * returned a valid access token for an ADMIN account.
 *
 * A published password on an admin account is not a demo, it is an open door: the admin
 * console can approve riders, move money and read every delivery. This module is the
 * boot-time check that makes the door visible. It does not disable anything — deleting
 * a staff account silently is worse than warning about it — it names the accounts and
 * says what to do.
 *
 * Deliberately narrow. It only recognises the addresses this platform actually seeded,
 * because a heuristic that flags real customers' emails would teach everyone to ignore
 * the warning.
 */

const DEMO_EMAILS = new Set([
  'admin@dispatch.test',
  'demo.customer@dispatch.test',
  'demo.rider@dispatch.test',
  'customer@dispatch.test',
  'rider@dispatch.test',
  'staff@dispatch.test',
]);

/** True for an address this platform seeded as a demonstration account. */
export function isKnownDemoEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalised = email.trim().toLowerCase();
  return DEMO_EMAILS.has(normalised) || normalised.endsWith('@dispatch.test');
}

/** `admin@dispatch.test` → `a***@dispatch.test`. Enough to identify, not enough to log in with. */
export function maskEmail(email: string): string {
  const [local = '', domain] = email.split('@');
  if (!domain) return '***';
  return `${local.slice(0, 1)}***@${domain}`;
}

/**
 * One sentence for the boot log, or null when there is nothing to say.
 *
 * The list is capped: a warning nobody can finish reading is a warning nobody reads.
 */
export function describeDemoAccounts(
  accounts: Array<{ email: string | null; type: string }>,
  environment: string,
): string | null {
  if (accounts.length === 0) return null;

  const named = accounts
    .slice(0, 5)
    .map((account) => `${maskEmail(account.email ?? '')} (${account.type.toLowerCase()})`)
    .join(', ');
  const more = accounts.length > 5 ? ` and ${accounts.length - 5} more` : '';

  return (
    `${accounts.length} demonstration account${accounts.length === 1 ? ' is' : 's are'} still ACTIVE in ${environment}: ` +
    `${named}${more}. These passwords have been published — disable them in admin → Team before real customers arrive.`
  );
}
