import { describe, expect, it } from 'vitest';
import { describeDemoAccounts, isKnownDemoEmail, maskEmail } from '../src/common/demo-accounts';

/**
 * THE PUBLISHED PASSWORD ON AN ADMIN ACCOUNT
 *
 * Verified against the live site, not assumed: a POST to /api/v1/auth/login with
 * admin@dispatch.test / Admin@12345 returned a valid ADMIN access token. These tests
 * cover the boot-time warning that makes that visible — it names the accounts, masks
 * the addresses, and stays quiet about real customers so nobody learns to ignore it.
 */
describe('spotting demonstration accounts', () => {
  it('recognises the addresses this platform seeded', () => {
    expect(isKnownDemoEmail('admin@dispatch.test')).toBe(true);
    expect(isKnownDemoEmail('  Demo.Rider@dispatch.test ')).toBe(true);
    expect(isKnownDemoEmail('someone-else@dispatch.test')).toBe(true);
    // A real customer must never be flagged, or the warning becomes noise.
    expect(isKnownDemoEmail('ada@gmail.com')).toBe(false);
    expect(isKnownDemoEmail('ops@traderswelfarelogistics.online')).toBe(false);
    expect(isKnownDemoEmail(null)).toBe(false);
  });

  it('masks an address well enough to identify and not enough to use', () => {
    expect(maskEmail('admin@dispatch.test')).toBe('a***@dispatch.test');
    expect(maskEmail('not-an-email')).toBe('***');
  });

  it('says nothing at all when the accounts are gone', () => {
    expect(describeDemoAccounts([], 'production')).toBeNull();
  });

  it('names them, counts them, and says what to do', () => {
    const message = describeDemoAccounts(
      [
        { email: 'admin@dispatch.test', type: 'STAFF' },
        { email: 'demo.rider@dispatch.test', type: 'RIDER' },
      ],
      'production',
    )!;
    expect(message).toContain('2 demonstration accounts');
    expect(message).toContain('a***@dispatch.test');
    expect(message).toContain('disable them');
    // The password is never in the log: a log is copied into tickets and chats.
    expect(message).not.toContain('Admin@12345');
  });

  it('caps the list rather than printing an unreadable wall', () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      email: `demo${index}@dispatch.test`,
      type: 'CUSTOMER',
    }));
    expect(describeDemoAccounts(many, 'production')).toContain('and 4 more');
  });
});
