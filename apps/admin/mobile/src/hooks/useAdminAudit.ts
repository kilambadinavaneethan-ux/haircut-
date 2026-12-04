import { useCallback, useRef, useState } from 'react';
import { AuditLog } from '@quickcut/shared';
import { AdminUser, AuditDateRange, PAGE_SIZE } from '../constants/admin';
import { fetchAuditLogsPage } from '../services/adminOpsService';

export function useAdminAudit(adminUser: AdminUser | null, onError: (msg: string | null) => void) {
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditHasMore, setAuditHasMore] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [loadingMoreAudit, setLoadingMoreAudit] = useState(false);
  const offsetRef = useRef(0);

  const resetAudit = useCallback(() => {
    setAuditLogs([]);
    setAuditHasMore(false);
    offsetRef.current = 0;
  }, []);

  const loadAuditLogsPage = useCallback(
    async (opts: { actionFilter: string; dateRange: AuditDateRange; reset: boolean }) => {
      if (!adminUser) return;
      const nextOffset = opts.reset ? 0 : offsetRef.current;

      if (opts.reset) {
        setLoadingAudit(true);
      } else {
        setLoadingMoreAudit(true);
      }
      onError(null);

      try {
        const rows = await fetchAuditLogsPage({
          actionFilter: opts.actionFilter,
          dateRange: opts.dateRange,
          offset: nextOffset
        });

        if (opts.reset) {
          setAuditLogs(rows);
          offsetRef.current = rows.length;
        } else {
          setAuditLogs(prev => {
            const seen = new Set(prev.map(item => item.id));
            return [...prev, ...rows.filter(r => !seen.has(r.id))];
          });
          offsetRef.current = nextOffset + rows.length;
        }
        setAuditHasMore(rows.length === PAGE_SIZE);
      } catch (err: unknown) {
        onError(err instanceof Error ? err.message : 'Could not load audit logs.');
      } finally {
        setLoadingAudit(false);
        setLoadingMoreAudit(false);
      }
    },
    [adminUser, onError]
  );

  return {
    auditLogs,
    auditHasMore,
    loadingAudit,
    loadingMoreAudit,
    loadAuditLogsPage,
    resetAudit
  };
}
