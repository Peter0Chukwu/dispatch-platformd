import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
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

  /** Run the pause/release pass now instead of waiting for the next minute. */
  @Post('run-sweep')
  @RequirePermissions('finance:refund:write')
  sweep() {
    return this.cash.enforceGrace();
  }
}
