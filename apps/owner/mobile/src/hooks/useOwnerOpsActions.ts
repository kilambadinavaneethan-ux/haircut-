import { completeTicket, Method } from '../../../src/utils/finance';
import { queuePrice, Transaction } from '../../../src/utils/report';
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import {
  Barber,
  QueueEntryWithDetails,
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
        Alert.alert(
          'Arrival Verified',
          `Customer #${entry.queue_number} (${getQueueEntryCustomerDisplayName(
            entry,
            'Customer'
          )}) arrival has been verified in-store!`
        );
        await loadOwnerData();
      } catch (err: unknown) {
        Alert.alert(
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
        Alert.alert(
          'Service Started',
          `Customer #${entry.queue_number} (${getQueueEntryCustomerDisplayName(
            entry,
            'Customer'
          )}) is now seated in the chair!`
        );
        await loadOwnerData();
      } catch (err: unknown) {
        Alert.alert('Error', err instanceof Error ? err.message : 'Could not start service.');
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
          Alert.alert(
            'Could not complete service',
            err instanceof Error ? err.message : 'Refresh and retry.'
          );
        }
      };
      const paid = (method: Method) => {
        if (entry.is_walkin && entry.fee_paise)
          Alert.alert('Was the customer fee collected?', queuePrice(entry), [
            { text: 'Back', style: 'cancel' },
            { text: 'Service only', onPress: () => void finish(method) },
            { text: 'Total collected', onPress: () => void finish(method, true) }
          ]);
        else void finish(method);
      };
      Alert.alert('Complete #' + entry.queue_number + '?', queuePrice(entry), [
        { text: 'Back', style: 'cancel' },
        { text: 'Unpaid', onPress: () => void finish('unpaid') },
        {
          text: 'Collected',
          onPress: () =>
            Alert.alert('Payment method', queuePrice(entry), [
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
      Alert.alert(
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
                Alert.alert(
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
        Alert.alert(
          'Error',
          err instanceof Error ? err.message : 'Could not update barber status.'
        );
      }
    },
    [setBarbers]
  );

  const handleLeaveBarber = useCallback(
    (barber: Barber, linkedStaff?: StaffMemberWithProfile) => {
      if (!activeShop) return;
      Alert.alert(
        'Leave Owner Shop',
        `Remove "${barber.name}" from ${activeShop.name}? Their staff account will NOT be deleted — they will simply leave this shop and can join another shop.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Leave Shop',
            style: 'destructive',
            onPress: async () => {
              try {
                await releaseStaffFromShop({
                  shopId: activeShop.id,
                  barberId: barber.id,
                  staffId: linkedStaff?.id ?? null,
                  staffUserId: barber.user_id ?? linkedStaff?.user_id ?? null
                });
                setBarbers(prev =>
                  prev.filter(
                    b => b.id !== barber.id && (!barber.user_id || b.user_id !== barber.user_id)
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
                Alert.alert(
                  'Left Shop',
                  `"${barber.name}" has left ${activeShop.name}. Their staff account remains active.`
                );
              } catch (err: unknown) {
                Alert.alert(
                  'Error',
                  err instanceof Error ? err.message : 'Could not complete leave shop action.'
                );
              }
            }
          }
        ]
      );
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
          Alert.alert('Service Added', `"${values.name}" is now available in your shop.`);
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
        Alert.alert(
          'Error',
          err instanceof Error ? err.message : 'Could not update service status.'
        );
      }
    },
    [setServices]
  );

  const handleDeleteService = useCallback(
    (service: Service) => {
      Alert.alert('Delete Service', `Delete "${service.name}" from your shop menu?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await deleteShopService(service.id);
              if (res.referenced) {
                Alert.alert(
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
              Alert.alert(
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
          Alert.alert('Appointment Update Failed', formatAppointmentActionError(err, nextStatus));
        } finally {
          processingApptRef.current = null;
          setProcessingAppointmentId(null);
        }
      };

      if (nextStatus === 'no_show') {
        Alert.alert('Mark No Show?', 'Mark this overdue or missed appointment as No Show?', [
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
