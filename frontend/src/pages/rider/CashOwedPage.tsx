import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PortalShell } from '../../layouts/PortalShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  Spinner,
  StatCard,
  useToast,
} from '../../components/ui';
import { useApiError } from '../../contexts/AuthContext';
import { RIDER_NAV } from './nav';
import { useCashCommission, useDeclareCashPayment, useSettleCashFromEarnings } from '../../hooks/useRider';

const dateOf = (value: string | null) =>
  value ? new Date(value).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

/**
 * CASH OWED
 *
 * On a cash-on-delivery job the rider keeps the notes he collected and pays
 * himself out of them, so the company's commission ends up in his pocket. This
 * screen is the bill for it: what he is holding, which job it came from, when it
 * is due, and two ways to clear it that do not involve phoning the office.
 *
 * Two rules the screen is built around:
 *
 *   1. The number is never hidden and never absorbed. If he owes ₦500 it says
 *      ₦500 — not "adjusted earnings".
 *   2. The pause is not a punishment he has to appeal. Clearing the debt clears
 *      the pause, by itself, within a minute.
 */
export default function CashOwedPage() {
  const cash = useCashCommission();
  const settle = useSettleCashFromEarnings();
  const declare = useDeclareCashPayment();
  const { notify } = useToast();
  const [searchParams] = useSearchParams();
  /** He was sent here from an offer he tapped accept on — say so, plainly. */
  const cameFromOffer = searchParams.get('from') === 'offer';

  const [reference, setReference] = useState('');
  const [showTransfer, setShowTransfer] = useState(false);

  const data = cash.data;
  const outstanding = data ? BigInt(data.outstandingKobo) : 0n;

  const clearFromEarnings = async () => {
    try {
      const result = await settle.mutateAsync(undefined);
      notify({
        tone: 'success',
        title: result.stillOwingKobo === '0' ? 'Commission cleared' : 'Part of it is cleared',
        description:
          result.stillOwingKobo === '0'
            ? 'You owe the company nothing now.' +
              (result.unblocked ? ' You can accept dispatch requests again from your next offer.' : '')
            : `You still owe ${result.formatted.stillOwing}.`,
      });
    } catch (error) {
      notify({
        tone: 'error',
        title: 'Could not clear it from your balance',
        description: useApiError(error) ?? 'Please try again.',
      });
    }
  };

  const declareTransfer = async () => {
    try {
      const result = await declare.mutateAsync({ method: 'BANK_TRANSFER', reference: reference.trim() });
      setShowTransfer(false);
      setReference('');
      notify({
        tone: 'success',
        title: 'Payment recorded',
        description:
          result.unblocked
            ? 'Your account is active again. Our finance team will match the transfer to your reference.'
            : `Recorded ${result.formatted.settled}. You still owe ${result.formatted.stillOwing}.`,
      });
    } catch (error) {
      notify({
        tone: 'error',
        title: 'Could not record that payment',
        description: useApiError(error) ?? 'Please try again.',
      });
    }
  };

  if (cash.isLoading) {
    return (
      <PortalShell portal="Rider" nav={RIDER_NAV}>
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      </PortalShell>
    );
  }

  if (cash.isError || !data) {
    return (
      <PortalShell portal="Rider" nav={RIDER_NAV}>
        <ErrorState title="We could not load your cash commission" onRetry={() => void cash.refetch()} />
      </PortalShell>
    );
  }

  const canOffset = BigInt(data.offsettableKobo) >= outstanding && outstanding > 0n;

  return (
    <PortalShell portal="Rider" nav={RIDER_NAV}>
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-ink-900">Cash commission</h1>
          <p className="mt-1 text-sm text-ink-500">
            On cash-on-delivery jobs you collect the money at the door. Our commission on those
            jobs stays in your hand until you pay it over — this is the running total.
          </p>
        </div>

        {cameFromOffer && data.blocked && (
          <Alert tone="warning" title="That job was not accepted">
            You tapped accept, but the company’s commission on your cash deliveries is still unpaid. Pay it and the
            next offer is yours to take.
          </Alert>
        )}
        {data.blocked && (
          <Alert tone="danger" title="Your account is paused">
            {data.message}
          </Alert>
        )}
        {!data.blocked && data.overdueCount > 0 && (
          <Alert tone="warning" title="This is overdue">
            {data.message} Your account will be paused automatically if it stays unpaid.
          </Alert>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="You owe" value={data.formatted.outstanding} />
          <StatCard
            label="Next due"
            value={data.nextDueAt ? dateOf(data.nextDueAt) : '—'}
            delta={outstanding > 0n ? `pay within ${data.graceDays} days` : undefined}
          />
          <StatCard label="Cleared to date" value={data.formatted.settled} />
        </div>

        <Card>
          <CardHeader
            title="How to clear it"
            subtitle="Either way, your account comes back on its own the moment it is settled."
          />
          <CardBody className="space-y-4">
            <div className="rounded-xl border border-ink-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink-900">Take it from my earnings</p>
                  <p className="mt-0.5 text-[13px] text-ink-500">
                    You have {data.formatted.offsettable} available with us. We net the two off — no
                    transfer needed.
                  </p>
                </div>
                {/* A disabled primary button reads as "tap me". When the balance
                    cannot cover it, the transfer route is the one to take. */}
                <Button
                  onClick={() => void clearFromEarnings()}
                  isLoading={settle.isPending}
                  disabled={!canOffset}
                  variant={canOffset ? 'primary' : 'secondary'}
                >
                  {canOffset ? `Clear ${data.formatted.outstanding}` : 'Not enough yet'}
                </Button>
              </div>
              {!canOffset && outstanding > 0n && (
                <p className="mt-2 text-[12px] text-ink-500">
                  Your available balance is not enough to cover it. Pay by transfer below.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-ink-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink-900">I have sent a transfer</p>
                  <p className="mt-0.5 text-[13px] text-ink-500">
                    Pay to Traders Welfare Logistics and enter the reference your bank gave you.
                  </p>
                </div>
                <Button variant="secondary" onClick={() => setShowTransfer((open) => !open)}>
                  {showTransfer ? 'Cancel' : 'Enter reference'}
                </Button>
              </div>
              {showTransfer && (
                <div className="mt-3 space-y-3">
                  <Input
                    label="Transfer reference"
                    placeholder="e.g. GTB-20261130-8842"
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    hint="The session ID or narration on your bank receipt. Finance uses it to match the money."
                  />
                  <Button
                    onClick={() => void declareTransfer()}
                    isLoading={declare.isPending}
                    disabled={reference.trim().length < 3}
                    fullWidth
                  >
                    Record that I have paid
                  </Button>
                </div>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Cash jobs" subtitle="One line per cash delivery, oldest first." />
          {data.debts.length === 0 ? (
            <CardBody>
              <EmptyState
                title="Nothing outstanding"
                description="You have not collected cash on any delivery, or you have cleared every job."
              />
            </CardBody>
          ) : (
            <div className="divide-y divide-ink-100">
              {data.debts.map((debt) => (
                <div key={debt.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="text-sm font-semibold text-ink-900">{debt.reference}</p>
                    <p className="mt-0.5 text-[12px] text-ink-500">
                      Collected {dateOf(debt.collectedAt)} · due {dateOf(debt.dueAt)}
                      {debt.status === 'SETTLED' && debt.settledAt ? ` · cleared ${dateOf(debt.settledAt)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-ink-900">{debt.amountFormatted}</span>
                    {debt.status === 'OUTSTANDING' ? (
                      <Badge tone={debt.isOverdue ? 'danger' : 'warning'}>
                        {debt.isOverdue ? `${debt.daysLate} day${debt.daysLate === 1 ? '' : 's'} late` : 'Due'}
                      </Badge>
                    ) : (
                      <Badge tone="success">Cleared</Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <p className="text-center text-[12px] text-ink-400">
          Questions about a cash job? <Link className="underline" to="/rider/settings">Contact support</Link>
        </p>
      </div>
    </PortalShell>
  );
}
