import { HttpException, HttpStatus } from '@nestjs/common';

export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID_STATUS_TRANSITION'
  | 'DELIVERY_NOT_CANCELLABLE'
  | 'PRICING_UNAVAILABLE'
  | 'PROMO_INVALID'
  | 'OFFER_EXPIRED'
  | 'OFFER_TAKEN'
  | 'ASK_TOO_LOW'
  | 'ASK_TOO_HIGH'
  | 'COUNTER_TOO_LOW'
  | 'COUNTER_TOO_HIGH'
  | 'COUNTER_GONE'
  | 'DELIVERY_TAKEN'
  | 'RIDER_BUSY'
  | 'RIDER_NOT_APPROVED'
  | 'RIDER_INACTIVE'
  /** A rider is holding company cash commission past its due date. */
  | 'CASH_COMMISSION_PAUSED'
  | 'NOTHING_OWED'
  /** A submitted commission payment does not clear any outstanding debt. */
  | 'NOTHING_COVERED'
  | 'EMAIL_ALREADY_EXISTS'
  | 'SELF_ACTION_FORBIDDEN'
  | 'LAST_SUPER_ADMIN'
  | 'DOCUMENTS_INCOMPLETE'
  | 'INVITE_ALREADY_USED'
  | 'INVITE_EXPIRED'
  | 'INVITE_REVOKED'
  | 'INVITE_INVALID'
  | 'OTP_MISSING'
  | 'OTP_LOCKED'
  | 'INSUFFICIENT_BALANCE'
  | 'OFFER_EXPIRED'
  | 'DUPLICATE_REQUEST'
  | 'RATE_LIMITED'
  | 'PROVIDER_ERROR'
  /** The code would have had to travel by text, and texting is not switched on. */
  | 'SMS_UNAVAILABLE'
  | 'LEDGER_ACCOUNT_MISSING'
  | 'PAYMENT_PROVIDER_ERROR'
  | 'PAYMENT_SIMULATED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_AMOUNT_MISMATCH'
  | 'DELIVERY_ALREADY_PAID'
  | 'DELIVERY_NOT_PAYABLE'
  | 'WALLET_INSUFFICIENT_FUNDS'
  | 'WALLET_CONTENTION'
  | 'WITHDRAWAL_LIMIT'
  | 'WITHDRAWAL_NOT_ELIGIBLE'
  | 'INTERNAL_ERROR';

export type ErrorDetail = { field?: string; message: string };

/**
 * The only error type application code should throw.
 * Keeps HTTP status, machine-readable code and safe message together, so the
 * global filter can produce a consistent shape for all three portals.
 */
export class AppError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    readonly details?: ErrorDetail[],
  ) {
    super({ code, message, details }, status);
  }

  static notFound(entity = 'Resource') {
    return new AppError('NOT_FOUND', `${entity} not found`, HttpStatus.NOT_FOUND);
  }
  static unauthorized(message = 'Authentication required') {
    return new AppError('UNAUTHORIZED', message, HttpStatus.UNAUTHORIZED);
  }
  static forbidden(message = 'You do not have permission to perform this action', code: ErrorCode = 'FORBIDDEN') {
    return new AppError(code, message, HttpStatus.FORBIDDEN);
  }
  static conflict(message: string, code: ErrorCode = 'CONFLICT') {
    return new AppError(code, message, HttpStatus.CONFLICT);
  }
  /**
   * A rule was broken by a request that was well-formed. The message is written for
   * the person who broke it — "the lowest offer for this route is ₦1,200", not
   * "validation failed".
   */
  static rule(message: string, code: ErrorCode = 'VALIDATION_FAILED') {
    return new AppError(code, message, HttpStatus.UNPROCESSABLE_ENTITY);
  }
  static validation(details: ErrorDetail[]) {
    return new AppError('VALIDATION_FAILED', 'Some fields need your attention', HttpStatus.UNPROCESSABLE_ENTITY, details);
  }
}
