import type { ComponentProps } from 'react';
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';

export type FloatingMenuIconName = ComponentProps<typeof Ionicons>['name'];

export const FLOATING_MENU_COLORS = {
  panelBg: '#3B2118',
  panelDeep: '#321A14',
  gold: '#E4BA68',
  goldLight: '#F3D79A',
  goldBorder: 'rgba(228, 186, 104, 0.34)',
  divider: 'rgba(228, 186, 104, 0.18)',
  cream: '#FAF7F2',
  white: '#FFFFFF',
  mutedText: '#D8C7B6',
  activeText: '#2A1610',
  backdrop: 'rgba(18, 9, 6, 0.58)'
} as const;

export const FLOATING_MENU_LAYOUT = {
  widthFraction: 0.8,
  maxWidth: 360,
  outerMargin: 14,
  borderRadius: 28,
  hamburgerSize: 48
} as const;

export const FLOATING_MENU_TIMINGS = {
  openMs: 340,
  closeMs: 240,
  backdropFadeMs: 220,
  itemStaggerMs: 24
} as const;

export type FloatingMenuItemKey =
  | 'bookings'
  | 'live_queue'
  | 'favourites'
  | 'notifications'
  | 'wallet'
  | 'rewards'
  | 'refer'
  | 'transactions'
  | 'appearance'
  | 'privacy'
  | 'support'
  | 'about';

export interface FloatingMenuItemConfig {
  key: FloatingMenuItemKey;
  labelEn: string;
  labelTa: string;
  icon: FloatingMenuIconName;
  activeIcon: FloatingMenuIconName;
}

export interface FloatingMenuSectionConfig {
  id: 'activity' | 'wallet' | 'preferences';
  titleEn: string;
  titleTa: string;
  items: readonly FloatingMenuItemConfig[];
}

export const FLOATING_MENU_SECTIONS: readonly FloatingMenuSectionConfig[] = [
  {
    id: 'activity',
    titleEn: 'MY ACTIVITY',
    titleTa: 'என் செயல்பாடுகள்',
    items: [
      {
        key: 'bookings',
        labelEn: 'My Bookings',
        labelTa: 'என் முன்பதிவுகள்',
        icon: 'calendar-outline',
        activeIcon: 'calendar'
      },
      {
        key: 'live_queue',
        labelEn: 'Live Queue',
        labelTa: 'நேரடி வரிசை',
        icon: 'time-outline',
        activeIcon: 'time'
      },
      {
        key: 'favourites',
        labelEn: 'Favourite Salons',
        labelTa: 'விருப்பமான சலூன்கள்',
        icon: 'heart-outline',
        activeIcon: 'heart'
      },
      {
        key: 'notifications',
        labelEn: 'Notifications',
        labelTa: 'அறிவிப்புகள்',
        icon: 'notifications-outline',
        activeIcon: 'notifications'
      }
    ]
  },
  {
    id: 'wallet',
    titleEn: 'WALLET & REWARDS',
    titleTa: 'பணப்பை & வெகுமதிகள்',
    items: [
      {
        key: 'wallet',
        labelEn: 'My Wallet',
        labelTa: 'என் பணப்பை',
        icon: 'wallet-outline',
        activeIcon: 'wallet'
      },
      {
        key: 'rewards',
        labelEn: 'Rewards & Offers',
        labelTa: 'வெகுமதிகள் & சலுகைகள்',
        icon: 'sparkles-outline',
        activeIcon: 'sparkles'
      },
      {
        key: 'refer',
        labelEn: 'Refer & Earn',
        labelTa: 'பரிந்துரை & சம்பாதி',
        icon: 'gift-outline',
        activeIcon: 'gift'
      },
      {
        key: 'transactions',
        labelEn: 'Transaction History',
        labelTa: 'பரிவர்த்தனை வரலாறு',
        icon: 'receipt-outline',
        activeIcon: 'receipt'
      }
    ]
  },
  {
    id: 'preferences',
    titleEn: 'PREFERENCES',
    titleTa: 'விருப்பங்கள்',
    items: [
      {
        key: 'appearance',
        labelEn: 'Appearance & Motion',
        labelTa: 'Appearance & Motion',
        icon: 'color-wand-outline',
        activeIcon: 'color-wand'
      },
      {
        key: 'privacy',
        labelEn: 'Privacy & Security',
        labelTa: 'Privacy & Security',
        icon: 'shield-checkmark-outline',
        activeIcon: 'shield-checkmark'
      },
      {
        key: 'support',
        labelEn: 'Help & Support',
        labelTa: 'Help & Support',
        icon: 'help-circle-outline',
        activeIcon: 'help-circle'
      },
      {
        key: 'about',
        labelEn: 'About Trimmly',
        labelTa: 'About Trimmly',
        icon: 'information-circle-outline',
        activeIcon: 'information-circle'
      }
    ]
  }
] as const;

export function getFloatingMenuWidth(screenWidth: number): number {
  const target = Math.round(screenWidth * FLOATING_MENU_LAYOUT.widthFraction);
  const maxAllowed = Math.max(240, screenWidth - FLOATING_MENU_LAYOUT.outerMargin * 2);
  return Math.min(FLOATING_MENU_LAYOUT.maxWidth, target, maxAllowed);
}

export function getMenuLabel(item: { labelEn: string; labelTa: string }, lang: Language): string {
  return lang === 'ta' ? item.labelTa : item.labelEn;
}

export function getSectionTitle(
  section: { titleEn: string; titleTa: string },
  lang: Language
): string {
  return lang === 'ta' ? section.titleTa : section.titleEn;
}
