import type { FloatingTabItem } from '@quickcut/ui';

export type OwnerTabKey = 'home' | 'queue' | 'staff' | 'services' | 'profile';

export const OWNER_TABS: readonly FloatingTabItem<OwnerTabKey>[] = [
  {
    key: 'home',
    label: 'Home',
    icon: 'home-outline',
    activeIcon: 'home'
  },
  {
    key: 'queue',
    label: 'Queue',
    icon: 'list-outline',
    activeIcon: 'list'
  },
  {
    key: 'staff',
    label: 'Staff',
    icon: 'people-outline',
    activeIcon: 'people'
  },
  {
    key: 'services',
    label: 'Services',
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
