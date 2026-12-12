import { addShopWalkinCustomer, getSupabaseClient } from '@quickcut/shared';

export type QueueStatusUpdate = 'in_service' | 'completed' | 'no_show' | 'cancelled';

export async function updateQueueEntryStatus(
  entryId: string,
  newStatus: QueueStatusUpdate
): Promise<void> {
  const supabase = getSupabaseClient();
  const updatePayload: Record<string, string> = { status: newStatus };

  if (newStatus === 'in_service') {
    updatePayload.service_started_at = new Date().toISOString();
  } else if (newStatus === 'completed') {
    updatePayload.completed_at = new Date().toISOString();
  }

  const { error } = await (
    supabase.from('queue_entries') as unknown as {
      update: (payload: Record<string, string>) => {
        eq: (col: string, val: string) => Promise<{ error: Error | null }>;
      };
    }
  )
    .update(updatePayload)
    .eq('id', entryId);

  if (error) throw error;
}

export async function addOwnerWebWalkin(
  shopId: string,
  submission: { guestName: string; serviceId: string; customerId?: string | null }
): Promise<void> {
  await addShopWalkinCustomer({
    shopId,
    serviceId: submission.serviceId,
    guestName: submission.guestName,
    customerId: submission.customerId || null
  });
}
