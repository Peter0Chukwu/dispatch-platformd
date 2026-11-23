import { describe, expect, it } from 'vitest';
import { offlinePaymentSchema } from '@dispatch/shared';
import { LedgerService } from '../src/ledger/ledger.service';
import { ACCOUNTS } from '../src/ledger/accounts';

/**
 * MONEY THAT DID NOT COME THROUGH A GATEWAY
 *
 * Two things are easy to get wrong and expensive to get wrong: accepting a bank
 * transfer with no reference (unreconcilable) and posting cash into Paystack's
 * clearing account (a balance that belongs to nobody). Both are asserted here.
 */
describe('recording an offline payment', () => {
  it('takes cash with nothing but the method', () => {
    const parsed = offlinePaymentSchema.safeParse({ method: 'CASH' });
    expect(parsed.success).toBe(true);
  });

  it('insists on a reference for a bank transfer', () => {
    expect(offlinePaymentSchema.safeParse({ method: 'BANK_TRANSFER' }).success).toBe(false);
    expect(offlinePaymentSchema.safeParse({ method: 'BANK_TRANSFER', reference: '   ' }).success).toBe(false);
    expect(offlinePaymentSchema.safeParse({ method: 'BANK_TRANSFER', reference: 'GTB-99213' }).success).toBe(true);
  });

  it('rejects an amount that is not a positive number of naira', () => {
    expect(offlinePaymentSchema.safeParse({ method: 'CASH', amountNaira: 0 }).success).toBe(false);
    expect(offlinePaymentSchema.safeParse({ method: 'CASH', amountNaira: -50 }).success).toBe(false);
    expect(offlinePaymentSchema.safeParse({ method: 'CASH', amountNaira: '1500' }).success).toBe(true);
  });
});

describe('where offline money lands in the ledger', () => {
  it('routes cash to the cash account and a transfer to the bank account', () => {
    expect(LedgerService.clearingFor('CASH')).toBe(ACCOUNTS.CASH_CLEARING);
    // This was the bug: a bank transfer used to fall through to Paystack's clearing
    // account, so the bank balance and Paystack's balance both lied by the same amount.
    expect(LedgerService.clearingFor('BANK_TRANSFER')).toBe(ACCOUNTS.BANK_MAIN);
    expect(LedgerService.clearingFor('PAYSTACK')).toBe(ACCOUNTS.PAYSTACK_CLEARING);
    expect(LedgerService.clearingFor('WALLET')).toBe(ACCOUNTS.CUSTOMER_WALLET_LIABILITY);
  });

  it('refuses a provider it has no account for instead of guessing one', () => {
    expect(() => LedgerService.clearingFor('BITCOIN')).toThrow();
  });
});
