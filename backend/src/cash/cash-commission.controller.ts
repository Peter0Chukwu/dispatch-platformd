import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequireType } from '../auth/decorators/require-type.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AppError } from '../common/errors/app-error';
import { RateLimit } from '../common/rate-limit/rate-limit.decorator';
import { CashCommissionService } from './cash-commission.service';

const settleSchema = z.object({
  /*
   * Which debts to clear. Omitted means "everything I owe", which is what the
   * single button on the rider screen sends — asking a rider to tick boxes on a
   * phone in traffic is how debts stay unpaid.
   */
  deliveryIds: z.array(z.string().uuid()).max(50).optional(),
});

const paymentProofSchema = z.object({
  /** What he transferred, in naira — the rider types what the receipt says. */
  amountNaira: z.coerce.number().positive().max(1_000_000),
  reference: z.string().trim().min(3, 'Enter the transfer reference').max(80),
  paidAt: z.string().datetime().optional(),
  note: z.string().trim().max(500).optional(),
  /**
   * The receipt. Optional, because a rider whose phone camera is broken should
   * still be able to declare a transfer — but the admin sees "no receipt
   * attached" and decides accordingly.
   */
  receipt: z
    .object({
      mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
      base64: z.string().min(32),
    })
    .optional(),
});

const declareSchema = z.object({
  method: z.enum(['BANK_TRANSFER', 'CASH']),
  /** Transfer reference / session ID. Required for BANK_TRANSFER. */
  reference: z.string().trim().min(3).max(80).optional(),
  deliveryIds: z.array(z.string().uuid()).max(50).optional(),
});

/**
 * RIDER CASH COMMISSION
 *
 * Everything a rider needs to see what he owes the company for cash-on-delivery
 * jobs, and to clear it without phoning the office. He can never set the amount:
 * the debts are written by the completion transaction, not by him.
 */
@Controller('rider/cash')
@RequireType('RIDER')
export class CashCommissionController {
  constructor(private readonly cash: CashCommissionService) {}

  /** What he owes, what it is for, when it is due, and whether he is paused. */
  @Get()
  summary(@CurrentUser('riderId') riderId: string | undefined) {
    if (!riderId) throw AppError.forbidden('Rider profile missing');
    return this.cash.summary(riderId);
  }

  /**
   * "Clear it from my balance." Settles only what his available earnings can
   * cover, oldest debt first, and tells him what is left if that is not all of it.
   */
  @Post('settle-from-earnings')
  settleFromEarnings(
    @CurrentUser('riderId') riderId: string | undefined,
    @Body(new ZodValidationPipe(settleSchema)) input: z.infer<typeof settleSchema>,
  ) {
    if (!riderId) throw AppError.forbidden('Rider profile missing');
    return this.cash.settleFromEarnings(riderId, input.deliveryIds);
  }

  /**
   * "I have sent the money." Records the declaration with its reference so the
   * office can reconcile it, and releases the account at once — the rider should
   * not be at the mercy of when an accountant opens a bank statement.
   */
  @Post('declare-payment')
  declarePayment(
    @CurrentUser('riderId') riderId: string | undefined,
    @Body(new ZodValidationPipe(declareSchema)) input: z.infer<typeof declareSchema>,
  ) {
    if (!riderId) throw AppError.forbidden('Rider profile missing');
    return this.cash.declarePayment(riderId, input);
  }

  /**
   * The company account he must pay into. Served from configuration so the
   * number on his screen is the number the office uses — no WhatsApp screenshots
   * of account details, which is how riders get defrauded.
   */
  @Get('bank-details')
  bankDetails() {
    return this.cash.bankDetails();
  }

  /** "I have paid" — with the receipt. This does not clear the debt. */
  @Post('payments')
  @RateLimit({ points: 10, windowSeconds: 3600, keyBy: 'ip' })
  submitPayment(
    @CurrentUser('riderId') riderId: string | undefined,
    @Body(new ZodValidationPipe(paymentProofSchema)) input: z.infer<typeof paymentProofSchema>,
  ) {
    if (!riderId) throw AppError.forbidden('Rider profile missing');
    return this.cash.submitPaymentProof(riderId, input);
  }

  /** Everything he has submitted, with the status the office gave it. */
  @Get('payments')
  payments(@CurrentUser('riderId') riderId: string | undefined) {
    if (!riderId) throw AppError.forbidden('Rider profile missing');
    return this.cash.riderPayments(riderId);
  }

  /** The statement, one row per cash job. */
  @Get('statement')
  statement(
    @CurrentUser('riderId') riderId: string | undefined,
    @Query('limit') limit?: string,
  ) {
    if (!riderId) throw AppError.forbidden('Rider profile missing');
    const take = Math.min(Math.max(Number(limit) || 50, 1), 100);
    return this.cash.listDebts(riderId, take);
  }
}
