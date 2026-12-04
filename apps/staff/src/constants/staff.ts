import type { FloatingTabItem } from '@quickcut/ui';

export type StaffTabKey = 'home' | 'profile';

export const STAFF_TABS: readonly FloatingTabItem<StaffTabKey>[] = [
  {
    key: 'home',
    label: 'Station',
    icon: 'cut-outline',
    activeIcon: 'cut'
  },
  {
    key: 'profile',
    label: 'Profile',
    icon: 'person-outline',
    activeIcon: 'person'
  }
];
