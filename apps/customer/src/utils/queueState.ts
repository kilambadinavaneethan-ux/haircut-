export interface QueueSnapshot {
  queueLength: number | null;
  estimatedWaitMinutes: number;
  syncedAt: number | null;
  stale: boolean;
}
export function queueSnapshot(
  metric?: { count: number; totalWait: number },
  previous?: QueueSnapshot,
  now = Date.now()
): QueueSnapshot {
  if (
    metric &&
    Number.isSafeInteger(metric.count) &&
    metric.count >= 0 &&
    Number.isFinite(metric.totalWait) &&
    metric.totalWait >= -1
  ) {
    return {
      queueLength: metric.count,
      estimatedWaitMinutes: metric.totalWait,
      syncedAt: now,
      stale: false
    };
  }
  return {
    queueLength: previous?.queueLength ?? null,
    estimatedWaitMinutes: previous?.estimatedWaitMinutes ?? -1,
    syncedAt: previous?.syncedAt ?? null,
    stale: true
  };
}
export function retryDelay(failures: number) {
  return Math.min(60000, 2000 * 2 ** Math.min(failures, 5));
}
export function checkoutUrl(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^https:\/\/(?:rzp\.io|rzp\.to|razorpay\.com|pages\.razorpay\.com)\/[^\s]+$/i.test(value)
  )
    throw new Error('Invalid checkout link. Check History before retrying.');
  return value;
}
