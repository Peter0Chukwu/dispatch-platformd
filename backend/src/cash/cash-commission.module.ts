import { Module } from '@nestjs/common';
import { LedgerModule } from '../ledger/ledger.module';
import { PushModule } from '../push/push.module';
import { CashCommissionService } from './cash-commission.service';
import { CashCommissionController } from './cash-commission.controller';
import { AdminCashController } from './admin-cash.controller';
import { CashCommissionScheduler } from './cash-commission.scheduler';

/**
 * Cash-on-delivery commission: what riders owe the company, and the automatic
 * pause that backs it up. Exported so the delivery-completion transaction and the
 * go-online check can both use it.
 */
@Module({
  imports: [LedgerModule, PushModule],
  controllers: [CashCommissionController, AdminCashController],
  providers: [CashCommissionService, CashCommissionScheduler],
  exports: [CashCommissionService],
})
export class CashCommissionModule {}
