import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CompleteJobInput } from '@dispatch/shared';
import { api } from '../lib/api';

/* ─────────────────────────────── types ─────────────────────────────────── */

export type Availability = 'OFFLINE' | 'ONLINE' | 'ON_DELIVERY';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
export type DocumentType =
  | 'NIN'
  | 'DRIVERS_LICENCE'
  | 'VEHICLE_REGISTRATION'
  | 'PROOF_OF_ADDRESS'
  | 'GUARANTOR_FORM'
  | 'SELFIE';

export interface RiderDocument {
  id: string;
  type: DocumentType;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  reviewNote: string | null;
  uploadedAt: string;
  expiresAt: string | null;
}

export interface EarningsSummary {
  deliveriesPaid: number;
  grossKobo: string;
  commissionKobo: string;
  pendingKobo: string;
  availableKobo: string;
  paidKobo: string;
  adjustmentsKobo: string;
  withdrawnKobo: string;
  withdrawableKobo: string;
  formatted: { available: string; pending: string; paid: string; withdrawable: string };
}

export interface RiderProfile {
  id: string;
  riderCode: string;
  approvalStatus: ApprovalStatus;
  availability: Availability;
  rating: { average: number; count: number };
  completedCount: number;
  cancelledCount: number;
  user: { firstName: string; lastName: string; phone: string | null; email: string; emailVerified: boolean; phoneVerified: boolean };
  branch: { name: string } | null;
  serviceZone: { name: string } | null;
  vehicle: { type: string; registrationNumber: string; isVerified: boolean } | null;
  documents: RiderDocument[];
  requiredDocuments: DocumentType[];
  missingDocuments: DocumentType[];
  canGoOnline: boolean;
  earnings: EarningsSummary;
  /**
   * Commission he is holding for the company after a cash delivery.
   *
   * `paused` is account-wide: while it is true he can sign in, go online and see
   * offers, but accepting one is refused until he pays. The pause is deliberately
   * *not* a lockout — the point is that he feels the work he is missing.
   */
  cashCommission: {
    paused: boolean;
    pausedAt: string | null;
    owedKobo: string;
    jobs: number;
  };
}

export interface Offer {
  assignmentId: string;
  offeredAt: string;
  expiresAt: string;
  secondsLeft: number;
  offerTimeoutSeconds: number;
  distanceToPickupKm: number | null;
  delivery: {
    id: string;
    reference: string;
    deliveryType: string;
    zone: string | null;
    pickup: { address: string; landmark: string | null; lat: number; lng: number };
    destination: { address: string; landmark: string | null };
    distanceKm: number | null;
    durationMinutes: number | null;
    package: { category: string; description: string; isFragile: boolean };
    recipientName: string;
  };
  /**
   * What the platform billed, what the customer asked for, and what this rider has
   * already asked for (if anything). The two only differ when the customer haggled.
   */
  money: {
    quotedKobo: string;
    quotedFormatted: string;
    askKobo: string;
    askFormatted: string;
    isNegotiated: boolean;
    counterKobo: string | null;
    counterState: 'NONE' | 'PENDING' | 'DECLINED' | 'ACCEPTED';
  };
  pay: {
    chargeKobo: string;
    commissionPct: number;
    commissionKobo: string;
    netKobo: string;
    netFormatted: string;
  };
}

export interface RiderJob {
  id: string;
  reference: string;
  status: string;
  statusLabel: string;
  /**
   * Present on the completion response for a cash job: the commission the rider is
   * now holding, and when it is due. Null/absent on prepaid jobs.
   */
  cashCommission?: {
    amountKobo: string;
    amountFormatted: string;
    dueAt: string;
    message: string;
  } | null;
  deliveryType: string;
  pickup: { address: string; landmark: string | null; lat: number; lng: number };
  destination: { address: string; landmark: string | null; lat: number; lng: number };
  distanceKm: number | null;
  durationMinutes: number | null;
  recipientName: string;
  /** Absent on older payloads; treated as "no photo" rather than "ask anyway". */
  hasPackagePhoto?: boolean;
  package: {
    category: string;
    description: string;
    weightKg: number | null;
    isFragile: boolean;
    specialInstructions: string | null;
  };
  pay: { chargeKobo: string; commissionPct: number; netKobo: string; netFormatted: string };
  createdAt: string;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  timeline?: Array<{ status: string; at: string; reason: string | null }>;
  earning: { netKobo: string; status: string } | null;
}

export interface JobHistory {
  items: RiderJob[];
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
}

type AvailabilityResponse = { availability: Availability };

/* ─────────────────────────────── hooks ─────────────────────────────────── */

export function useRiderProfile() {
  return useQuery({
    queryKey: ['rider', 'profile'],
    queryFn: () => api.get<RiderProfile>('/rider/profile'),
  });
}

/**
 * Sets ONLINE / OFFLINE. Going online has server-side preconditions (approval,
 * approved documents, active account) — the refusals are shown verbatim because
 * a rider needs to know *which* paper is missing.
 */
export function useSetAvailability() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (availability: 'ONLINE' | 'OFFLINE') =>
      api.post<AvailabilityResponse>('/rider/availability', { availability }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rider', 'profile'] });
      void queryClient.invalidateQueries({ queryKey: ['rider', 'offers'] });
    },
  });
}

export function useUploadDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { docType: DocumentType; mimeType: string; base64: string; expiresAt?: string }) =>
      api.post<RiderDocument>('/rider/documents', input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rider', 'profile'] });
    },
  });
}

export function useEarnings() {
  return useQuery({
    queryKey: ['rider', 'earnings'],
    queryFn: () => api.get<EarningsSummary>('/rider/earnings'),
  });
}

/**
 * Offers are polled while the rider is online. `secondsLeft` is recomputed by the
 * countdown from `expiresAt`, so a slow poll never displays a wrong timer.
 */
export function useOffers(enabled: boolean) {
  return useQuery({
    queryKey: ['rider', 'offers'],
    queryFn: () => api.get<Offer[]>('/rider/offers'),
    enabled,
    refetchInterval: enabled ? 4000 : false,
    // A poll that arrives late must not overwrite a fresher list with an older one.
    staleTime: 0,
  });
}

export function useAcceptOffer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (assignmentId: string) => api.post<RiderJob>(`/rider/offers/${assignmentId}/accept`, {}),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rider', 'offers'] });
      void queryClient.invalidateQueries({ queryKey: ['rider', 'active-job'] });
      void queryClient.invalidateQueries({ queryKey: ['rider', 'profile'] });
    },
    // Losing a race is normal, not an error to retry silently.
    retry: false,
  });
}

export function useRejectOffer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ assignmentId, reason }: { assignmentId: string; reason?: string }) =>
      api.post<{ status: string }>(`/rider/offers/${assignmentId}/reject`, { reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rider', 'offers'] });
    },
  });
}

/**
 * Ask for more than the number on the offer.
 *
 * Returns the asking price and the rider's own, so the card can say what is now on
 * the customer's screen instead of guessing.
 */
export function useCounterOffer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ assignmentId, amountKobo }: { assignmentId: string; amountKobo: string }) =>
      api.post<{ countered: boolean; counterFormatted: string; askFormatted: string; message: string }>(
        `/rider/offers/${assignmentId}/counter`,
        { amountKobo },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rider', 'offers'] });
    },
    retry: false,
  });
}

export function useActiveJob() {
  return useQuery({
    queryKey: ['rider', 'active-job'],
    queryFn: () => api.get<RiderJob | null>('/rider/jobs/active'),
    refetchInterval: 20_000,
  });
}

export function useJob(id: string | undefined) {
  return useQuery({
    queryKey: ['rider', 'job', id],
    queryFn: () => api.get<RiderJob>(`/rider/jobs/${id}`),
    enabled: !!id,
  });
}

export function useJobHistory(page = 1) {
  return useQuery({
    queryKey: ['rider', 'jobs', page],
    queryFn: () => api.get<JobHistory>(`/rider/jobs?page=${page}`),
  });
}

export type JobStep = 'arrive-pickup' | 'pickup' | 'start-transit' | 'arrive-destination';

/** Advances the job one step. The server enforces the order; the UI only offers the legal next one. */
export function useAdvanceJob(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ step, position }: { step: JobStep; position?: { lat: number; lng: number } }) =>
      api.post<RiderJob>(`/rider/jobs/${id}/${step}`, position ?? {}),
    onSuccess: () => invalidateJob(queryClient, id),
  });
}

export function useCompleteJob(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CompleteJobInput) => api.post<RiderJob>(`/rider/jobs/${id}/complete`, input),
    onSuccess: () => invalidateJob(queryClient, id),
  });
}

export function useFailJob(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) => api.post<RiderJob>(`/rider/jobs/${id}/fail`, { reason }),
    onSuccess: () => invalidateJob(queryClient, id),
  });
}

function invalidateJob(queryClient: ReturnType<typeof useQueryClient>, id: string) {
  void queryClient.invalidateQueries({ queryKey: ['rider', 'job', id] });
  void queryClient.invalidateQueries({ queryKey: ['rider', 'active-job'] });
  void queryClient.invalidateQueries({ queryKey: ['rider', 'jobs'] });
  void queryClient.invalidateQueries({ queryKey: ['rider', 'profile'] });
  void queryClient.invalidateQueries({ queryKey: ['rider', 'earnings'] });
  // A cash job creates a commission debt — the badge on the overview must move.
  void queryClient.invalidateQueries({ queryKey: ['rider', 'cash'] });
}

/* ───────────────────── cash-on-delivery commission ────────────────────── */

export interface CashDebt {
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
  method: 'EARNINGS_OFFSET' | 'BANK_TRANSFER' | 'CASH' | 'ADJUSTMENT' | null;
  paymentReference: string | null;
}

export interface CashSummary {
  outstandingKobo: string;
  outstandingCount: number;
  settledKobo: string;
  settledCount: number;
  nextDueAt: string | null;
  overdueCount: number;
  blocked: boolean;
  blockedAt: string | null;
  graceDays: number;
  /** The settlement window in hours — 24 by default. */
  graceHours: number;
  message: string;
  offsettableKobo: string;
  /** A receipt he has sent that the office has not looked at yet. */
  awaitingReview: boolean;
  pendingKobo: string;
  pendingFormatted: string;
  pendingPayments: PendingCashPayment[];
  bank: {
    configured: boolean;
    bankName: string;
    accountName: string;
    accountNumber: string;
    note: string;
  };
  debts: CashDebt[];
  formatted: { outstanding: string; settled: string; offsettable: string };
}

export interface PendingCashPayment {
  id: string;
  amountKobo: string;
  amountFormatted: string;
  reference: string;
  submittedAt: string;
  status: 'PENDING';
}

export interface CashPaymentRecord {
  id: string;
  amountKobo: string;
  amountFormatted: string;
  appliedKobo: string;
  appliedFormatted: string;
  reference: string;
  paidAt: string;
  submittedAt: string;
  reviewedAt: string | null;
  note: string | null;
  status: 'PENDING' | 'CONFIRMED' | 'REJECTED';
  hasReceipt: boolean;
  rejectionReason: string | null;
  reviewNote: string | null;
}

export interface CashSettlementResult {
  settledKobo: string;
  settledCount: number;
  stillOwingKobo: string;
  blocked: boolean;
  unblocked: boolean;
  formatted: { settled: string; stillOwing: string };
}

/**
 * What the rider owes the company for cash jobs.
 *
 * Cached like every other rider read, and refetched on reconnect by the global
 * query client — that is what makes this screen usable on a bad connection. The
 * *actions* are deliberately not queued offline: a settlement the server never
 * heard about must never look like a paid debt on his phone.
 */
export function useCashCommission() {
  return useQuery({
    queryKey: ['rider', 'cash'],
    queryFn: () => api.get<CashSummary>('/rider/cash'),
    // A paused rider needs this number to be right; it is also cheap.
    refetchInterval: 60_000,
  });
}

export function useSettleCashFromEarnings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (deliveryIds?: string[]) =>
      api.post<CashSettlementResult>('/rider/cash/settle-from-earnings', deliveryIds ? { deliveryIds } : {}),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rider', 'cash'] });
      void queryClient.invalidateQueries({ queryKey: ['rider', 'earnings'] });
      void queryClient.invalidateQueries({ queryKey: ['rider', 'profile'] });
      // Clearing the last debt lifts a pause, so the offers list can come back.
      void queryClient.invalidateQueries({ queryKey: ['rider', 'offers'] });
    },
  });
}

/**
 * "Here is my receipt."
 *
 * This does not settle anything — it puts a claim in front of a human, because a
 * photograph of a transfer is not a credit. The screen says so before he uploads,
 * so nobody expects the debt to vanish the moment he taps send.
 */
export function useSubmitCashPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      amountNaira: number;
      reference: string;
      paidAt?: string;
      note?: string;
      receipt?: { mimeType: string; base64: string };
    }) =>
      api.post<{ id: string; status: string; amountFormatted: string; message: string }>(
        '/rider/cash/payments',
        input,
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rider', 'cash'] });
      void queryClient.invalidateQueries({ queryKey: ['rider', 'cash-payments'] });
    },
  });
}

/** Everything he has submitted, and what the office decided. */
export function useCashPayments() {
  return useQuery({
    queryKey: ['rider', 'cash-payments'],
    queryFn: () => api.get<CashPaymentRecord[]>('/rider/cash/payments'),
    refetchInterval: 60_000,
  });
}

export function useDeclareCashPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: 'BANK_TRANSFER' | 'CASH'; reference?: string; deliveryIds?: string[] }) =>
      api.post<CashSettlementResult>('/rider/cash/declare-payment', input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rider', 'cash'] });
      void queryClient.invalidateQueries({ queryKey: ['rider', 'profile'] });
      void queryClient.invalidateQueries({ queryKey: ['rider', 'offers'] });
    },
  });
}
