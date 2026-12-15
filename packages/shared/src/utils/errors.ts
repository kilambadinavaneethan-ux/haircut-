export type CheckoutErrorCode =
  | 'SHOP_CLOSED'
  | 'SHOP_PAUSED'
  | 'SHOP_HOLIDAY'
  | 'SHOP_UNAVAILABLE'
  | 'SERVICE_UNAVAILABLE'
  | 'BARBER_UNAVAILABLE'
  | 'PRICE_CHANGED'
  | 'FEE_CHANGED'
  | 'PAYMENT_CONFIG_MISSING'
  | 'TEST_KEYS_REQUIRED'
  | 'PAYMENT_GATEWAY_UNAVAILABLE'
  | 'PAYMENT_CANCELLED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_FAILED'
  | 'ALREADY_QUEUED'
  | 'QUEUE_FULL'
  | 'SESSION_EXPIRED'
  | 'ACCOUNT_INACTIVE'
  | 'FUNCTION_NOT_DEPLOYED'
  | 'NETWORK_UNAVAILABLE'
  | 'SERVER_ERROR';

export class CheckoutError extends Error {
  readonly code: CheckoutErrorCode;
  readonly httpStatus?: number;
  readonly dbCode?: string;
  readonly correlationId?: string;
  readonly canRetry: boolean;
  readonly suggestHistory: boolean;
  readonly suggestRefreshPrices: boolean;
  readonly suggestSignIn: boolean;

  constructor(params: {
    code: CheckoutErrorCode;
    message: string;
    httpStatus?: number;
    dbCode?: string;
    correlationId?: string;
    canRetry?: boolean;
    suggestHistory?: boolean;
    suggestRefreshPrices?: boolean;
    suggestSignIn?: boolean;
  }) {
    super(params.message);
    this.name = 'CheckoutError';
    this.code = params.code;
    this.httpStatus = params.httpStatus;
    this.dbCode = params.dbCode;
    this.correlationId = params.correlationId;
    this.canRetry = params.canRetry ?? true;
    this.suggestHistory = params.suggestHistory ?? false;
    this.suggestRefreshPrices = params.suggestRefreshPrices ?? false;
    this.suggestSignIn = params.suggestSignIn ?? false;
  }
}

export type QueueErrorKind =
  'network_error' | 'session_expired' | 'account_inactive' | 'server_error';

export interface SafeDiagnosticContext {
  operation: string;
  code?: string;
  httpStatus?: number;
  dbCode?: string;
  correlationId?: string;
  sanitizedMessage: string;
}

const SENSITIVE_PATTERN =
  /(bearer\s+[a-z0-9._-]+|eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+|rzp_(?:live|test)_[a-zA-Z0-9]+|service_role|password\s*[:=]\s*\S+|secret\s*[:=]\s*\S+)/gi;

/**
 * Strips credentials, bearer tokens, Razorpay keys, and JWTs from error text before logging.
 */
export function sanitizeDiagnosticText(input: unknown): string {
  const raw =
    input instanceof Error
      ? input.message
      : typeof input === 'string'
        ? input
        : typeof input === 'object' && input !== null && 'message' in input
          ? String((input as { message: unknown }).message)
          : String(input ?? 'Unknown error');
  return raw.replace(SENSITIVE_PATTERN, '[REDACTED]').slice(0, 300);
}

/**
 * Emits sanitized diagnostics only in development/test builds (never in production UI or with secrets).
 */
export function logSafeDiagnostic(ctx: SafeDiagnosticContext): void {
  const globalDev = (globalThis as { __DEV__?: boolean }).__DEV__;
  const isDev =
    typeof globalDev === 'boolean'
      ? globalDev
      : typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';
  if (!isDev) return;
  console.warn(
    '[QuickCut Diagnostic]',
    JSON.stringify({
      operation: ctx.operation,
      code: ctx.code,
      httpStatus: ctx.httpStatus,
      dbCode: ctx.dbCode,
      correlationId: ctx.correlationId,
      message: sanitizeDiagnosticText(ctx.sanitizedMessage)
    })
  );
}

const SERVER_MESSAGE_TO_CODE: Array<[RegExp, CheckoutErrorCode, string]> = [
  [
    /shop closed for holiday/i,
    'SHOP_HOLIDAY',
    'This shop is closed today for a scheduled holiday.'
  ],
  [/shop closed|outside.*hours/i, 'SHOP_CLOSED', 'This barbershop is currently closed.'],
  [
    /shop paused|temporarily paused/i,
    'SHOP_PAUSED',
    'Queue entries are temporarily paused at this shop.'
  ],
  [
    /shop unavailable|unapproved|suspended/i,
    'SHOP_UNAVAILABLE',
    'This barbershop is currently unavailable for booking.'
  ],
  [
    /service unavailable|does not belong|inactive/i,
    'SERVICE_UNAVAILABLE',
    'Selected service is unavailable. Please refresh the menu.'
  ],
  [
    /unavailable barber|selected barber/i,
    'BARBER_UNAVAILABLE',
    'Selected barber is unavailable. Choose another barber or Any available.'
  ],
  [/queue full/i, 'QUEUE_FULL', 'This shop queue is currently full. Please try again later.'],
  [
    /already queued|active queue ticket/i,
    'ALREADY_QUEUED',
    'You already hold an active queue ticket. Check My Queue first.'
  ],
  [
    /another checkout pending|payment_pending|pending checkout/i,
    'PAYMENT_PENDING',
    'You have an existing checkout waiting verification. Open History to resume or cancel it.'
  ],
  [
    /fee changed|price changed/i,
    'FEE_CHANGED',
    'The convenience fee or service price changed. Please refresh prices and try again.'
  ],
  [
    /missing server configuration|razorpay.*missing/i,
    'PAYMENT_CONFIG_MISSING',
    'Payment gateway configuration is missing on the server. Contact support or use Zero-Fee Test Mode in development.'
  ],
  [
    /test keys required/i,
    'TEST_KEYS_REQUIRED',
    'Razorpay server must be configured with test keys (rzp_test_*) in this environment.'
  ],
  [
    /gateway unavailable/i,
    'PAYMENT_GATEWAY_UNAVAILABLE',
    'Razorpay payment gateway is temporarily unavailable. Please try again shortly.'
  ],
  [
    /inactive account|account.*suspended/i,
    'ACCOUNT_INACTIVE',
    'Your account is not active. Contact support if this persists.'
  ]
];

export function classifyServerBusinessMessage(
  rawMessage: string | undefined,
  serverCode?: string,
  httpStatus?: number,
  correlationId?: string
): CheckoutError {
  const clean = sanitizeDiagnosticText(rawMessage || '');

  if (serverCode) {
    const valid = SERVER_MESSAGE_TO_CODE.find(([, code]) => code === serverCode);
    if (valid) {
      return new CheckoutError({
        code: valid[1],
        message: clean && !/^(Error|Checkout unavailable)$/i.test(clean) ? clean : valid[2],
        httpStatus,
        correlationId,
        canRetry: valid[1] !== 'ALREADY_QUEUED' && valid[1] !== 'SHOP_CLOSED',
        suggestHistory: valid[1] === 'PAYMENT_PENDING' || valid[1] === 'ALREADY_QUEUED',
        suggestRefreshPrices: valid[1] === 'FEE_CHANGED' || valid[1] === 'PRICE_CHANGED'
      });
    }
  }

  for (const [pattern, code, friendly] of SERVER_MESSAGE_TO_CODE) {
    if (pattern.test(clean)) {
      return new CheckoutError({
        code,
        message: friendly,
        httpStatus,
        correlationId,
        canRetry: code !== 'ALREADY_QUEUED' && code !== 'SHOP_CLOSED',
        suggestHistory: code === 'PAYMENT_PENDING' || code === 'ALREADY_QUEUED',
        suggestRefreshPrices: code === 'FEE_CHANGED' || code === 'PRICE_CHANGED'
      });
    }
  }

  if (httpStatus === 401 || /jwt|unauthorized|sign in required|session/i.test(clean)) {
    return new CheckoutError({
      code: 'SESSION_EXPIRED',
      message: 'Your session has expired. Please sign in again and retry.',
      httpStatus: 401,
      correlationId,
      canRetry: false,
      suggestSignIn: true
    });
  }

  if (httpStatus === 404 || /edge function|not found|404/i.test(clean)) {
    return new CheckoutError({
      code: 'FUNCTION_NOT_DEPLOYED',
      message:
        'Checkout service is not deployed on this backend yet. Deploy the "checkout" Edge Function (or enable Zero-Fee Test Mode in development).',
      httpStatus: 404,
      correlationId,
      canRetry: true
    });
  }

  if (httpStatus === 403) {
    return new CheckoutError({
      code: 'ACCOUNT_INACTIVE',
      message:
        'Your account cannot start checkout right now. Please sign in again or contact support.',
      httpStatus: 403,
      correlationId,
      canRetry: false
    });
  }

  return new CheckoutError({
    code: 'SERVER_ERROR',
    message:
      clean && clean !== 'Unknown error'
        ? clean
        : 'Checkout service encountered a server error. Please try again shortly.',
    httpStatus,
    correlationId,
    canRetry: true,
    suggestHistory: true
  });
}

export function classifyNetworkOrInvokeError(err: {
  name?: string;
  message?: string;
  status?: number;
  contextStatus?: number;
  serverError?: string;
  serverCode?: string;
  correlationId?: string;
}): CheckoutError {
  const status = err.contextStatus ?? err.status;

  if (err.serverError || err.serverCode) {
    return classifyServerBusinessMessage(
      err.serverError,
      err.serverCode,
      status,
      err.correlationId
    );
  }

  const msg = sanitizeDiagnosticText(err.message || '');
  const isFetchFailure =
    err.name === 'FunctionsFetchError' ||
    err.name === 'FunctionsRelayError' ||
    /network request failed|failed to fetch|failed to send a request to the edge function|timed out|abort/i.test(
      msg
    );

  if (status === 404 || /Requested function was not found/i.test(msg)) {
    return new CheckoutError({
      code: 'FUNCTION_NOT_DEPLOYED',
      message: 'Checkout Edge Function is not deployed on the configured Supabase project.',
      httpStatus: 404,
      correlationId: err.correlationId,
      canRetry: true
    });
  }

  if (status === 401) {
    return new CheckoutError({
      code: 'SESSION_EXPIRED',
      message: 'Your session has expired. Please sign in again.',
      httpStatus: 401,
      correlationId: err.correlationId,
      canRetry: false,
      suggestSignIn: true
    });
  }

  if (status === 502 || status === 503 || status === 504) {
    return classifyServerBusinessMessage(msg, err.serverCode, status, err.correlationId);
  }

  if (isFetchFailure) {
    return new CheckoutError({
      code: 'NETWORK_UNAVAILABLE',
      message:
        'Unable to reach the checkout service. Check your internet connection or verify the Supabase Edge Function deployment.',
      httpStatus: status,
      correlationId: err.correlationId,
      canRetry: true
    });
  }

  return classifyServerBusinessMessage(msg, err.serverCode, status, err.correlationId);
}

/**
 * Classifies errors returned while loading a customer's active ticket or live queue state.
 */
export function classifyQueueFetchError(err: unknown): {
  kind: QueueErrorKind;
  message: string;
  dbCode?: string;
  httpStatus?: number;
} {
  const obj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : {};
  const dbCode = typeof obj.code === 'string' ? obj.code : undefined;
  const httpStatus =
    typeof obj.status === 'number'
      ? obj.status
      : typeof obj.statusCode === 'number'
        ? obj.statusCode
        : undefined;
  const rawMsg = sanitizeDiagnosticText(err);

  if (
    httpStatus === 401 ||
    dbCode === 'PGRST301' ||
    dbCode === '401' ||
    /jwt expired|invalid jwt|refresh token|session.*expired|not authenticated/i.test(rawMsg)
  ) {
    return {
      kind: 'session_expired',
      message: 'Your session expired. Please sign in again to view your ticket.',
      dbCode,
      httpStatus: httpStatus ?? 401
    };
  }

  if (
    /network request failed|failed to fetch|timed out|timeout|econnrefused|enotfound|offline|fetcherror/i.test(
      rawMsg
    )
  ) {
    return {
      kind: 'network_error',
      message: 'Unable to connect. Please check your internet.',
      dbCode,
      httpStatus
    };
  }

  if (/account_active|inactive account|account.*suspended/i.test(rawMsg)) {
    return {
      kind: 'account_inactive',
      message: 'Your account is currently paused or restricted. Contact support for help.',
      dbCode,
      httpStatus
    };
  }

  return {
    kind: 'server_error',
    message: 'Could not load your queue status from the server. Please try again shortly.',
    dbCode,
    httpStatus
  };
}

/**
 * Formats appointment mutation/RPC errors into user-safe messages while logging sanitized
 * technical details only in development/test builds (never raw PostgreSQL internals in prod).
 */
export function formatAppointmentActionError(err: unknown, nextStatus?: string): string {
  const sanitized = sanitizeDiagnosticText(err);
  const obj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : {};
  const dbCode = typeof obj.code === 'string' ? obj.code : undefined;

  logSafeDiagnostic({
    operation: `appointment.${nextStatus || 'update'}`,
    dbCode,
    sanitizedMessage: sanitized
  });

  if (/check-?in window has expired|overdue|expired/i.test(sanitized)) {
    return 'This appointment is overdue and can no longer be checked in. Mark it as no-show instead.';
  }
  if (/already holds an active queue ticket|already queued/i.test(sanitized)) {
    return 'Customer already holds an active queue ticket. Complete or close it before checking in.';
  }
  if (/payment must be completed|pending_payment/i.test(sanitized)) {
    return 'Appointment payment must be completed before check-in.';
  }
  if (/missing services|no valid service|unable to copy appointment services/i.test(sanitized)) {
    return 'Appointment services are missing or unavailable. Please refresh and verify the booking.';
  }
  if (/stylist unavailable|barber/i.test(sanitized)) {
    return 'Selected stylist is unavailable. Choose another stylist and try again.';
  }
  if (
    /closed appointments|already closed|only confirmed appointments|cannot be moved/i.test(
      sanitized
    )
  ) {
    return 'This appointment is already closed or cannot transition to that status.';
  }
  if (/unauthorized|sign in required|permission denied/i.test(sanitized)) {
    return 'You do not have permission to update this appointment.';
  }
  if (/network request failed|failed to fetch|timed out|offline/i.test(sanitized)) {
    return 'Unable to connect. Check your internet connection and try again.';
  }

  return nextStatus === 'checked_in'
    ? 'Unable to check in this appointment. Please refresh and try again.'
    : 'Unable to update this appointment. Please refresh and try again.';
}
