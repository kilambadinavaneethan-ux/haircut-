import { logSafeDiagnostic, sanitizeDiagnosticText } from './errors';

export type SalonImageErrorCode =
  | 'SESSION_EXPIRED'
  | 'FORBIDDEN'
  | 'FUNCTION_NOT_DEPLOYED'
  | 'BUCKET_NOT_FOUND'
  | 'UPLOADS_DISABLED'
  | 'PAYLOAD_TOO_LARGE'
  | 'INVALID_IMAGE'
  | 'RATE_LIMITED'
  | 'NETWORK_UNAVAILABLE'
  | 'SERVER_ERROR';

export interface SalonImageEdgeErrorMeta {
  action?: string;
  imageType?: 'logo' | 'cover';
  sizeBytes?: number;
  width?: number;
  height?: number;
  requestId?: string;
}

export class SalonImageServiceError extends Error {
  readonly code: SalonImageErrorCode;
  readonly httpStatus?: number;
  readonly rawBackendMessage?: string;
  readonly requestId?: string;
  readonly canRetry: boolean;
  readonly suggestSignIn: boolean;

  constructor(params: {
    code: SalonImageErrorCode;
    message: string;
    httpStatus?: number;
    rawBackendMessage?: string;
    requestId?: string;
    canRetry?: boolean;
    suggestSignIn?: boolean;
  }) {
    super(params.message);
    this.name = 'SalonImageServiceError';
    this.code = params.code;
    this.httpStatus = params.httpStatus;
    this.rawBackendMessage = params.rawBackendMessage;
    this.requestId = params.requestId;
    this.canRetry = params.canRetry ?? true;
    this.suggestSignIn = params.suggestSignIn ?? false;
  }
}

interface EdgeErrorContextLike {
  status?: number;
  headers?: { get?: (name: string) => string | null };
  clone?: () => EdgeErrorContextLike;
  json?: () => Promise<unknown>;
  text?: () => Promise<string>;
}

/**
 * Maps HTTP status + sanitized backend message from the `salon-logo` Edge Function
 * into a clear, actionable user-facing error without exposing secrets or raw internals.
 */
export function classifySalonImageError(params: {
  name?: string;
  message?: string;
  httpStatus?: number;
  backendError?: string;
  backendCode?: string;
  requestId?: string;
  imageType?: 'logo' | 'cover';
}): SalonImageServiceError {
  const status = params.httpStatus;
  const raw = sanitizeDiagnosticText(params.backendError || params.message || '');
  const code = params.backendCode?.toUpperCase();
  const label = params.imageType === 'cover' ? 'Shop photo' : 'Salon logo';

  if (
    status === 404 &&
    (code === 'NOT_FOUND' || /requested function was not found|function.*not found/i.test(raw))
  ) {
    return new SalonImageServiceError({
      code: 'FUNCTION_NOT_DEPLOYED',
      message:
        'Image upload service is temporarily unavailable (the "salon-logo" Edge Function is not deployed on this backend).',
      httpStatus: 404,
      rawBackendMessage: raw,
      requestId: params.requestId,
      canRetry: true
    });
  }

  if (code === 'BUCKET_NOT_FOUND' || /bucket not found|nosuchbucket/i.test(raw)) {
    return new SalonImageServiceError({
      code: 'BUCKET_NOT_FOUND',
      message:
        'Image storage is not configured on the backend yet. Please contact the administrator.',
      httpStatus: status ?? 503,
      rawBackendMessage: raw,
      requestId: params.requestId,
      canRetry: false
    });
  }

  if (
    status === 401 ||
    code === 'SESSION_EXPIRED' ||
    /authentication required|invalid jwt|jwt expired|missing authorization|session.*expired/i.test(
      raw
    )
  ) {
    return new SalonImageServiceError({
      code: 'SESSION_EXPIRED',
      message: 'Your session has expired. Please sign in again.',
      httpStatus: status ?? 401,
      rawBackendMessage: raw,
      requestId: params.requestId,
      canRetry: false,
      suggestSignIn: true
    });
  }

  if (
    status === 403 ||
    /only the salon owner|only super admin|administrator access required|unauthorized|permission denied/i.test(
      raw
    )
  ) {
    return new SalonImageServiceError({
      code: 'FORBIDDEN',
      message: 'You do not have permission to edit images for this salon.',
      httpStatus: status ?? 403,
      rawBackendMessage: raw,
      requestId: params.requestId,
      canRetry: false
    });
  }

  if (/uploads are currently disabled|replacement is currently restricted/i.test(raw)) {
    return new SalonImageServiceError({
      code: 'UPLOADS_DISABLED',
      message:
        params.imageType === 'cover'
          ? 'Shop photo uploads are currently disabled by the administrator.'
          : 'Salon logo uploads are currently disabled by the administrator.',
      httpStatus: status ?? 403,
      rawBackendMessage: raw,
      requestId: params.requestId,
      canRetry: false
    });
  }

  if (
    status === 413 ||
    code === 'PAYLOAD_TOO_LARGE' ||
    /exceeds maximum allowed size|file size must be between/i.test(raw)
  ) {
    return new SalonImageServiceError({
      code: 'PAYLOAD_TOO_LARGE',
      message: `${label} exceeds the permitted size limit. Please choose a simpler image.`,
      httpStatus: status ?? 413,
      rawBackendMessage: raw,
      requestId: params.requestId,
      canRetry: false
    });
  }

  if (
    code === 'INVALID_IMAGE' ||
    /unsupported|corrupted image|dimensions.*exceed|unable to decode|invalid base64/i.test(raw)
  ) {
    return new SalonImageServiceError({
      code: 'INVALID_IMAGE',
      message: raw || 'Unable to process this image. Please choose another clear photograph.',
      httpStatus: status ?? 400,
      rawBackendMessage: raw,
      requestId: params.requestId,
      canRetry: false
    });
  }

  if (status === 429 || /rate limit|too many|cooldown/i.test(raw)) {
    return new SalonImageServiceError({
      code: 'RATE_LIMITED',
      message: 'Please wait a moment before uploading another image.',
      httpStatus: 429,
      rawBackendMessage: raw,
      requestId: params.requestId,
      canRetry: true
    });
  }

  const isFetchOrRelay =
    params.name === 'FunctionsFetchError' ||
    params.name === 'FunctionsRelayError' ||
    /failed to send a request to the edge function|network request failed|failed to fetch|timed out|abort/i.test(
      raw
    );

  if (isFetchOrRelay) {
    return new SalonImageServiceError({
      code: 'NETWORK_UNAVAILABLE',
      message:
        'Unable to connect to the image upload service. Check your internet connection and retry.',
      httpStatus: status,
      rawBackendMessage: raw,
      requestId: params.requestId,
      canRetry: true
    });
  }

  if (status && status >= 500) {
    return new SalonImageServiceError({
      code: 'SERVER_ERROR',
      message: 'Image upload service encountered a temporary error. Please try again shortly.',
      httpStatus: status,
      rawBackendMessage: raw,
      requestId: params.requestId,
      canRetry: true
    });
  }

  return new SalonImageServiceError({
    code: 'SERVER_ERROR',
    message:
      raw && raw !== 'Edge Function returned a non-2xx status code' && raw !== 'Unknown error'
        ? raw
        : `Unable to process ${label.toLowerCase()} right now. Please try again.`,
    httpStatus: status,
    rawBackendMessage: raw,
    requestId: params.requestId,
    canRetry: true
  });
}

/**
 * Safely extracts HTTP status, JSON/non-JSON backend body, and correlation ID from
 * Supabase `FunctionsHttpError`, `FunctionsRelayError`, and `FunctionsFetchError`.
 * Never logs tokens, secrets, or raw Base64 image data.
 */
export async function parseSalonImageEdgeError(
  error: unknown,
  meta: SalonImageEdgeErrorMeta = {}
): Promise<SalonImageServiceError> {
  const errObj =
    typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {};
  const name = typeof errObj.name === 'string' ? errObj.name : undefined;
  const fallbackMsg = sanitizeDiagnosticText(error);

  const ctx =
    typeof errObj.context === 'object' && errObj.context !== null
      ? (errObj.context as EdgeErrorContextLike)
      : undefined;

  const httpStatus = typeof ctx?.status === 'number' ? ctx.status : undefined;
  let requestId =
    meta.requestId ||
    ctx?.headers?.get?.('x-request-id') ||
    ctx?.headers?.get?.('sb-request-id') ||
    undefined;

  let backendError: string | undefined;
  let backendCode: string | undefined;

  if (ctx) {
    let rawText: string | null = null;
    try {
      const readable = typeof ctx.clone === 'function' ? ctx.clone() : ctx;
      if (typeof readable.text === 'function') {
        rawText = await readable.text();
      } else if (typeof readable.json === 'function') {
        const jsonBody = await readable.json();
        rawText = jsonBody ? JSON.stringify(jsonBody) : null;
      }
    } catch {
      rawText = null;
    }

    if (rawText) {
      const trimmed = rawText.trim();
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed) as Record<string, unknown>;
          if (typeof parsed.error === 'string' && parsed.error.trim()) {
            backendError = parsed.error.trim();
          } else if (typeof parsed.message === 'string' && parsed.message.trim()) {
            backendError = parsed.message.trim();
          }
          if (typeof parsed.code === 'string' && parsed.code.trim()) {
            backendCode = parsed.code.trim();
          }
          if (typeof parsed.request_id === 'string' && parsed.request_id.trim()) {
            requestId = parsed.request_id.trim();
          }
        } catch {
          backendError = trimmed;
        }
      } else {
        backendError = trimmed;
      }
    }
  }

  const classified = classifySalonImageError({
    name,
    message: fallbackMsg,
    httpStatus,
    backendError,
    backendCode,
    requestId,
    imageType: meta.imageType
  });

  const dims =
    typeof meta.width === 'number' && typeof meta.height === 'number'
      ? `${meta.width}x${meta.height}`
      : undefined;

  logSafeDiagnostic({
    operation: `salon_image.${meta.action || 'unknown'}${meta.imageType ? `:${meta.imageType}` : ''}`,
    code: classified.code,
    httpStatus: classified.httpStatus,
    correlationId: classified.requestId,
    sanitizedMessage: [
      classified.rawBackendMessage || fallbackMsg,
      typeof meta.sizeBytes === 'number' ? `sizeBytes=${meta.sizeBytes}` : null,
      dims ? `dims=${dims}` : null
    ]
      .filter(Boolean)
      .join(' | ')
  });

  return classified;
}
