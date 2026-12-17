import type { FloatingTabItem } from '@quickcut/ui';

export type StaffTabKey = 'home' | 'performance' | 'profile';

export const STAFF_TABS: readonly FloatingTabItem<StaffTabKey>[] = [
  {
    key: 'home',
    label: 'Home',
    icon: 'cut-outline',
    activeIcon: 'cut'
  },
  {
    key: 'performance',
    label: 'My Performance',
    icon: 'analytics-outline',
    activeIcon: 'analytics'
  },
  {
    key: 'profile',
    label: 'Profile',
    icon: 'person-outline',
    activeIcon: 'person'
  }
];
