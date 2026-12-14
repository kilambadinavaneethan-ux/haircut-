import { ownerRpc, completeTicket } from '../utils/finance';
import { queuePrice, Transaction } from '../utils/report';
import { addShopWalkinCustomer, callSupabaseRpc, getSupabaseClient } from '@quickcut/shared';

export async function updateWebAppointmentStatus(
  appointmentId: string,
  nextStatus: 'confirmed' | 'checked_in' | 'in_service' | 'completed' | 'cancelled'
): Promise<void> {
  const { error } = await callSupabaseRpc('owner_update_appointment_status', {
    p_appointment_id: appointmentId,
    p_next_status: nextStatus,
    p_barber_id: null
  });
  if (error) {
    const msg =
      typeof error === 'object' && error && 'message' in error
        ? String((error as { message?: string }).message)
        : 'Could not update appointment.';
    throw new Error(msg);
  }
}

export type QueueStatusUpdate = 'in_service' | 'completed' | 'no_show' | 'cancelled';

export async function updateQueueEntryStatus(
  entry: Transaction,
  newStatus: QueueStatusUpdate
): Promise<boolean> {
  const entryId = entry.id;
  if (newStatus === 'in_service') {
    await ownerRpc('start_service_atomic', { p_entry_id: entryId, p_barber_id: entry.barber_id });
    return true;
  }
  if (newStatus === 'completed') {
    const method = window
      .prompt(queuePrice(entry) + ' — Enter cash, upi or unpaid')
      ?.trim()
      .toLowerCase();
    if (!method) return false;
    if (method !== 'cash' && method !== 'upi' && method !== 'unpaid')
      throw Error('Enter cash, upi or unpaid.');
    const fee =
      method !== 'unpaid' &&
      entry.is_walkin &&
      !!entry.fee_paise &&
      window.confirm('Did you collect the customer fee as well?');
    if (
      !window.confirm(
        'Complete #' +
          entry.queue_number +
          ' · ' +
          method +
          (fee ? ' with fee' : ' without fee') +
          '?'
      )
    )
      return false;
    await completeTicket(entryId, method, fee);
    return true;
  }
  const supabase = getSupabaseClient();
  const updatePayload = { status: newStatus };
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
  return true;
}

export async function addOwnerWebWalkin(
  shopId: string,
  submission: {
    guestName: string;
    serviceId: string;
    serviceIds?: string[];
    customerId?: string | null;
  }
): Promise<void> {
  await addShopWalkinCustomer({
    shopId,
    serviceId: submission.serviceId,
    serviceIds: submission.serviceIds,
    guestName: submission.guestName,
    customerId: submission.customerId || null
  });
}
