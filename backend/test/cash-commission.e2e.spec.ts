import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import type { PrismaService } from '../src/infra/prisma/prisma.service';
import type { RedisService } from '../src/infra/redis/redis.service';
import type { PasswordService } from '../src/auth/password.service';
import { LedgerService } from '../src/ledger/ledger.service';
import { EarningsScheduler } from '../src/withdrawals/earnings.scheduler';
import { CashCommissionService } from '../src/cash/cash-commission.service';
import { createTestApp } from './helpers/app';
import {
  clearRateLimits,
  createApprovedRider,
  createStaff,
  registerAndActivateCustomer,
  resetUsers,
} from './helpers/auth-test-helpers';

/**
 * RIDER CASH COMMISSION — the company's 5% on cash-on-delivery
 * ─────────────────────────────────────────────────────────────────────────────
 * The promise this suite proves, in the order a rider lives it:
 *
 *   1. He completes a cash job and is told, in that response, how much of the
 *      company's money he is now holding and when it is due.
 *   2. That debt is a row and a real receivable in the ledger — not a comment.
 *   3. His cash earnings never become withdrawable, so the platform cannot pay
 *      him the same kobo twice.
 *   4. He clears it (from his balance, or by declaring a transfer) and his
 *      account comes back on its own.
 *   5. If he does not, the sweep pauses him automatically after the grace period,
 *      he cannot go online or accept a job, and clearing it un-pauses him with no
 *      staff member involved.
 */
describe('cash-on-delivery commission', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let passwords: PasswordService;
  let ledger: LedgerService;
  let earnings: EarningsScheduler;
  let cash: CashCommissionService;

  const PICKUP = { address: '12 Adeola Odeku Street, Victoria Island', lat: 6.4281, lng: 3.4219 };
  const DEST = { address: '5 Bode Thomas Street, Surulere', lat: 6.4969, lng: 3.3481 };

  beforeAll(async () => {
    ({ app, prisma, redis, passwords } = await createTestApp());
    ledger = app.get(LedgerService);
    earnings = app.get(EarningsScheduler);
    cash = app.get(CashCommissionService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetUsers(prisma);
    await clearRateLimits(redis);
  });

  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const balanceOf = (code: string) => ledger.accountBalance(code);

  const book = async (token: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/deliveries')
      .set(as(token))
      .send({
        deliveryType: 'STANDARD',
        pickup: { ...PICKUP, contactName: 'Ada Okafor', contactPhone: '+2348039876543' },
        destination: { ...DEST, contactName: 'Chinedu Eze', contactPhone: '+2348069876543' },
        packageCategory: 'DOCUMENTS',
        packageDescription: 'Signed contracts',
        packageWeightKg: 0.5,
        recipientName: 'Chinedu Eze',
        recipientPhone: '+2348069876543',
        acceptTerms: true,
        paymentMethod: 'CASH',
      })
      .expect(201);
    return { id: res.body.id as string, reference: res.body.reference as string, chargeKobo: BigInt(res.body.chargeKobo) };
  };

  /** Books, assigns and completes one job. `prepaid` decides which money path it takes. */
  const runJob = async (riderToken: string, riderId: string, options: { prepaid?: boolean } = {}) => {
    const customer = await registerAndActivateCustomer(app);
    const delivery = await book(customer.accessToken);
    await prisma.delivery.update({
      where: { id: delivery.id },
      data: {
        riderId,
        status: 'ARRIVED_AT_DESTINATION',
        ...(options.prepaid ? { paymentStatus: 'PAID' as const } : {}),
        otpHash: createHash('sha256').update('123456').digest('hex'),
      },
    });
    const res = await request(app.getHttpServer())
      .post(`/api/v1/rider/jobs/${delivery.id}/complete`)
      .set(as(riderToken))
      .send({ otp: '123456' })
      .expect(201);
    const debt = await prisma.riderCashCommission.findUnique({ where: { deliveryId: delivery.id } });
    return { delivery, body: res.body, debt };
  };

  const riderWithCashJob = async (options: { prepaid?: boolean; withDocuments?: boolean } = {}) => {
    const rider = await createApprovedRider(prisma, passwords, app, {
      withDocuments: options.withDocuments ?? false,
    });
    const job = await runJob(rider.accessToken, rider.riderId, options);
    const earning = await prisma.riderEarning.findFirstOrThrow({ where: { deliveryId: job.delivery.id } });
    const debt = await prisma.riderCashCommission.findFirstOrThrow({
      where: { deliveryId: job.delivery.id },
    });
    return { rider, job, earning, debt };
  };

  /* ────────────────── 1. the debt exists, and he is told ────────────────── */

  it('tells the rider what he now owes, and books it as a receivable', async () => {
    const { rider, job, earning, debt } = await riderWithCashJob();

    // In the completion response — before he leaves the doorstep.
    expect(job.body.cashCommission).not.toBeNull();
    expect(job.body.cashCommission.amountKobo).toBe(debt.amountKobo.toString());
    expect(job.body.cashCommission.message).toContain('commission');

    // The amount is exactly the commission, not the whole bill.
    expect(debt.amountKobo).toBe(earning.commissionKobo);
    expect(debt.amountKobo + earning.netKobo).toBe(job.delivery.chargeKobo);
    expect(await balanceOf('1100_RIDER_CASH_RECEIVABLE')).toBe(debt.amountKobo);

    // The dashboard view: a number, a deadline, and a way out.
    const summary = await request(app.getHttpServer())
      .get('/api/v1/rider/cash')
      .set(as(rider.accessToken))
      .expect(200);
    expect(summary.body.outstandingKobo).toBe(debt.amountKobo.toString());
    expect(summary.body.outstandingCount).toBe(1);
    expect(summary.body.blocked).toBe(false);
    expect(summary.body.debts[0].reference).toBe(job.delivery.reference);
    expect(summary.body.debts[0].isOverdue).toBe(false);
    expect(summary.body.message).toContain(summary.body.formatted.outstanding);

    expect(await balanceOf('2100_RIDER_EARNINGS_PAYABLE')).toBe(0n);
    const trial = await ledger.trialBalance();
    expect(trial.balanced).toBe(true);
  });

  /* ────────────────── 2. clearing it from earnings ────────────────── */

  it('lets him clear the debt from earnings, and pays out less afterwards', async () => {
    const rider = await createApprovedRider(prisma, passwords, app, { withDocuments: false });

    // First a prepaid job, so he has withdrawable earnings sitting with us.
    await runJob(rider.accessToken, rider.riderId, { prepaid: true });
    const prepaidEarning = await prisma.riderEarning.findFirstOrThrow({
      where: { riderId: rider.riderId, status: 'PENDING' },
    });
    await prisma.riderEarning.update({
      where: { id: prepaidEarning.id },
      data: { availableAt: new Date(Date.now() - 1000) },
    });
    await earnings.releaseMatured();

    // Then a cash job, which puts him in our debt.
    const { debt } = await runJob(rider.accessToken, rider.riderId);
    if (!debt) throw new Error('the cash job created no commission debt');
    expect(await balanceOf('1100_RIDER_CASH_RECEIVABLE')).toBe(debt.amountKobo);

    const summary = await request(app.getHttpServer())
      .get('/api/v1/rider/cash')
      .set(as(rider.accessToken))
      .expect(200);
    expect(summary.body.offsettableKobo).toBe(prepaidEarning.netKobo.toString());

    const settled = await request(app.getHttpServer())
      .post('/api/v1/rider/cash/settle-from-earnings')
      .set(as(rider.accessToken))
      .send({})
      .expect(201);
    expect(settled.body.stillOwingKobo).toBe('0');
    expect(settled.body.blocked).toBe(false);

    // The receivable is gone and the payable shrank by the same amount: the two
    // debts cancelled instead of one of them being invented.
    expect(await balanceOf('1100_RIDER_CASH_RECEIVABLE')).toBe(0n);
    expect(await balanceOf('2100_RIDER_EARNINGS_PAYABLE')).toBe(
      prepaidEarning.netKobo - debt.amountKobo,
    );

    // And the withdrawal screen now shows less money, because a negative
    // adjustment was recorded — he cannot settle and then withdraw it too.
    const money = await request(app.getHttpServer())
      .get('/api/v1/rider/earnings')
      .set(as(rider.accessToken))
      .expect(200);
    expect(money.body.withdrawableKobo).toBe((prepaidEarning.netKobo - debt.amountKobo).toString());

    // Tapping again is a clear message, not a second settlement.
    const again = await request(app.getHttpServer())
      .post('/api/v1/rider/cash/settle-from-earnings')
      .set(as(rider.accessToken))
      .send({})
      .expect(409);
    expect(again.body.error.code).toBe('NOTHING_OWED');

    const trial = await ledger.trialBalance();
    expect(trial.balanced).toBe(true);
  });

  it('refuses an offset when the balance cannot cover the whole debt', async () => {
    const { rider } = await riderWithCashJob();
    const res = await request(app.getHttpServer())
      .post('/api/v1/rider/cash/settle-from-earnings')
      .set(as(rider.accessToken))
      .send({})
      .expect(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_BALANCE');
    // Nothing was touched.
    expect(await balanceOf('1100_RIDER_CASH_RECEIVABLE')).toBeGreaterThan(0n);
  });

  /* ────────────────── 3. declaring a transfer ────────────────── */

  it('accepts a declared transfer with a reference and books it to clearing, not to the bank', async () => {
    const { rider, debt } = await riderWithCashJob();

    // No reference, no settlement: an unreconcilable payment is not a payment.
    const noRef = await request(app.getHttpServer())
      .post('/api/v1/rider/cash/declare-payment')
      .set(as(rider.accessToken))
      .send({ method: 'BANK_TRANSFER' })
      .expect(422);
    expect(noRef.body.error.code).toBe('VALIDATION_FAILED');

    const settled = await request(app.getHttpServer())
      .post('/api/v1/rider/cash/declare-payment')
      .set(as(rider.accessToken))
      .send({ method: 'BANK_TRANSFER', reference: 'GTB-20261130-8842' })
      .expect(201);
    expect(settled.body.stillOwingKobo).toBe('0');

    // Money we have been told about but have not matched to a statement is not
    // in the bank account yet.
    expect(await balanceOf('1100_RIDER_CASH_RECEIVABLE')).toBe(0n);
    expect(await balanceOf('1000_CASH_CLEARING')).toBe(debt.amountKobo);
    expect(await balanceOf('1030_BANK_MAIN')).toBe(0n);

    const stored = await prisma.riderCashCommission.findUniqueOrThrow({ where: { id: debt.id } });
    expect(stored.status).toBe('SETTLED');
    expect(stored.method).toBe('BANK_TRANSFER');
    expect(stored.reference).toBe('GTB-20261130-8842');

    const trial = await ledger.trialBalance();
    expect(trial.balanced).toBe(true);
  });

  /* ────────────────── 4. the automatic pause ────────────────── */

  it('pauses the account, lets him keep seeing offers, refuses every accept, and lifts the moment he pays', async () => {
    // Documents approved, so the only thing standing between him and a job is the debt.
    const { rider } = await riderWithCashJob({ withDocuments: true });

    // Two weeks later: still unpaid.
    const later = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const sweep = await cash.enforceGrace(later);
    expect(sweep.paused).toBe(1);

    const paused = await prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
    expect(paused.cashBlockedAt).not.toBeNull();

    // The pause is NOT a lockout: he can still go online, because the point is that
    // he sees the work he is losing rather than a dead app.
    await request(app.getHttpServer())
      .post('/api/v1/rider/availability')
      .set(as(rider.accessToken))
      .send({ availability: 'ONLINE' })
      .expect(201);

    // The offer arrives like any other…
    const customer = await registerAndActivateCustomer(app);
    await book(customer.accessToken);
    const offers = await request(app.getHttpServer())
      .get('/api/v1/rider/offers')
      .set(as(rider.accessToken))
      .expect(200);
    expect(offers.body.length).toBeGreaterThanOrEqual(1);
    const offer = offers.body[0] as { assignmentId: string };

    // …and the wall is at accept, with a sentence naming the amount.
    const refused = await request(app.getHttpServer())
      .post(`/api/v1/rider/offers/${offer.assignmentId}/accept`)
      .set(as(rider.accessToken))
      .expect(403);
    expect(refused.body.error.code).toBe('CASH_COMMISSION_PAUSED');
    expect(refused.body.error.message).toMatch(/commission/i);
    expect(refused.body.error.message).toMatch(/₦|NGN/);

    // The dashboard agrees, so the app can warn him before he taps anything.
    const profile = await request(app.getHttpServer())
      .get('/api/v1/rider/profile')
      .set(as(rider.accessToken))
      .expect(200);
    expect(profile.body.cashCommission.paused).toBe(true);
    expect(BigInt(profile.body.cashCommission.owedKobo)).toBeGreaterThan(0n);

    // Once is enough: the sweep is idempotent and does not re-pause him.
    expect((await cash.enforceGrace(later)).paused).toBe(0);

    // He pays. Nobody at the office does anything.
    const settled = await request(app.getHttpServer())
      .post('/api/v1/rider/cash/declare-payment')
      .set(as(rider.accessToken))
      .send({ method: 'BANK_TRANSFER', reference: 'UBA-77120' })
      .expect(201);
    expect(settled.body.unblocked).toBe(true);

    const released = await prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
    expect(released.cashBlockedAt).toBeNull();

    // And the very next offer is his to take — no waiting for a sweep, no staff.
    await book(customer.accessToken);
    const fresh = await request(app.getHttpServer())
      .get('/api/v1/rider/offers')
      .set(as(rider.accessToken))
      .expect(200);
    const next = fresh.body.at(-1) as { assignmentId: string };
    await request(app.getHttpServer())
      .post(`/api/v1/rider/offers/${next.assignmentId}/accept`)
      .set(as(rider.accessToken))
      .expect(201);

    const after = await request(app.getHttpServer())
      .get('/api/v1/rider/cash')
      .set(as(rider.accessToken))
      .expect(200);
    expect(after.body.outstandingKobo).toBe('0');
    expect(after.body.settledCount).toBe(1);
    expect(after.body.blocked).toBe(false);
    expect(after.body.debts[0].paymentReference).toBe('UBA-77120');
    expect(await balanceOf('1100_RIDER_CASH_RECEIVABLE')).toBe(0n);
  });

  it('never pauses a rider inside the grace period', async () => {
    const { rider } = await riderWithCashJob();
    const sweep = await cash.enforceGrace(new Date(Date.now() + 24 * 60 * 60 * 1000));
    expect(sweep.paused).toBe(0);
    const fresh = await prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
    expect(fresh.cashBlockedAt).toBeNull();
  });

  /* ────────────────── 5. the office view ────────────────── */

  it('gives finance the total owed and how much of it is late', async () => {
    const { debt } = await riderWithCashJob();
    const staff = await createStaff(prisma, passwords, ['FINANCE_MANAGER']);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: staff.email, password: staff.password, audience: 'ADMIN' })
      .expect(201);

    const totals = await request(app.getHttpServer())
      .get('/api/v1/admin/finance/cash-commissions/summary')
      .set(as(login.body.accessToken))
      .expect(200);
    expect(totals.body.outstandingKobo).toBe(debt.amountKobo.toString());
    expect(totals.body.outstandingCount).toBe(1);
    expect(totals.body.overdueCount).toBe(0);
    expect(totals.body.graceDays).toBe(7);

    // A rider cannot reach the office view at all.
    const other = await createApprovedRider(prisma, passwords, app, { withDocuments: false });
    await request(app.getHttpServer())
      .get('/api/v1/admin/finance/cash-commissions/summary')
      .set(as(other.accessToken))
      .expect(403);
  });
});
