import { Platform } from 'react-native';
import {
  BoundedErrorQueue,
  buildErrorFingerprint,
  classifyErrorSeverity,
  getSupabaseClient,
  type MonitoredAppName,
  redactSensitiveData
} from '@quickcut/shared';

const queues = new Map<MonitoredAppName, BoundedErrorQueue>();

function getQueue(appName: MonitoredAppName): BoundedErrorQueue {
  let q = queues.get(appName);
  if (!q) {
    q = new BoundedErrorQueue(50);
    queues.set(appName, q);
  }
  return q;
}

/**
 * Lightweight batched client error reporter shared across all four Trimmly apps.
 * Never throws, redacts sensitive data, and guards against reporting loops.
 */
export function reportTrimlyAppError(
  appName: MonitoredAppName,
  moduleName: string,
  error: unknown,
  context?: { screenName?: string; operationName?: string; errorCategory?: string; stack?: string }
): void {
  try {
    const rawMsg =
      error instanceof Error
        ? error.message
        : typeof error === 'object' && error !== null && 'message' in error
          ? String((error as { message?: unknown }).message ?? 'Unexpected error')
          : String(error ?? 'Unexpected error');
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : undefined;
    const sanitizedMsg = redactSensitiveData(rawMsg);
    const fingerprint = buildErrorFingerprint(appName, moduleName, code, sanitizedMsg);
    const severity = classifyErrorSeverity(moduleName, sanitizedMsg, code);

    const q = getQueue(appName);
    const accepted = q.enqueue({
      fingerprint,
      app_name: appName,
      module_name: moduleName,
      screen_name: context?.screenName,
      operation_name: context?.operationName,
      error_category: context?.errorCategory || 'react_boundary',
      sanitized_message: sanitizedMsg,
      sanitized_code: code || undefined,
      sanitized_stack: context?.stack
        ? redactSensitiveData(context.stack)
        : error instanceof Error && error.stack
          ? redactSensitiveData(error.stack)
          : undefined,
      os_version: `${Platform.OS} ${String(Platform.Version)}`,
      severity
    });
    if (!accepted) return;

    void q.flush(async batch => {
      try {
        const { error: rpcErr } = await (
          getSupabaseClient() as unknown as {
            rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
          }
        ).rpc('report_client_system_error', { p_events: batch });
        return !rpcErr;
      } catch {
        return false;
      }
    });
  } catch {
    // Monitoring must never break normal app execution
  }
}
