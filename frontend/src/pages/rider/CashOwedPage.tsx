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
import {
  useCashCommission,
  useCashPayments,
  useSettleCashFromEarnings,
  useSubmitCashPayment,
} from '../../hooks/useRider';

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
  const { notify } = useToast();
  const [searchParams] = useSearchParams();
  /** He was sent here from an offer he tapped accept on — say so, plainly. */
  const cameFromOffer = searchParams.get('from') === 'offer';

  const payments = useCashPayments();
  const submitProof = useSubmitCashPayment();

  const [reference, setReference] = useState('');
  const [amountNaira, setAmountNaira] = useState('');
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [receipt, setReceipt] = useState<{ mimeType: string; base64: string; name: string } | null>(null);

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

  const submitTransfer = async () => {
    try {
      const result = await submitProof.mutateAsync({
        amountNaira: Number(amountNaira),
        reference: reference.trim(),
        paidAt: paidAt ? new Date(paidAt).toISOString() : undefined,
        ...(receipt ? { receipt: { mimeType: receipt.mimeType, base64: receipt.base64 } } : {}),
      });
      notify({ tone: 'success', title: 'Receipt sent', description: result.message });
      setAmountNaira('');
      setReference('');
      setReceipt(null);
    } catch (error) {
      notify({
        tone: 'error',
        title: 'Could not send that receipt',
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
        {data.awaitingReview && (
          <Alert tone="info" title={`${data.pendingFormatted} waiting for confirmation`}>
            We have your receipt. Finance checks the bank before applying it, so it is not cleared yet —
            and you will not be paused while it waits.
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
            delta={
              outstanding > 0n
                ? `pay within ${data.graceHours === 24 ? '24 hours' : `${data.graceHours} hours`}`
                : undefined
            }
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
              <p className="text-sm font-semibold text-ink-900">Pay by transfer</p>
              <p className="mt-0.5 text-[13px] text-ink-500">
                Transfer the commission to the company account below, then upload the receipt. Finance
                checks the bank and confirms it — you do not have to phone anybody.
              </p>

              {data.bank.configured ? (
                <dl className="mt-3 grid gap-2 rounded-lg bg-ink-50 p-3 text-[13px] sm:grid-cols-3">
                  <div>
                    <dt className="text-[11px] uppercase tracking-wide text-ink-400">Bank</dt>
                    <dd className="font-semibold text-ink-900">{data.bank.bankName}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-wide text-ink-400">Account name</dt>
                    <dd className="font-semibold text-ink-900">{data.bank.accountName || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-wide text-ink-400">Account number</dt>
                    <dd className="font-mono text-sm font-semibold text-ink-900">{data.bank.accountNumber}</dd>
                  </div>
                </dl>
              ) : (
                <Alert tone="warning" title="The company account is not set up yet">
                  Contact the office before sending any money. Do not pay into an account number you were
                  given over WhatsApp or by a rider.
                </Alert>
              )}

              <div className="mt-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Amount you transferred (₦)"
                    placeholder={data.formatted.outstanding}
                    inputMode="decimal"
                    value={amountNaira}
                    onChange={(event) => setAmountNaira(event.target.value.replace(/[^0-9.]/g, ''))}
                    hint="Exactly what left your account."
                  />
                  <Input
                    label="Transfer reference"
                    placeholder="e.g. GTB-20261130-8842"
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    hint="The session ID or narration on your bank receipt."
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Date you paid"
                    type="date"
                    value={paidAt}
                    onChange={(event) => setPaidAt(event.target.value)}
                  />
                  <div>
                    <label className="text-[13px] font-medium text-ink-700" htmlFor="receipt">
                      Receipt (photo or PDF)
                    </label>
                    <input
                      id="receipt"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="mt-1 block w-full rounded-lg border border-ink-300 px-3 py-2 text-[13px] file:mr-3 file:rounded-md file:border-0 file:bg-ink-100 file:px-3 file:py-1.5 file:text-[13px] file:font-medium"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (!file) {
                          setReceipt(null);
                          return;
                        }
                        if (file.size > 5 * 1024 * 1024) {
                          notify({ tone: 'error', title: 'That file is too large', description: 'Keep it under 5 MB.' });
                          event.target.value = '';
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () =>
                          setReceipt({
                            mimeType: file.type,
                            base64: String(reader.result ?? ''),
                            name: file.name,
                          });
                        reader.readAsDataURL(file);
                      }}
                    />
                    <p className="mt-1 text-[12px] text-ink-500">
                      {receipt ? `Selected: ${receipt.name}` : 'A screenshot from your bank app is fine.'}
                    </p>
                  </div>
                </div>

                <Alert tone="info" title="Nothing is cleared until finance confirms it">
                  Your debt stays on this screen until the office sees the money in the company account.
                  While your receipt is waiting, you will not be paused.
                </Alert>

                <Button
                  onClick={() => void submitTransfer()}
                  isLoading={submitProof.isPending}
                  disabled={
                    !data.bank.configured ||
                    reference.trim().length < 3 ||
                    !(Number(amountNaira) > 0)
                  }
                  fullWidth
                >
                  Send receipt for confirmation
                </Button>
              </div>
            </div>

          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Your transfer receipts"
            subtitle="Each one is reviewed against the bank statement before it clears a debt."
          />
          {payments.isLoading ? (
            <CardBody>
              <Spinner />
            </CardBody>
          ) : (payments.data ?? []).length === 0 ? (
            <CardBody>
              <EmptyState
                title="No receipts yet"
                description="When you upload one, it appears here with the office's decision."
              />
            </CardBody>
          ) : (
            <div className="divide-y divide-ink-100">
              {(payments.data ?? []).map((payment) => (
                <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="text-sm font-semibold text-ink-900">
                      {payment.amountFormatted} · {payment.reference}
                    </p>
                    <p className="mt-0.5 text-[12px] text-ink-500">
                      Sent {dateOf(payment.submittedAt)}
                      {payment.status === 'CONFIRMED' && payment.reviewedAt
                        ? ` · confirmed ${dateOf(payment.reviewedAt)}`
                        : ''}
                      {payment.rejectionReason ? ` · ${payment.rejectionReason}` : ''}
                    </p>
                  </div>
                  <Badge
                    tone={
                      payment.status === 'CONFIRMED'
                        ? 'success'
                        : payment.status === 'REJECTED'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {payment.status === 'CONFIRMED'
                      ? 'Confirmed'
                      : payment.status === 'REJECTED'
                        ? 'Rejected'
                        : 'Awaiting confirmation'}
                  </Badge>
                </div>
              ))}
            </div>
          )}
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
