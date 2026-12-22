import { completeTicket, Method } from '../../../src/utils/finance';
import { trimlyAlert } from '@quickcut/ui';
import { queuePrice, Transaction } from '../../../src/utils/report';
import { useCallback, useRef, useState } from 'react';

import {
  Barber,
  QueueEntryWithDetails,
  sanitizeStaffRemovalError,
  Service,
  Shop,
  formatAppointmentActionError,
  getQueueEntryCustomerDisplayName
} from '@quickcut/shared';
import type { OwnerUser } from '../services/ownerAuthService';
import {
  cancelOwnerTicket,
  deleteShopService,
  provisionStaffAccount,
  ProvisionableStaffRole,
  releaseStaffFromShop,
  saveOwnerBarberSkillsAndProfile,
  saveShopService,
  startOwnerService,
  toggleBarberActiveStatus,
  toggleServiceActiveStatus,
  updateOwnerAppointmentStatus,
  verifyOwnerCheckIn
} from '../services/ownerOperationsService';
import type { IssuedStaffCredentials } from './useOwnerApp';
import type { StaffMemberWithProfile } from './useOwnerData';

interface UseOwnerOpsActionsOptions {
  ownerUser: OwnerUser | null;
  activeShop: Shop | null;
  editingService: Service | null;
  loadOwnerData: () => Promise<void>;
  setBarbers: React.Dispatch<React.SetStateAction<Barber[]>>;
  setStaffList: React.Dispatch<React.SetStateAction<StaffMemberWithProfile[]>>;
  setServices: React.Dispatch<React.SetStateAction<Service[]>>;
  setServiceModalVisible: (v: boolean) => void;
  setEditingService: (s: Service | null) => void;
  setStaffModalVisible: (v: boolean) => void;
  setIssuedCredentials: (c: IssuedStaffCredentials | null) => void;
}

export function useOwnerOpsActions({
  ownerUser,
  activeShop,
  editingService,
  loadOwnerData,
  setBarbers,
  setStaffList,
  setServices,
  setServiceModalVisible,
  setEditingService,
  setStaffModalVisible,
  setIssuedCredentials
}: UseOwnerOpsActionsOptions) {
  const [processingAppointmentId, setProcessingAppointmentId] = useState<string | null>(null);
  const processingApptRef = useRef<string | null>(null);

  const handleOwnerVerifyCheckIn = useCallback(
    async (entry: QueueEntryWithDetails) => {
      try {
        await verifyOwnerCheckIn(entry);
        trimlyAlert(
          'Arrival Verified',
          `Customer #${entry.queue_number} (${getQueueEntryCustomerDisplayName(
            entry,
            'Customer'
          )}) arrival has been verified in-store!`
        );
        await loadOwnerData();
      } catch (err: unknown) {
        trimlyAlert(
          'Verification Error',
          err instanceof Error ? err.message : 'Could not verify customer arrival.'
        );
      }
    },
    [loadOwnerData]
  );

  const handleOwnerStartService = useCallback(
    async (entry: QueueEntryWithDetails) => {
      try {
        await startOwnerService(entry);
        trimlyAlert(
          'Service Started',
          `Customer #${entry.queue_number} (${getQueueEntryCustomerDisplayName(
            entry,
            'Customer'
          )}) is now seated in the chair!`
        );
        await loadOwnerData();
      } catch (err: unknown) {
        trimlyAlert('Error', err instanceof Error ? err.message : 'Could not start service.');
      }
    },
    [loadOwnerData]
  );

  const handleOwnerCompleteService = useCallback(
    (entry: Transaction) => {
      const finish = async (method: Method, fee = false) => {
        try {
          await completeTicket(entry.id, method, fee);
          await loadOwnerData();
        } catch (err) {
          trimlyAlert(
            'Could not complete service',
            err instanceof Error ? err.message : 'Refresh and retry.'
          );
        }
      };
      const paid = (method: Method) => {
        if (entry.is_walkin && entry.fee_paise)
          trimlyAlert('Was the customer fee collected?', queuePrice(entry), [
            { text: 'Back', style: 'cancel' },
            { text: 'Service only', onPress: () => void finish(method) },
            { text: 'Total collected', onPress: () => void finish(method, true) }
          ]);
        else void finish(method);
      };
      trimlyAlert('Complete #' + entry.queue_number + '?', queuePrice(entry), [
        { text: 'Back', style: 'cancel' },
        { text: 'Unpaid', onPress: () => void finish('unpaid') },
        {
          text: 'Collected',
          onPress: () =>
            trimlyAlert('Payment method', queuePrice(entry), [
              { text: 'Back', style: 'cancel' },
              { text: 'Cash', onPress: () => paid('cash') },
              { text: 'UPI', onPress: () => paid('upi') }
            ])
        }
      ]);
    },
    [loadOwnerData]
  );
  const handleOwnerCancelTicket = useCallback(
    (entry: QueueEntryWithDetails) => {
      trimlyAlert(
        'Cancel Ticket',
        `Cancel ticket #${entry.queue_number} (${getQueueEntryCustomerDisplayName(entry, 'Customer')})?`,
        [
          { text: 'Back', style: 'cancel' },
          {
            text: 'Cancel Ticket',
            style: 'destructive',
            onPress: async () => {
              try {
                await cancelOwnerTicket(entry.id);
                await loadOwnerData();
              } catch (err: unknown) {
                trimlyAlert(
                  'Error',
                  err instanceof Error ? err.message : 'Could not cancel ticket.'
                );
              }
            }
          }
        ]
      );
    },
    [loadOwnerData]
  );

  const handleCreateStaffAccount = useCallback(
    async (values: {
      name: string;
      email: string;
      password: string;
      phone: string | null;
      role: ProvisionableStaffRole;
    }) => {
      if (!activeShop || !ownerUser) {
        return { ok: false, error: 'Please register or select a shop first.' };
      }
      try {
        await provisionStaffAccount(ownerUser.id, activeShop, values);
        setStaffModalVisible(false);
        setIssuedCredentials({
          name: values.name,
          email: values.email,
          password: values.password,
          role: values.role,
          shopName: activeShop.name
        });
        await loadOwnerData();
        return { ok: true };
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to create staff account.'
        };
      }
    },
    [activeShop, loadOwnerData, ownerUser, setIssuedCredentials, setStaffModalVisible]
  );

  const handleToggleBarberActive = useCallback(
    async (barber: Barber) => {
      try {
        const nextStatus = !barber.is_active;
        await toggleBarberActiveStatus(barber.id, nextStatus);
        setBarbers(prev =>
          prev.map(b => (b.id === barber.id ? { ...b, is_active: nextStatus } : b))
        );
      } catch (err: unknown) {
        trimlyAlert(
          'Error',
          err instanceof Error ? err.message : 'Could not update barber status.'
        );
      }
    },
    [setBarbers]
  );

  const handleLeaveBarber = useCallback(
    async (
      barber: Barber,
      linkedStaff?: StaffMemberWithProfile,
      reason?: string | null
    ): Promise<{ ok: boolean; message: string }> => {
      if (!activeShop) return { ok: false, message: 'No salon selected.' };
      try {
        const res = await releaseStaffFromShop({
          shopId: activeShop.id,
          barberId: barber.id,
          staffId: linkedStaff?.id ?? null,
          staffUserId: barber.user_id ?? linkedStaff?.user_id ?? null,
          reason: reason?.trim() || null
        });
        const nowIso = new Date().toISOString();
        setBarbers(prev =>
          prev.map(b =>
            b.id === barber.id || (barber.user_id && b.user_id === barber.user_id)
              ? {
                  ...b,
                  is_active: false,
                  membership_status: 'former',
                  removed_at: nowIso,
                  removal_reason: reason?.trim() || null
                }
              : b
          )
        );
        if (barber.user_id || linkedStaff?.id) {
          setStaffList(prev =>
            prev.filter(
              s =>
                s.id !== linkedStaff?.id &&
                (!barber.user_id || s.user_id !== barber.user_id)
            )
          );
        }
        return {
          ok: true,
          message: res.message || 'Staff member removed from your salon successfully.'
        };
      } catch (err: unknown) {
        return {
          ok: false,
          message: sanitizeStaffRemovalError(err)
        };
      }
    },
    [activeShop, setBarbers, setStaffList]
  );

  const handleSaveService = useCallback(
    async (values: {
      name: string;
      price: number;
      avg_minutes: number;
      service_audience?: 'men' | 'women' | 'all';
      category?: string | null;
      supports_live_queue?: boolean;
      supports_appointments?: boolean;
      required_resource?: string | null;
      is_active?: boolean;
    }) => {
      if (!activeShop) return { ok: false, error: 'No shop selected.' };
      try {
        const saved = await saveShopService(activeShop.id, editingService?.id ?? null, values);
        if (editingService) {
          setServices(prev => prev.map(s => (s.id === saved.id ? saved : s)));
        } else {
          setServices(prev => [...prev, saved]);
          trimlyAlert('Service Added', `"${values.name}" is now available in your shop.`);
        }
        setServiceModalVisible(false);
        setEditingService(null);
        return { ok: true };
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not save service.'
        };
      }
    },
    [activeShop, editingService, setEditingService, setServiceModalVisible, setServices]
  );

  const handleToggleServiceActive = useCallback(
    async (service: Service) => {
      try {
        const nextActive = !service.is_active;
        await toggleServiceActiveStatus(service.id, nextActive);
        setServices(prev =>
          prev.map(s => (s.id === service.id ? { ...s, is_active: nextActive } : s))
        );
      } catch (err: unknown) {
        trimlyAlert(
          'Error',
          err instanceof Error ? err.message : 'Could not update service status.'
        );
      }
    },
    [setServices]
  );

  const handleDeleteService = useCallback(
    (service: Service) => {
      trimlyAlert('Delete Service', `Delete "${service.name}" from your shop menu?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await deleteShopService(service.id);
              if (res.referenced) {
                trimlyAlert(
                  'Service Has History',
                  'This service is linked to past queue tickets and cannot be deleted. You can deactivate it instead so customers no longer see it.',
                  [
                    { text: 'OK', style: 'cancel' },
                    service.is_active
                      ? {
                          text: 'Deactivate',
                          onPress: () => void handleToggleServiceActive(service)
                        }
                      : { text: 'Already Inactive', style: 'cancel' }
                  ]
                );
                return;
              }
              setServices(prev => prev.filter(s => s.id !== service.id));
            } catch (err: unknown) {
              trimlyAlert(
                'Error',
                err instanceof Error ? err.message : 'Could not delete service.'
              );
            }
          }
        }
      ]);
    },
    [handleToggleServiceActive, setServices]
  );

  const handleUpdateAppointmentStatus = useCallback(
    async (
      appointmentId: string,
      nextStatus: 'confirmed' | 'checked_in' | 'in_service' | 'completed' | 'cancelled' | 'no_show'
    ) => {
      if (processingApptRef.current === appointmentId) return;
      const execute = async () => {
        processingApptRef.current = appointmentId;
        setProcessingAppointmentId(appointmentId);
        try {
          await updateOwnerAppointmentStatus(appointmentId, nextStatus);
          await loadOwnerData();
        } catch (err: unknown) {
          trimlyAlert('Appointment Update Failed', formatAppointmentActionError(err, nextStatus));
        } finally {
          processingApptRef.current = null;
          setProcessingAppointmentId(null);
        }
      };

      if (nextStatus === 'no_show') {
        trimlyAlert('Mark No Show?', 'Mark this overdue or missed appointment as No Show?', [
          { text: 'Keep', style: 'cancel' },
          { text: 'Mark No Show', style: 'destructive', onPress: () => void execute() }
        ]);
        return;
      }

      await execute();
    },
    [loadOwnerData]
  );

  const handleSaveBarberSkills = useCallback(
    async (
      barber: Barber,
      payload: {
        gender: 'male' | 'female' | 'non_binary' | 'prefer_not_to_say' | null;
        specialization: string | null;
        serviceIds: string[];
      }
    ) => {
      if (!activeShop) return { ok: false, error: 'No shop selected.' };
      try {
        await saveOwnerBarberSkillsAndProfile(activeShop.id, barber.id, payload);
        await loadOwnerData();
        return { ok: true };
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not save stylist skills.'
        };
      }
    },
    [activeShop, loadOwnerData]
  );

  return {
    processingAppointmentId,
    handleOwnerVerifyCheckIn,
    handleOwnerStartService,
    handleOwnerCompleteService,
    handleOwnerCancelTicket,
    handleCreateStaffAccount,
    handleToggleBarberActive,
    handleLeaveBarber,
    handleSaveService,
    handleToggleServiceActive,
    handleDeleteService,
    handleUpdateAppointmentStatus,
    handleSaveBarberSkills
  };
}
