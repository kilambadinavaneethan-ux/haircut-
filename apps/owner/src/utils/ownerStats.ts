import { ShopStaff } from '@quickcut/shared';

export type OwnerTabKey = 'overview' | 'queue' | 'wallet' | 'services' | 'staff' | 'settings';

export type QueueFilterKey = 'all' | 'waiting' | 'in_service';

export type StaffRoleOption = 'barber' | 'senior_barber' | 'manager' | 'receptionist';

export type OwnerStaffMember = ShopStaff & {
  profile?: { full_name: string; phone: string } | null;
};

export interface IssuedStaffCredentials {
  name: string;
  email: string;
  password: string;
  role: string;
}

export interface OwnerToastMessage {
  type: 'success' | 'error';
  text: string;
}

export { calculateReport as calculateOwnerWebStatistics } from './report';
export type OwnerWebStatistics = ReturnType<typeof import('./report').calculateReport>;
export function formatSwitchCodeDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}
