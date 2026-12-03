import { useEffect, useState } from 'react';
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
  Modal,
  Spinner,
  StatCard,
  Tabs,
  useToast,
} from '../../components/ui';
import { adminNav } from './nav';
import {
  useCashPaymentQueue,
  useCashCommissionTotals,
  useConfirmCashPayment,
  useRejectCashPayment,
  type CashPaymentQueueItem,
} from '../../hooks/usePayments';
import { useApiError, useAuth } from '../../contexts/AuthContext';
import { API_BASE, getAccessToken } from '../../lib/api';

const when = (value: string | null) =>
  value
    ? new Date(value).toLocaleString('en-NG', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

/**
 * COMMISSION PAYMENTS — the office's side of "I have paid"
 * ─────────────────────────────────────────────────────────────────────────────
 * A rider transfers the company's commission and sends the receipt. This screen
 * is where a human decides whether the money is real.
 *
 * The design rule: the receipt is shown, but it is never the evidence. The
 * evidence is the bank statement, which this screen cannot see — so confirming
 * asks the reviewer to say so, out loud, with a tick and a typed note. Anything
 * less turns a screenshot into a settlement, and a screenshot is trivial to fake.
 *
 * Rejecting is not a punishment: it puts the debt back on the rider's screen
 * with the reason, which is the only way he can fix it. The reason is shown to
 * him verbatim by SMS, so the wording matters.
 */
export default function CashPaymentsPage() {
  const { hasPermission } = useAuth();
  const totals = useCashCommissionTotals(hasPermission('finance:read'));
  const [tab, setTab] = useState<'PENDING' | 'CONFIRMED' | 'REJECTED'>('PENDING');
  const queue = useCashPaymentQueue(tab);

  const [confirming, setConfirming] = useState<CashPaymentQueueItem | null>(null);
  const [rejecting, setRejecting] = useState<CashPaymentQueueItem | null>(null);

  const data = queue.data;

  return (
    <PortalShell portal="Admin" nav={adminNav(hasPermission)}>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-ink-900">Commission payments</h1>
          <p className="mt-1 text-sm text-ink-500">
            Riders who owe cash commission transfer to the company account and send a receipt here.
            Nothing is settled until somebody checks the bank.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label="Waiting for confirmation"
            value={String(data?.pendingCount ?? totals.data?.paymentsAwaitingConfirmation ?? 0)}
            delta={data ? `${data.pendingFormatted} claimed` : undefined}
          />
          <StatCard
            label="Commission outstanding"
            value={totals.data ? totals.data.formatted.outstanding : '—'}
            delta={totals.data ? `${totals.data.overdueCount} overdue` : undefined}
          />
          <StatCard
            label="Settlement window"
            value={totals.data ? `${totals.data.graceHours} hours` : '24 hours'}
            delta="after the cash job is completed"
          />
        </div>

        <Alert tone="warning" title="Check the bank before you press confirm">
          A receipt is a claim, not a credit. Open your bank app or statement, find the reference, and
          confirm only what actually arrived. Confirming a payment that never landed hands a rider his
          account back for free.
        </Alert>

        <Tabs
          value={tab}
          onChange={(value) => setTab(value)}
          tabs={[
            { value: 'PENDING', label: 'Awaiting', count: data?.pendingCount ?? 0 },
            { value: 'CONFIRMED', label: 'Confirmed' },
            { value: 'REJECTED', label: 'Rejected' },
          ]}
        />

        <Card>
          <CardHeader
            title={tab === 'PENDING' ? 'Receipts to check' : tab === 'CONFIRMED' ? 'Confirmed' : 'Rejected'}
            subtitle={tab === 'PENDING' ? 'Oldest first — that is the order riders are waiting in.' : undefined}
          />
          {queue.isLoading ? (
            <CardBody>
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            </CardBody>
          ) : queue.isError ? (
            <CardBody>
              <ErrorState title="Could not load the queue" onRetry={() => void queue.refetch()} />
            </CardBody>
          ) : (data?.items.length ?? 0) === 0 ? (
            <CardBody>
              <EmptyState
                title={tab === 'PENDING' ? 'Nothing waiting — the queue is clear' : 'Nothing here yet'}
                description={
                  tab === 'PENDING'
                    ? 'When a rider sends a receipt it appears here within a minute.'
                    : undefined
                }
              />
            </CardBody>
          ) : (
            <div className="divide-y divide-ink-100">
              {(data?.items ?? []).map((payment) => (
                <div key={payment.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink-900">{payment.rider.name}</p>
                      <Badge tone="neutral">{payment.rider.riderCode}</Badge>
                      {payment.status === 'CONFIRMED' && <Badge tone="success">Confirmed</Badge>}
                      {payment.status === 'REJECTED' && <Badge tone="danger">Rejected</Badge>}
                      {payment.status === 'PENDING' && <Badge tone="warning">Awaiting</Badge>}
                      {!payment.hasReceipt && <Badge tone="danger">No receipt attached</Badge>}
                    </div>
                    <p className="mt-1 text-[13px] text-ink-600">
                      <span className="font-semibold text-ink-900">{payment.amountFormatted}</span> · ref{' '}
                      <span className="font-mono">{payment.reference}</span> · paid {when(payment.paidAt)}
                    </p>
                    <p className="mt-0.5 text-[12px] text-ink-500">
                      Sent {when(payment.submittedAt)}
                      {payment.rider.phone ? ` · ${payment.rider.phone}` : ''}
                      {payment.reviewedAt ? ` · reviewed ${when(payment.reviewedAt)}` : ''}
                      {payment.reviewedBy ? ` by ${payment.reviewedBy}` : ''}
                    </p>
                    {payment.note && <p className="mt-1 text-[12px] text-ink-600">“{payment.note}”</p>}
                    {payment.rejectionReason && (
                      <p className="mt-1 text-[12px] text-danger-700">Rejected: {payment.rejectionReason}</p>
                    )}
                    {payment.reviewNote && (
                      <p className="mt-1 text-[12px] text-ink-500">Reviewer note: {payment.reviewNote}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {payment.hasReceipt && <ReceiptButton paymentId={payment.id} />}
                    {payment.status === 'PENDING' && (
                      <>
                        <Button variant="danger" size="sm" onClick={() => setRejecting(payment)}>
                          Reject
                        </Button>
                        <Button variant="accent" size="sm" onClick={() => setConfirming(payment)}>
                          Confirm payment
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {data && data.total > data.pageSize && (
          <p className="text-center text-[12px] text-ink-500">
            Showing {data.items.length} of {data.total}. Narrow the tab to see the rest.
          </p>
        )}
      </div>

      <ConfirmPaymentModal payment={confirming} onClose={() => setConfirming(null)} />
      <RejectPaymentModal payment={rejecting} onClose={() => setRejecting(null)} />
    </PortalShell>
  );
}

/** The receipt itself. Fetched with the session token, rendered from a blob URL. */
function ReceiptButton({ paymentId }: { paymentId: string }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [mime, setMime] = useState<string>('image/jpeg');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open || url) return;
    let objectUrl: string | null = null;
    void (async () => {
      try {
        const token = getAccessToken();
        const response = await fetch(
          `${API_BASE}/admin/finance/cash-commissions/payments/${paymentId}/receipt`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
            credentials: 'include',
          },
        );
        if (!response.ok) throw new Error(`receipt ${response.status}`);
        const type = response.headers.get('content-type') ?? 'image/jpeg';
        const blob = await response.blob();
        objectUrl = URL.createObjectURL(blob);
        setMime(type);
        setUrl(objectUrl);
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, paymentId, url]);

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        View receipt
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Payment receipt" size="lg">
        {failed ? (
          <Alert tone="danger" title="That receipt could not be opened">
            Ask the rider to send it again, or continue without it and check the bank.
          </Alert>
        ) : !url ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : mime.includes('pdf') ? (
          <iframe title="Receipt" src={url} className="h-[70vh] w-full rounded-lg border border-ink-200" />
        ) : (
          <img src={url} alt="Payment receipt" className="max-h-[70vh] w-full rounded-lg object-contain" />
        )}
      </Modal>
    </>
  );
}

function ConfirmPaymentModal({
  payment,
  onClose,
}: {
  payment: CashPaymentQueueItem | null;
  onClose: () => void;
}) {
  const confirm = useConfirmCashPayment();
  const { notify } = useToast();
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (payment) {
      setChecked(false);
      setNote('');
    }
  }, [payment]);

  const submit = async () => {
    if (!payment || !checked) return;
    try {
      const result = await confirm.mutateAsync({
        paymentId: payment.id,
        bankVerified: true,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      notify({
        tone: 'success',
        title: `${result.appliedFormatted} applied`,
        description: [
          `${result.settledCount} debt${result.settledCount === 1 ? '' : 's'} cleared.`,
          result.unblocked ? 'The rider is un-paused.' : '',
          result.unappliedFormatted !== '₦0.00' ? `${result.unappliedFormatted} was not applied — nothing left to clear.` : '',
        ]
          .filter(Boolean)
          .join(' '),
      });
      onClose();
    } catch (error) {
      notify({
        tone: 'error',
        title: 'Could not confirm that payment',
        description: useApiError(error) ?? 'Please try again.',
      });
    }
  };

  return (
    <Modal
      open={Boolean(payment)}
      onClose={() => (confirm.isPending ? undefined : onClose())}
      title="Confirm this payment?"
      description={
        payment
          ? `${payment.rider.name} says ${payment.amountFormatted} was transferred (ref ${payment.reference}).`
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={confirm.isPending}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void submit()}
            disabled={!checked}
            isLoading={confirm.isPending}
          >
            Apply {payment?.amountFormatted ?? ''} to the debt
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Alert tone="danger" title="Check with the bank before you continue">
          Open the company account — in the bank app, or by calling the bank — and find{' '}
          <span className="font-mono">{payment?.reference}</span>. If that credit is not there, stop:
          reject the receipt instead. Once confirmed, the debt is cleared, the ledger is posted, and the
          rider may accept jobs again.
        </Alert>

        <label className="flex items-start gap-3 rounded-xl border border-ink-200 p-3">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded border-ink-300"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />
          <span className="text-sm text-ink-700">
            I have seen this credit in the company’s bank account, and the amount and reference match.
          </span>
        </label>

        <Input
          label="Note (optional)"
          placeholder="e.g. Seen on the GTB statement, 4 Dec"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          hint="Kept in the audit trail beside your name."
        />
      </div>
    </Modal>
  );
}

function RejectPaymentModal({
  payment,
  onClose,
}: {
  payment: CashPaymentQueueItem | null;
  onClose: () => void;
}) {
  const reject = useRejectCashPayment();
  const { notify } = useToast();
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (payment) setReason('');
  }, [payment]);

  const submit = async () => {
    if (!payment) return;
    try {
      await reject.mutateAsync({ paymentId: payment.id, reason: reason.trim() });
      notify({
        tone: 'success',
        title: 'Receipt rejected',
        description: 'The debt is back on the rider’s screen with your reason. He has been told by SMS.',
      });
      onClose();
    } catch (error) {
      notify({
        tone: 'error',
        title: 'Could not reject that receipt',
        description: useApiError(error) ?? 'Please try again.',
      });
    }
  };

  return (
    <Modal
      open={Boolean(payment)}
      onClose={() => (reject.isPending ? undefined : onClose())}
      title="Reject this receipt?"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={reject.isPending}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => void submit()}
            disabled={reason.trim().length < 4}
            isLoading={reject.isPending}
          >
            Reject and tell the rider
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-600">
          The rider sees this reason word for word, by SMS and in the app. Say what he has to do next.
        </p>
        <Input
          label="Reason"
          placeholder="e.g. No credit for this reference on the statement — send the correct reference"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          hint="At least four characters. Never leave a rider guessing."
        />
      </div>
    </Modal>
  );
}
