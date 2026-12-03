import { Injectable, Logger } from '@nestjs/common';
import type { CashSettlementMethod, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { formatNaira } from '@dispatch/shared';
import { PrismaService } from '../infra/prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';
import { ACCOUNTS } from '../ledger/accounts';
import { AppConfig } from '../config/app.config';
import { AppError } from '../common/errors/app-error';
import { StorageService } from '../storage/storage.service';
import { MessagingService } from '../messaging/messaging.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

type Client = PrismaService | Prisma.TransactionClient;

export interface CashDebtView {
  id: string;
  deliveryId: string;
  reference: string;
  amountKobo: string;
  amountFormatted: string;
  status: 'OUTSTANDING' | 'SETTLED';
  collectedAt: string;
  dueAt: string;
  daysLate: number;
  isOverdue: boolean;
  settledAt: string | null;
  method: CashSettlementMethod | null;
  paymentReference: string | null;
}

export interface CashSummary {
  /** Everything the rider still owes the company, in kobo. */
  outstandingKobo: string;
  totalOutstandingKobo: string;
  /** How many cash jobs the rider still owes commission on. */
  outstandingCount: number;
  settledKobo: string;
  settledCount: number;
  /** The deadline he is racing: the earliest unpaid due date. */
  nextDueAt: string | null;
  earliestDueAt: string | null;
  overdueCount: number;
  /** True once the automatic pause has fired. */
  blocked: boolean;
  blockedAt: string | null;
  graceDays: number;
  /** The same window in hours — 24 by default. */
  graceHours: number;
  /** A proof he has sent that the office has not reviewed yet. */
  pendingPayments: {
    id: string;
    amountKobo: string;
    amountFormatted: string;
    reference: string;
    submittedAt: string;
    status: 'PENDING';
  }[];
  pendingKobo: string;
  pendingFormatted: string;
  /** True while a submitted payment is waiting, which suspends the automatic pause. */
  awaitingReview: boolean;
  /** Where to send the money, straight from configuration. */
  bank: { configured: boolean; bankName: string; accountName: string; accountNumber: string; note: string };
  /** Free text the rider app shows instead of making him work out the rule. */
  message: string;
  /** What he can clear from earnings he already has, without sending money. */
  offsettableKobo: string;
  debts: CashDebtView[];
  formatted: {
    outstanding: string;
    settled: string;
    offsettable: string;
  };
}

interface AccrueInput {
  riderId: string;
  deliveryId: string;
  amountKobo: bigint;
  collectedAt?: Date;
}

/**
 * RIDER CASH COMMISSION — the money a rider is holding for us
 * ─────────────────────────────────────────────────────────────────────────────
 * On a cash-on-delivery job the rider keeps the notes he collected at the door
 * and pays himself out of them. The company's cut therefore never reaches a bank
 * account; it sits in the rider's pocket until he hands it over.
 *
 * Before this module that debt was invisible: completion posted the whole bill
 * as if the cash were already banked, credited the rider's net earnings in full,
 * and nothing anywhere recorded the fact that the rider still owed us the
 * commission. Money owed by a rider can only be managed if it is a row.
 *
 * So: one `RiderCashCommission` per cash delivery, created on completion, due
 * after a grace period, and settled by exactly one of four methods. It is a real
 * receivable in the ledger (`1100_RIDER_CASH_RECEIVABLE`), not a note in a
 * spreadsheet.
 *
 * THE RULE THE PLATFORM ENFORCES
 *
 *   * The rider's cash earnings are marked `PAID_IN_CASH` and are never
 *     withdrawable — he already has that money. Withdrawing it again would be
 *     paying the same kobo twice.
 *   * The commission on a cash job is therefore a debt he must clear, and it is
 *     shown to him as a number with a name.
 *   * Leaving it unpaid past the grace period pauses him automatically (see
 *     `CashCommissionScheduler`); clearing it un-pauses him automatically. No
 *     staff member has to be awake for either.
 */
@Injectable()
export class CashCommissionService {
  private readonly logger = new Logger(CashCommissionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly config: AppConfig,
    private readonly storage: StorageService,
    private readonly messaging: MessagingService,
    private readonly realtime: RealtimeGateway,
  ) {}

  private get graceHours(): number {
    // 0 turns the automatic pause off, which is a legitimate opening-week choice.
    return this.config.cashCommissionGraceHours;
  }

  /** Kept for callers that still speak in days; the window itself is in hours. */
  private get graceDays(): number {
    return Math.max(0, Math.round(this.graceHours / 24));
  }

  private get graceMs(): number {
    return this.graceHours * 60 * 60 * 1000;
  }

  /** `24 hours`, `1 day`, `36 hours` — whatever the window actually is. */
  private get graceLabel(): string {
    if (this.graceHours % 24 === 0) {
      const days = this.graceHours / 24;
      return days === 1 ? '24 hours' : `${days} days`;
    }
    return `${this.graceHours} hours`;
  }

  /**
   * Create the debt for one cash delivery. Called inside the completion
   * transaction, so a job can never be DELIVERED without its debt existing.
   *
   * Idempotent on `deliveryId` (unique) — a retried completion returns the row
   * that already exists instead of doubling what the rider owes.
   */
  async accrueForDelivery(client: Client, input: AccrueInput) {
    if (input.amountKobo <= 0n) return null;
    const collectedAt = input.collectedAt ?? new Date();
    const dueAt = new Date(collectedAt.getTime() + this.graceMs);

    const existing = await client.riderCashCommission.findUnique({
      where: { deliveryId: input.deliveryId },
    });
    if (existing) return existing;

    return client.riderCashCommission.create({
      data: {
        riderId: input.riderId,
        deliveryId: input.deliveryId,
        amountKobo: input.amountKobo,
        dueAt,
      },
    });
  }

  // ── Reading ───────────────────────────────────────────────────────────────

  /** Every debt, newest first — the full statement a rider can point at. */
  async listDebts(riderId: string, limit = 50): Promise<CashDebtView[]> {
    const rows = await this.prisma.riderCashCommission.findMany({
      where: { riderId },
      orderBy: [{ status: 'asc' }, { dueAt: 'asc' }],
      take: limit,
      include: { delivery: { select: { reference: true, deliveredAt: true, createdAt: true } } },
    });
    const now = Date.now();
    return rows.map((row) => {
      const collectedAt = row.delivery.deliveredAt ?? row.delivery.createdAt;
      const overdueMs = row.status === 'OUTSTANDING' ? now - row.dueAt.getTime() : 0;
      return {
        id: row.id,
        deliveryId: row.deliveryId,
        reference: row.delivery.reference,
        amountKobo: row.amountKobo.toString(),
        amountFormatted: formatNaira(row.amountKobo),
        status: row.status,
        collectedAt: collectedAt.toISOString(),
        dueAt: row.dueAt.toISOString(),
        daysLate: overdueMs > 0 ? Math.floor(overdueMs / 86_400_000) : 0,
        isOverdue: row.status === 'OUTSTANDING' && overdueMs > 0,
        settledAt: row.settledAt?.toISOString() ?? null,
        method: row.method,
        paymentReference: row.reference,
      };
    });
  }

  /**
   * The rider's balance with us. Deliberately blunt: a number he owes, a date it
   * is due, and whether his account is currently paused because of it.
   */
  async summary(riderId: string): Promise<CashSummary> {
    const [debts, rider, offsettableKobo, pendingRows] = await Promise.all([
      this.listDebts(riderId),
      this.prisma.rider.findUnique({
        where: { id: riderId },
        select: { cashBlockedAt: true },
      }),
      this.offsettable(riderId),
      this.prisma.cashCommissionPayment.findMany({
        where: { riderId, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const pendingKobo = pendingRows.reduce((total, row) => total + row.amountKobo, 0n);

    const outstanding = debts.filter((debt) => debt.status === 'OUTSTANDING');
    const settled = debts.filter((debt) => debt.status === 'SETTLED');
    const sum = (rows: CashDebtView[]) => rows.reduce((total, row) => total + BigInt(row.amountKobo), 0n);

    const outstandingKobo = sum(outstanding);
    const settledKobo = sum(settled);
    const nextDueAt = outstanding[0]?.dueAt ?? null;
    const overdue = outstanding.filter((debt) => debt.isOverdue);
    const blocked = Boolean(rider?.cashBlockedAt);

    return {
      outstandingKobo: outstandingKobo.toString(),
      totalOutstandingKobo: outstandingKobo.toString(),
      outstandingCount: outstanding.length,
      settledKobo: settledKobo.toString(),
      settledCount: settled.length,
      nextDueAt,
      earliestDueAt: nextDueAt,
      overdueCount: overdue.length,
      blocked,
      blockedAt: rider?.cashBlockedAt?.toISOString() ?? null,
      graceDays: this.graceDays,
      graceHours: this.graceHours,
      pendingPayments: pendingRows.map((row) => ({
        id: row.id,
        amountKobo: row.amountKobo.toString(),
        amountFormatted: formatNaira(row.amountKobo),
        reference: row.reference,
        submittedAt: row.createdAt.toISOString(),
        status: 'PENDING' as const,
      })),
      pendingKobo: pendingKobo.toString(),
      pendingFormatted: formatNaira(pendingKobo),
      awaitingReview: pendingRows.length > 0,
      bank: this.bankDetails(),
      message: this.messageFor({
        blocked,
        outstandingKobo,
        nextDueAt,
        overdueDays: overdue[0]?.daysLate ?? 0,
      }),
      offsettableKobo: offsettableKobo.toString(),
      debts,
      formatted: {
        outstanding: formatNaira(outstandingKobo),
        settled: formatNaira(settledKobo),
        offsettable: formatNaira(offsettableKobo),
      },
    };
  }

  private messageFor(input: {
    blocked: boolean;
    outstandingKobo: bigint;
    nextDueAt: string | null;
    overdueDays: number;
  }): string {
    if (input.outstandingKobo === 0n) return 'You owe the company nothing on cash deliveries.';
    const amount = formatNaira(input.outstandingKobo);
    if (input.blocked) {
      return `Paused: you have been holding ${amount} of the company's commission for more than ${this.graceLabel}. Pay it and your account comes back as soon as the office confirms it.`;
    }
    if (input.nextDueAt) {
      const due = new Date(input.nextDueAt);
      const daysLeft = Math.ceil((due.getTime() - Date.now()) / 86_400_000);
      if (daysLeft <= 0) return `You owe ${amount} and it is due now.`;
      return `You owe ${amount} in cash commission. Pay by ${due.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })} to keep taking jobs.`;
    }
    return `You owe ${amount} in cash commission.`;
  }

  /**
   * What the rider could settle right now out of earnings we already hold. Same
   * formula as the withdrawals screen, so he can never be promised money he
   * cannot actually spend.
   */
  async offsettable(riderId: string): Promise<bigint> {
    const [byStatus, adjustmentTotals, withdrawalTotals] = await Promise.all([
      this.prisma.riderEarning.groupBy({
        by: ['status'],
        where: { riderId },
        _sum: { netKobo: true },
      }),
      this.prisma.riderAdjustment.aggregate({
        where: { riderId },
        _sum: { amountKobo: true },
      }),
      this.prisma.withdrawal.groupBy({
        by: ['status'],
        where: { riderId },
        _sum: { amountKobo: true },
      }),
    ]);

    const availableKobo =
      byStatus.find((row) => row.status === 'AVAILABLE')?._sum.netKobo ?? 0n;
    const adjustmentsKobo = adjustmentTotals._sum?.amountKobo ?? 0n;
    const inFlight = new Set(['REQUESTED', 'APPROVED', 'PROCESSING']);
    const committedKobo = withdrawalTotals
      .filter((row) => inFlight.has(row.status))
      .reduce((total, row) => total + (row._sum.amountKobo ?? 0n), 0n);

    const free = availableKobo + adjustmentsKobo - committedKobo;
    return free > 0n ? free : 0n;
  }

  // ── Settling ──────────────────────────────────────────────────────────────

  /**
   * Pay off debts from money the platform already owes the rider.
   *
   * This is the only settlement that needs no human at all: the company is
   * holding his earnings, he is holding our cash, and the two cancel. It writes a
   * negative `RiderAdjustment` so the withdrawal screen immediately shows less —
   * otherwise he could "settle" and then withdraw the same kobo.
   *
   * Debts are paid oldest first and never partially: a debt is either gone or it
   * is still there, so "how many jobs do I owe on" stays a true statement.
   */
  async settleFromEarnings(riderId: string, deliveryIds?: string[]) {
    return this.settle(riderId, {
      method: 'EARNINGS_OFFSET',
      deliveryIds,
      fromEarnings: true,
    });
  }

  /**
   * The rider says he has sent the money (transfer) or handed it over (cash).
   *
   * IMPORTANT — this is a declaration, not a bank reconciliation. The ledger
   * therefore credits `1000_CASH_CLEARING` (money we have been told about but not
   * yet matched to a statement), never the bank account, exactly as the existing
   * admin "record offline payment" flow does. Staff reconcile the clearing
   * account when the transfer lands. Deliberate trade-off: the rider is not
   * stranded waiting for an accountant, and the books never claim cash we have
   * not verified.
   */
  async declarePayment(
    riderId: string,
    input: { method: 'BANK_TRANSFER' | 'CASH'; reference?: string; deliveryIds?: string[] },
  ) {
    if (input.method === 'BANK_TRANSFER' && !input.reference) {
      throw AppError.validation([
        { field: 'reference', message: 'Enter the transfer reference or the bank session ID' },
      ]);
    }
    return this.settle(riderId, {
      method: input.method,
      deliveryIds: input.deliveryIds,
      reference: input.reference,
    });
  }

  /** Staff settles on the rider's behalf — cash handed to an agent, or a write-off. */
  async settleByStaff(
    riderId: string,
    staffId: string,
    input: { method: CashSettlementMethod; reference?: string; deliveryIds?: string[] },
  ) {
    return this.settle(riderId, {
      method: input.method,
      deliveryIds: input.deliveryIds,
      reference: input.reference,
      staffId,
    });
  }

  private async settle(
    riderId: string,
    options: {
      method: CashSettlementMethod;
      deliveryIds?: string[];
      reference?: string;
      staffId?: string;
      fromEarnings?: boolean;
    },
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const outstanding = await tx.riderCashCommission.findMany({
        where: {
          riderId,
          status: 'OUTSTANDING',
          ...(options.deliveryIds && options.deliveryIds.length > 0
            ? { id: { in: options.deliveryIds } }
            : {}),
        },
        orderBy: { dueAt: 'asc' },
        include: { delivery: { select: { reference: true } } },
      });

      if (outstanding.length === 0) {
        throw AppError.conflict('You have no outstanding cash commission to clear.', 'NOTHING_OWED');
      }

      // How much of this can come out of money we already hold for him?
      let covered: typeof outstanding = outstanding;
      let coveredKobo = outstanding.reduce((total, row) => total + row.amountKobo, 0n);
      if (options.fromEarnings) {
        const free = await this.offsettableTx(tx, riderId);
        covered = [];
        let remaining = free;
        for (const row of outstanding) {
          if (row.amountKobo > remaining) break; // oldest-first, no partial debts
          covered.push(row);
          remaining -= row.amountKobo;
        }
        coveredKobo = covered.reduce((total, row) => total + row.amountKobo, 0n);
        if (covered.length === 0) {
          throw AppError.conflict(
            `Your available balance (${formatNaira(free)}) is not enough to clear this from earnings. Pay by transfer instead.`,
            'INSUFFICIENT_BALANCE',
          );
        }
      }

      const now = new Date();
      const settledIds = covered.map((row) => row.id);
      const claim = await tx.riderCashCommission.updateMany({
        where: { id: { in: settledIds }, status: 'OUTSTANDING' },
        data: {
          status: 'SETTLED',
          settledAt: now,
          method: options.method,
          reference: options.reference ?? null,
          settledById: options.staffId ?? null,
        },
      });
      if (claim.count !== settledIds.length) {
        // Two taps on the same button: the loser gets a clear message, not a
        // second settlement.
        throw AppError.conflict('This commission has already been cleared.', 'DUPLICATE_REQUEST');
      }

      const label = covered.map((row) => row.delivery.reference).join(', ');

      if (options.fromEarnings) {
        // The company keeps his earnings instead of paying them out.
        await tx.riderAdjustment.create({
          data: {
            riderId,
            amountKobo: -coveredKobo,
            reason: `Cash commission recovered from earnings (${label})`,
            recordedById: options.staffId ?? null,
          },
        });
      }

      const creditSide =
        options.method === 'EARNINGS_OFFSET'
          ? { code: ACCOUNTS.RIDER_EARNINGS_PAYABLE, debitKobo: coveredKobo, memo: `Earnings applied to cash commission (${label})` }
          : options.method === 'BANK_TRANSFER'
            ? { code: ACCOUNTS.CASH_CLEARING, debitKobo: coveredKobo, memo: `Cash commission reported transferred (${label})` }
            : options.method === 'CASH'
              ? { code: ACCOUNTS.CASH_CLEARING, debitKobo: coveredKobo, memo: `Cash commission handed over (${label})` }
              : { code: ACCOUNTS.OTHER_INCOME, debitKobo: coveredKobo, memo: `Cash commission written off (${label})` };

      await this.ledger.post(
        {
          eventType: 'CASH_SETTLEMENT',
          description: `Cash commission settled by ${options.method.toLowerCase()} — ${label}`,
          idempotencyKey: `cash-settle:${settledIds.sort().join(':')}`,
          lines: [
            creditSide,
            {
              code: ACCOUNTS.RIDER_CASH_RECEIVABLE,
              creditKobo: coveredKobo,
              memo: 'Commission no longer in the rider’s hand',
            },
          ],
          createdById: options.staffId,
        },
        tx,
      );

      // ── The automatic un-pause ───────────────────────────────────────────
      // If that was the last debt, the rider is free again. No staff action.
      const remaining = await tx.riderCashCommission.count({
        where: { riderId, status: 'OUTSTANDING' },
      });
      let unblocked = false;
      if (remaining === 0) {
        const cleared = await tx.rider.updateMany({
          where: { id: riderId, cashBlockedAt: { not: null } },
          data: { cashBlockedAt: null },
        });
        unblocked = cleared.count > 0;
      }

      return {
        settledIds,
        settledKobo: coveredKobo,
        settledCount: covered.length,
        stillOwingKobo: outstanding.reduce((t, r) => t + r.amountKobo, 0n) - coveredKobo,
        blocked: remaining > 0,
        unblocked,
      };
    });

    if (result.unblocked) {
      this.logger.log(`Rider ${riderId} cleared cash commission and is un-paused automatically`);
    }
    return {
      ...result,
      settledKobo: result.settledKobo.toString(),
      stillOwingKobo: result.stillOwingKobo.toString(),
      formatted: {
        settled: formatNaira(result.settledKobo),
        stillOwing: formatNaira(result.stillOwingKobo),
      },
    };
  }

  /** Same number as `offsettable`, read inside a transaction. */
  private async offsettableTx(tx: Prisma.TransactionClient, riderId: string): Promise<bigint> {
    const [byStatus, adjustmentTotals, withdrawalTotals] = await Promise.all([
      tx.riderEarning.groupBy({
        by: ['status'],
        where: { riderId },
        _sum: { netKobo: true },
      }),
      tx.riderAdjustment.aggregate({ where: { riderId }, _sum: { amountKobo: true } }),
      tx.withdrawal.groupBy({ by: ['status'], where: { riderId }, _sum: { amountKobo: true } }),
    ]);
    const availableKobo = byStatus.find((row) => row.status === 'AVAILABLE')?._sum.netKobo ?? 0n;
    const adjustmentsKobo = adjustmentTotals._sum?.amountKobo ?? 0n;
    const inFlight = new Set(['REQUESTED', 'APPROVED', 'PROCESSING']);
    const committedKobo = withdrawalTotals
      .filter((row) => inFlight.has(row.status))
      .reduce((total, row) => total + (row._sum.amountKobo ?? 0n), 0n);
    const free = availableKobo + adjustmentsKobo - committedKobo;
    return free > 0n ? free : 0n;
  }

  // ── The 7-day rule ────────────────────────────────────────────────────────

  /**
   * Pause everyone whose commission has been outstanding past its due date, and
   * release anyone who no longer owes anything. Idempotent: safe to run every
   * minute, on every instance.
   *
   * "Paused" here means one thing: he cannot ACCEPT a dispatch request. He can sign
   * in, go online, browse, and — deliberately — he still receives offers, so the
   * cost of not paying is visible rather than silent. A rider mid-delivery is never
   * yanked off the job: a customer's parcel in transit outranks the bookkeeping.
   */
  /* ══════════════════════════════════════════════════════════════════════════
     THE RECEIPT THE RIDER SENDS, AND THE CONFIRMATION ONLY A HUMAN CAN GIVE
     ──────────────────────────────────────────────────────────────────────────
     While card payments are not live, the company's commission comes back as a
     bank transfer. The rider transfers, photographs the receipt, and uploads it
     here. That upload is a CLAIM, not a settlement:

       · the debts stay outstanding until a person confirms;
       · confirming requires the reviewer to tick that they have seen the money
         in the bank, and the API refuses the call without it;
       · a rider with a proof waiting is not paused for as long as it waits,
         because the delay is the office's, not his.

     The alternative — trusting the photo — is a settlement flow that a
     screenshot can forge. This one costs a staff member ten seconds each.
     ═══════════════════════════════════════════════════════════════════════ */

  /** Where the money goes, straight from configuration. */
  bankDetails() {
    const details = this.config.companyBankDetails;
    const configured = Boolean(details.bankName && details.accountNumber);
    return {
      configured,
      bankName: details.bankName,
      accountName: details.accountName,
      accountNumber: details.accountNumber,
      note: configured
        ? 'Transfer the exact amount, then upload the receipt here. Use the transfer reference as the reference.'
        : 'The company account has not been configured yet. Contact the office before sending any money.',
    };
  }

  /**
   * "I have paid." Stores the claim and the receipt, alerts the office, and
   * leaves every debt exactly where it was until somebody confirms.
   */
  async submitPaymentProof(
    riderId: string,
    input: {
      amountNaira: number;
      reference: string;
      paidAt?: string;
      note?: string;
      receipt?: { mimeType: string; base64: string };
    },
  ) {
    const rider = await this.prisma.rider.findUnique({
      where: { id: riderId },
      select: { id: true, user: { select: { firstName: true, lastName: true, phone: true } } },
    });
    if (!rider) throw AppError.notFound('Rider');

    const amountKobo = BigInt(Math.round(input.amountNaira * 100));
    if (amountKobo <= 0n) {
      throw AppError.validation([{ field: 'amountNaira', message: 'Enter the amount you transferred' }]);
    }

    let receiptKey: string | null = null;
    let receiptMimeType: string | null = null;
    if (input.receipt) {
      const stored = await this.storage.saveBase64({
        keyPrefix: `cash-receipts/${riderId}`,
        fileName: 'receipt',
        mimeType: input.receipt.mimeType,
        base64: input.receipt.base64,
      });
      receiptKey = stored.key;
      receiptMimeType = input.receipt.mimeType;
    }

    const payment = await this.prisma.cashCommissionPayment.create({
      data: {
        riderId,
        amountKobo,
        reference: input.reference.trim(),
        paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
        note: input.note ?? null,
        receiptKey,
        receiptMimeType,
      },
    });

    const name = `${rider.user.firstName} ${rider.user.lastName}`.trim();
    await this.prisma.adminAlert.create({
      data: {
        type: 'CASH_PAYMENT_PROOF',
        severity: 'INFO',
        title: `${name} sent ${formatNaira(amountKobo)} for cash commission`,
        body: `Reference ${payment.reference}. Check the bank statement, then confirm or reject it in Finance → Commission payments.`,
        entityType: 'CashCommissionPayment',
        entityId: payment.id,
      },
    });
    this.realtime.toStaff('cash:payment-submitted', {
      paymentId: payment.id,
      riderId,
      riderName: name,
      amountKobo: amountKobo.toString(),
    });

    return {
      id: payment.id,
      status: payment.status,
      amountKobo: amountKobo.toString(),
      amountFormatted: formatNaira(amountKobo),
      /** Said plainly, because a rider who thinks this settled the debt will not chase it. */
      message:
        'Received. The office checks the bank before the payment is applied, so your debt stays on this screen until it is confirmed.',
    };
  }

  /** The rider's own submissions, newest first. */
  async riderPayments(riderId: string, take = 20) {
    const rows = await this.prisma.cashCommissionPayment.findMany({
      where: { riderId },
      orderBy: { createdAt: 'desc' },
      take,
    });
    return rows.map((row) => this.paymentView(row));
  }

  /** What the office sees: a queue, oldest first, because that is the order in which riders are waiting. */
  async adminPayments(params: { status?: 'PENDING' | 'CONFIRMED' | 'REJECTED'; page: number; pageSize: number }) {
    const where = params.status ? { status: params.status } : {};
    const [rows, total, pendingCount, pendingKobo] = await Promise.all([
      this.prisma.cashCommissionPayment.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: {
          rider: { select: { id: true, riderCode: true, user: { select: { firstName: true, lastName: true, phone: true } } } },
          reviewedBy: { select: { staffCode: true, user: { select: { firstName: true, lastName: true } } } },
        },
      }),
      this.prisma.cashCommissionPayment.count({ where }),
      this.prisma.cashCommissionPayment.count({ where: { status: 'PENDING' } }),
      this.prisma.cashCommissionPayment.aggregate({ where: { status: 'PENDING' }, _sum: { amountKobo: true } }),
    ]);

    return {
      items: rows.map((row) => ({
        ...this.paymentView(row),
        rider: {
          id: row.rider.id,
          riderCode: row.rider.riderCode,
          name: `${row.rider.user.firstName} ${row.rider.user.lastName}`.trim(),
          phone: row.rider.user.phone,
        },
        reviewedBy: row.reviewedBy
          ? `${row.reviewedBy.user.firstName} ${row.reviewedBy.user.lastName}`.trim()
          : null,
      })),
      page: params.page,
      pageSize: params.pageSize,
      total,
      pendingCount,
      pendingKobo: (pendingKobo._sum.amountKobo ?? 0n).toString(),
      pendingFormatted: formatNaira(pendingKobo._sum.amountKobo ?? 0n),
    };
  }

  /** The receipt bytes — private storage, permission-checked in the controller. */
  async paymentReceipt(paymentId: string) {
    const payment = await this.prisma.cashCommissionPayment.findUnique({
      where: { id: paymentId },
      select: { receiptKey: true, receiptMimeType: true, reference: true },
    });
    if (!payment) throw AppError.notFound('Payment');
    if (!payment.receiptKey) throw AppError.notFound('Receipt');
    const buffer = await this.storage.readBuffer(payment.receiptKey);
    return {
      buffer,
      mimeType: payment.receiptMimeType ?? 'image/jpeg',
      fileName: `commission-${payment.reference.replace(/[^A-Za-z0-9_-]/g, '')}`,
    };
  }

  /**
   * THE MONEY IS IN THE BANK — apply it.
   *
   * `bankVerified` is not decoration: it is the caller asserting that a human
   * compared the receipt with the statement. Without it the settlement does not
   * happen, because a receipt image is not evidence of a credit.
   *
   * Applied oldest-first, whole debts only, so the deadline a rider is racing
   * always moves in the order he incurred it. Anything left over is reported as
   * unapplied rather than quietly absorbed.
   */
  async confirmPayment(
    paymentId: string,
    staffId: string,
    input: { bankVerified: boolean; note?: string },
  ) {
    if (input.bankVerified !== true) {
      throw AppError.validation([
        {
          field: 'bankVerified',
          message: 'Check the company account and tick the box — a receipt is not proof that money arrived.',
        },
      ]);
    }

    const payment = await this.prisma.cashCommissionPayment.findUnique({
      where: { id: paymentId },
      include: { rider: { select: { id: true, user: { select: { phone: true, firstName: true } } } } },
    });
    if (!payment) throw AppError.notFound('Payment');
    if (payment.status !== 'PENDING') {
      throw AppError.conflict('This payment has already been reviewed.', 'DUPLICATE_REQUEST');
    }

    const outstanding = await this.prisma.riderCashCommission.findMany({
      where: { riderId: payment.riderId, status: 'OUTSTANDING' },
      orderBy: { dueAt: 'asc' },
      include: { delivery: { select: { reference: true } } },
    });
    if (outstanding.length === 0) {
      throw AppError.conflict(
        'There is nothing outstanding on this rider\'s account. Reject this payment instead of confirming it.',
        'NOTHING_OWED',
      );
    }

    // Oldest first, whole debts only.
    const covered: typeof outstanding = [];
    let remaining = payment.amountKobo;
    for (const row of outstanding) {
      if (row.amountKobo > remaining) break;
      covered.push(row);
      remaining -= row.amountKobo;
    }
    if (covered.length === 0) {
      throw AppError.conflict(
        'That amount does not clear any outstanding commission — it is smaller than the oldest debt. Reject it, or ask the rider to send the balance.',
        'NOTHING_COVERED',
      );
    }

    const appliedKobo = covered.reduce((total, row) => total + row.amountKobo, 0n);

    // settle() posts the ledger entry, marks the debts settled and un-pauses him.
    const settled = await this.settle(payment.riderId, {
      method: 'BANK_TRANSFER',
      reference: payment.reference,
      staffId,
      deliveryIds: covered.map((row) => row.id),
    });

    const updated = await this.prisma.cashCommissionPayment.update({
      where: { id: paymentId },
      data: {
        status: 'CONFIRMED',
        reviewedById: staffId,
        reviewedAt: new Date(),
        reviewNote: input.note ?? null,
        settledCommissionIds: covered.map((row) => row.id),
        appliedKobo,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorRole: 'STAFF',
        action: 'rider.cash_payment.confirmed',
        entityType: 'CashCommissionPayment',
        entityId: paymentId,
        after: {
          riderId: payment.riderId,
          amountKobo: payment.amountKobo.toString(),
          appliedKobo: appliedKobo.toString(),
          reference: payment.reference,
          settledCommissionIds: covered.map((row) => row.id),
          bankVerified: true,
          by: staffId,
        },
      },
    });

    await this.notifyRider(
      payment.rider.user.phone,
      `Your payment of ${formatNaira(appliedKobo)} was confirmed.${settled.unblocked ? ' Your account is active again.' : ''}`,
    );

    return {
      id: updated.id,
      status: updated.status,
      appliedKobo: appliedKobo.toString(),
      appliedFormatted: formatNaira(appliedKobo),
      unappliedKobo: remaining.toString(),
      unappliedFormatted: formatNaira(remaining),
      settledCount: covered.length,
      unblocked: settled.unblocked,
      stillOwingKobo: settled.stillOwingKobo,
    };
  }

  /**
   * The money never arrived, went to the wrong account, or covers nothing.
   * Rejecting does not punish the rider — it puts the debt back on his screen
   * with the reason, which is the only way he can fix it.
   */
  async rejectPayment(paymentId: string, staffId: string, input: { reason: string }) {
    const payment = await this.prisma.cashCommissionPayment.findUnique({
      where: { id: paymentId },
      include: { rider: { select: { id: true, user: { select: { phone: true } } } } },
    });
    if (!payment) throw AppError.notFound('Payment');
    if (payment.status !== 'PENDING') {
      throw AppError.conflict('This payment has already been reviewed.', 'DUPLICATE_REQUEST');
    }

    const updated = await this.prisma.cashCommissionPayment.update({
      where: { id: paymentId },
      data: {
        status: 'REJECTED',
        reviewedById: staffId,
        reviewedAt: new Date(),
        rejectionReason: input.reason.trim(),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorRole: 'STAFF',
        action: 'rider.cash_payment.rejected',
        entityType: 'CashCommissionPayment',
        entityId: paymentId,
        after: { riderId: payment.riderId, reason: input.reason, by: staffId },
      },
    });

    await this.notifyRider(
      payment.rider.user.phone,
      `We could not confirm your commission payment: ${input.reason.trim()}. Open Cash owed in the app and send it again.`,
    );

    return { id: updated.id, status: updated.status, reason: updated.rejectionReason };
  }

  private paymentView(row: {
    id: string;
    amountKobo: bigint;
    reference: string;
    paidAt: Date;
    note: string | null;
    status: 'PENDING' | 'CONFIRMED' | 'REJECTED';
    receiptKey: string | null;
    rejectionReason: string | null;
    reviewNote: string | null;
    appliedKobo: bigint;
    createdAt: Date;
    reviewedAt: Date | null;
  }) {
    return {
      id: row.id,
      amountKobo: row.amountKobo.toString(),
      amountFormatted: formatNaira(row.amountKobo),
      appliedKobo: row.appliedKobo.toString(),
      appliedFormatted: formatNaira(row.appliedKobo),
      reference: row.reference,
      paidAt: row.paidAt.toISOString(),
      submittedAt: row.createdAt.toISOString(),
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      note: row.note,
      status: row.status,
      hasReceipt: Boolean(row.receiptKey),
      rejectionReason: row.rejectionReason,
      reviewNote: row.reviewNote,
    };
  }

  private async notifyRider(phone: string | null, body: string) {
    if (!phone) return;
    try {
      await this.messaging.sendSms({ to: phone, body, kind: 'CASH_COMMISSION' });
    } catch (error) {
      // A failed SMS must never roll back a confirmed payment.
      this.logger.warn(`Commission SMS to ${phone} failed: ${(error as Error).message}`);
    }
  }

  async enforceGrace(now: Date = new Date()): Promise<{ paused: number; released: number }> {
    if (this.graceHours <= 0) return { paused: 0, released: 0 };

    const overdue = await this.prisma.riderCashCommission.findMany({
      where: { status: 'OUTSTANDING', dueAt: { lte: now } },
      select: { riderId: true },
      distinct: ['riderId'],
    });

    /*
     * A rider who has sent a receipt is waiting on US, not the other way round.
     * Pausing him while his proof sits unreviewed would mean the office's backlog
     * becomes his penalty — so anyone with a PENDING submission is skipped by the
     * sweep. He is paused the moment it is rejected, not before.
     */
    const awaitingReview = await this.prisma.cashCommissionPayment.findMany({
      where: { status: 'PENDING', riderId: { in: overdue.map((row) => row.riderId) } },
      select: { riderId: true },
      distinct: ['riderId'],
    });
    const waiting = new Set(awaitingReview.map((row) => row.riderId));
    if (waiting.size > 0) {
      this.logger.log(`${waiting.size} rider(s) held open: commission payment awaiting confirmation`);
    }

    const overdueRiderIds = overdue.map((row) => row.riderId).filter((id) => !waiting.has(id));

    let paused = 0;
    for (const riderId of overdueRiderIds) {
      const rider = await this.prisma.rider.findUnique({
        where: { id: riderId },
        select: { id: true, cashBlockedAt: true, userId: true },
      });
      if (!rider || rider.cashBlockedAt) continue;

      await this.prisma.$transaction(async (tx) => {
        await tx.rider.update({
          where: { id: riderId },
          data: {
            cashBlockedAt: now,
            /*
             * He is NOT taken offline, and he is NOT hidden from dispatch — both
             * would hide the consequence along with the debt. He keeps going online,
             * he keeps receiving offer alerts (ranked behind riders who can work),
             * and the wall is at accept: the app sends him to Cash owed with the
             * amount he must pay. Missing one or two jobs is the incentive.
             *
             * A rider already on a delivery keeps it and finishes it; a commission
             * debt is not a reason to strand a customer's parcel.
             */
          },
        });
        await tx.auditLog.create({
          data: {
            actorRole: 'SYSTEM',
            action: 'rider.cash_commission.paused',
            entityType: 'Rider',
            entityId: riderId,
            after: { reason: 'CASH_COMMISSION_OVERDUE', at: now.toISOString(), userId: rider.userId },
          },
        });
      });
      paused += 1;
      this.logger.warn(`Rider ${riderId} paused automatically: cash commission overdue`);
    }

    // Release: whoever owes nothing but is still carrying the flag.
    const blocked = await this.prisma.rider.findMany({
      where: { cashBlockedAt: { not: null } },
      select: { id: true, cashBlockedAt: true, cashCommissions: { where: { status: 'OUTSTANDING' }, select: { id: true } } },
    });
    let released = 0;
    for (const rider of blocked) {
      if (rider.cashCommissions.length > 0) continue;
      await this.prisma.rider.update({ where: { id: rider.id }, data: { cashBlockedAt: null } });
      released += 1;
      this.logger.log(`Rider ${rider.id} released: no cash commission outstanding`);
    }

    return { paused, released };
  }

  // ── The office view ───────────────────────────────────────────────────────

  /**
   * Every debt in the system, grouped by rider, with the two numbers finance
   * actually needs: how much is out there and how much is late.
   */
  async adminList(status: 'OUTSTANDING' | 'SETTLED' | 'OVERDUE' | undefined, page: number, pageSize: number) {
    const now = new Date();
    const where: Prisma.RiderCashCommissionWhereInput =
      status === 'OVERDUE'
        ? { status: 'OUTSTANDING', dueAt: { lte: now } }
        : status
          ? { status }
          : {};

    const [rows, total] = await Promise.all([
      this.prisma.riderCashCommission.findMany({
        where,
        orderBy: [{ dueAt: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          delivery: { select: { reference: true, deliveredAt: true } },
          rider: {
            select: {
              id: true,
              riderCode: true,
              cashBlockedAt: true,
              user: { select: { firstName: true, lastName: true, phone: true } },
            },
          },
        },
      }),
      this.prisma.riderCashCommission.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        riderId: row.riderId,
        riderCode: row.rider.riderCode,
        riderName: `${row.rider.user.firstName} ${row.rider.user.lastName}`.trim(),
        riderPhone: row.rider.user.phone,
        paused: Boolean(row.rider.cashBlockedAt),
        deliveryId: row.deliveryId,
        reference: row.delivery.reference,
        amountKobo: row.amountKobo.toString(),
        amountFormatted: formatNaira(row.amountKobo),
        status: row.status,
        dueAt: row.dueAt.toISOString(),
        isOverdue: row.status === 'OUTSTANDING' && row.dueAt <= now,
        settledAt: row.settledAt?.toISOString() ?? null,
        method: row.method,
        paymentReference: row.reference,
      })),
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  /** Headline totals for the finance dashboard. */
  async adminTotals() {
    const now = new Date();
    const [outstanding, overdue, settled, pausedRiders] = await Promise.all([
      this.prisma.riderCashCommission.aggregate({
        where: { status: 'OUTSTANDING' },
        _sum: { amountKobo: true },
        _count: { _all: true },
      }),
      this.prisma.riderCashCommission.aggregate({
        where: { status: 'OUTSTANDING', dueAt: { lte: now } },
        _sum: { amountKobo: true },
        _count: { _all: true },
      }),
      this.prisma.riderCashCommission.aggregate({
        where: { status: 'SETTLED' },
        _sum: { amountKobo: true },
        _count: { _all: true },
      }),
      this.prisma.rider.count({ where: { cashBlockedAt: { not: null } } }),
    ]);

    const outstandingKobo = outstanding._sum.amountKobo ?? 0n;
    const overdueKobo = overdue._sum.amountKobo ?? 0n;
    const settledKobo = settled._sum.amountKobo ?? 0n;
    return {
      outstandingKobo: outstandingKobo.toString(),
      outstandingCount: outstanding._count._all,
      overdueKobo: overdueKobo.toString(),
      overdueCount: overdue._count._all,
      settledKobo: settledKobo.toString(),
      settledCount: settled._count._all,
      pausedRiders,
      graceDays: this.graceDays,
      graceHours: this.graceHours,
      graceLabel: this.graceLabel,
      /** How many receipts are waiting for a human to check the bank. */
      paymentsAwaitingConfirmation: await this.prisma.cashCommissionPayment.count({
        where: { status: 'PENDING' },
      }),
      formatted: {
        outstanding: formatNaira(outstandingKobo),
        overdue: formatNaira(overdueKobo),
        settled: formatNaira(settledKobo),
      },
    };
  }

  /** Rider ids currently paused, for the sweep's notification pass. */
  async listBlockedRiderIds(): Promise<string[]> {
    const rows = await this.prisma.rider.findMany({
      where: { cashBlockedAt: { not: null } },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  /**
   * The sentence a paused rider sees when he tries to accept a job. Returns null
   * when he owes nothing, so callers can use it as a gate.
   */
  async workBlockReason(riderId: string): Promise<string | null> {
    const rider = await this.prisma.rider.findUnique({
      where: { id: riderId },
      select: {
        cashBlockedAt: true,
        cashCommissions: {
          where: { status: 'OUTSTANDING' },
          select: { amountKobo: true },
        },
      },
    });
    if (!rider?.cashBlockedAt) return null;
    const owed = rider.cashCommissions.reduce((total, row) => total + row.amountKobo, 0n);
    return `Pay ${formatNaira(owed)} of outstanding cash commission to accept dispatch requests. You are holding company money from a cash delivery.`;
  }
}
