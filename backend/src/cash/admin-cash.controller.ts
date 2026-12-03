import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { RequireType } from '../auth/decorators/require-type.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { CashCommissionService } from './cash-commission.service';

const listSchema = z.object({
  status: z.enum(['OUTSTANDING', 'SETTLED', 'OVERDUE']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

const paymentsQuerySchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'REJECTED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

/**
 * The tick that makes the confirmation mean something. It is a required boolean,
 * and the service refuses `false` — so a settlement cannot be posted by a client
 * that never showed the warning.
 */
const confirmSchema = z.object({
  bankVerified: z.literal(true, {
    message: 'Confirm you have seen the money in the company account before applying this payment.',
  }),
  note: z.string().trim().max(300).optional(),
});

const rejectSchema = z.object({
  reason: z.string().trim().min(4, 'Say why it was rejected — the rider sees this').max(300),
});

const settleSchema = z.object({
  method: z.enum(['BANK_TRANSFER', 'CASH', 'ADJUSTMENT']),
  reference: z.string().trim().max(80).optional(),
  deliveryIds: z.array(z.string().uuid()).max(200).optional(),
});

/**
 * CASH COMMISSION — the office side
 *
 * Reading needs `finance:read`. Marking a debt settled moves money and needs the
 * same write permission as issuing a refund, so a support agent cannot quietly
 * wipe a rider's debt. The rider can always clear his own debt without any of
 * this — staff are here to reconcile, not to unblock.
 */
@Controller('admin/finance/cash-commissions')
@RequireType('STAFF')
export class AdminCashController {
  constructor(private readonly cash: CashCommissionService) {}

  /** Every outstanding debt, oldest and most overdue first. */
  @Get()
  @RequirePermissions('finance:read')
  async list(@Query(new ZodValidationPipe(listSchema)) query: z.infer<typeof listSchema>) {
    return this.cash.adminList(query.status, query.page, query.pageSize);
  }

  @Get('summary')
  @RequirePermissions('finance:read')
  totals() {
    return this.cash.adminTotals();
  }

  /** Record that a rider handed cash to an agent, or write a debt off. */
  @Post(':riderId/settle')
  @RequirePermissions('finance:refund:write')
  settle(
    @Param('riderId', ParseUUIDPipe) riderId: string,
    @CurrentUser('staffId') staffId: string | undefined,
    @Body(new ZodValidationPipe(settleSchema)) input: z.infer<typeof settleSchema>,
  ) {
    return this.cash.settleByStaff(riderId, staffId ?? 'system', input);
  }

  /* ────────────────── commission payments awaiting confirmation ────────────── */

  /**
   * The queue. Oldest first, because that is the order riders are waiting in,
   * and `pendingCount` is there so the dashboard can badge the tab.
   */
  @Get('payments')
  @RequirePermissions('finance:read')
  payments(@Query(new ZodValidationPipe(paymentsQuerySchema)) query: z.infer<typeof paymentsQuerySchema>) {
    return this.cash.adminPayments(query);
  }

  /** The receipt image or PDF. Private storage, streamed, never cached by a proxy. */
  @Get('payments/:paymentId/receipt')
  @RequirePermissions('finance:read')
  async receipt(
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { buffer, mimeType, fileName } = await this.cash.paymentReceipt(paymentId);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(buffer);
  }

  /**
   * THE MONEY IS IN THE BANK. Applies the payment to the rider's oldest debts,
   * un-pauses him if that was all of it, and records who confirmed it.
   */
  @Post('payments/:paymentId/confirm')
  @RequirePermissions('finance:refund:write')
  confirm(
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
    @CurrentUser('staffId') staffId: string | undefined,
    @Body(new ZodValidationPipe(confirmSchema)) input: z.infer<typeof confirmSchema>,
  ) {
    return this.cash.confirmPayment(paymentId, staffId ?? 'system', {
      bankVerified: input.bankVerified === true,
      note: input.note,
    });
  }

  /** It never arrived, or it is not what was claimed. The debt goes back on his screen. */
  @Post('payments/:paymentId/reject')
  @RequirePermissions('finance:refund:write')
  reject(
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
    @CurrentUser('staffId') staffId: string | undefined,
    @Body(new ZodValidationPipe(rejectSchema)) input: z.infer<typeof rejectSchema>,
  ) {
    return this.cash.rejectPayment(paymentId, staffId ?? 'system', input);
  }

  /** Run the pause/release pass now instead of waiting for the next minute. */
  @Post('run-sweep')
  @RequirePermissions('finance:refund:write')
  sweep() {
    return this.cash.enforceGrace();
  }
}
