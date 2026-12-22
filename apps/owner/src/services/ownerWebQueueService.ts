import { ownerRpc, completeTicket } from '../utils/finance';
import { queuePrice, Transaction } from '../utils/report';
import { showTrimlyWebConfirm, showTrimlyWebPrompt } from '../utils/webDialog';
import {
  addShopWalkinCustomer,
  callSupabaseRpc,
  formatAppointmentActionError,
  getSupabaseClient
} from '@quickcut/shared';

export async function updateWebAppointmentStatus(
  appointmentId: string,
  nextStatus: 'confirmed' | 'checked_in' | 'in_service' | 'completed' | 'cancelled' | 'no_show'
): Promise<void> {
  const { error } = await callSupabaseRpc('owner_update_appointment_status', {
    p_appointment_id: appointmentId,
    p_next_status: nextStatus,
    p_barber_id: null
  });
  if (error) {
    throw new Error(formatAppointmentActionError(error, nextStatus));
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
    const rawMethod = await showTrimlyWebPrompt(
      'Complete Service',
      queuePrice(entry) + ' — Enter cash, upi or unpaid',
      'cash | upi | unpaid'
    );
    const method = rawMethod?.trim().toLowerCase();
    if (!method) return false;
    if (method !== 'cash' && method !== 'upi' && method !== 'unpaid')
      throw Error('Enter cash, upi or unpaid.');
    const fee =
      method !== 'unpaid' &&
      entry.is_walkin &&
      !!entry.fee_paise &&
      (await showTrimlyWebConfirm(
        'Customer Fee Collected?',
        'Did you collect the customer convenience fee as well?',
        { confirmLabel: 'Yes, Collected', cancelLabel: 'No' }
      ));
    const confirmed = await showTrimlyWebConfirm(
      'Confirm Completion',
      'Complete #' +
        entry.queue_number +
        ' · ' +
        method +
        (fee ? ' with fee' : ' without fee') +
        '?',
      { confirmLabel: 'Complete' }
    );
    if (!confirmed) return false;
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
