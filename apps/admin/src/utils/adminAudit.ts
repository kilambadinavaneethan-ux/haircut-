import { getSupabaseClient } from '@quickcut/shared';

interface AuditTableOps {
  insert: (row: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
}

export async function logAdminAction(
  adminId: string,
  action: string,
  entityType: string,
  entityId: string | null,
  payload: Record<string, unknown>
): Promise<void> {
  const supabase = getSupabaseClient();
  try {
    const entry = {
      user_id: adminId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      payload,
      ip_address: 'admin-console',
      created_at: new Date().toISOString()
    };
    const auditTable = supabase.from('audit_logs') as unknown as AuditTableOps;
    const { error } = await auditTable.insert(entry);
    if (error) {
      console.error(
        `[Admin Audit Error] Failed to persist audit log for ${action}:`,
        error.message || error
      );
      throw new Error(`Audit log persistence failed: ${error.message || 'Database error'}`);
    }
    console.info(`[Admin Audit] ${action} on ${entityType}:${entityId}`, payload);
  } catch (err) {
    console.warn('[Admin Audit Warning] Failed to persist audit log:', err);
    throw err;
  }
}
