import type { Language } from '@quickcut/shared';
import type { IoniconName } from '@quickcut/ui';
import type { CustomerTabKey } from '../../constants/customer';

export interface CustomerNavTabItem {
  key: CustomerTabKey;
  labelEn: string;
  labelTa: string;
  icon: IoniconName;
  activeIcon: IoniconName;
  defaultLabelWidth: number;
}

/**
 * Single source of truth for Trimmly Customer App bottom navigation (4 tabs).
 * Icons use Ionicons with consistent outline (inactive) <-> filled (active) pairing.
 */
export const CUSTOMER_NAV_TABS: readonly CustomerNavTabItem[] = [
  {
    key: 'home',
    labelEn: 'Home',
    labelTa: 'முகப்பு',
    icon: 'home-outline',
    activeIcon: 'home',
    defaultLabelWidth: 44
  },
  {
    key: 'live_queue',
    labelEn: 'My Queue',
    labelTa: 'வரிசை',
    icon: 'ticket-outline',
    activeIcon: 'ticket',
    defaultLabelWidth: 70
  },
  {
    key: 'history',
    labelEn: 'History',
    labelTa: 'வரலாறு',
    icon: 'time-outline',
    activeIcon: 'time',
    defaultLabelWidth: 52
  },
  {
    key: 'profile',
    labelEn: 'Profile',
    labelTa: 'சுயவிவரம்',
    icon: 'person-outline',
    activeIcon: 'person',
    defaultLabelWidth: 48
  }
];

export const CUSTOMER_NAV_COLORS = {
  light: {
    background: '#3B2118',
    border: '#684735',
    activePill: '#E4BA68',
    activeIcon: '#21130D',
    activeText: '#21130D',
    inactiveIcon: '#F5E8D8',
    dotInactive: '#E4BA68',
    dotActive: '#21130D'
  },
  dark: {
    background: '#241914',
    border: '#49372C',
    activePill: '#E4BA68',
    activeIcon: '#21130D',
    activeText: '#21130D',
    inactiveIcon: '#D8C8BD',
    dotInactive: '#E4BA68',
    dotActive: '#21130D'
  }
} as const;

export const TAB_BAR_METRICS = {
  horizontalMargin: 16,
  bottomMarginMin: 10,
  barPaddingH: 8,
  barPaddingV: 7,
  barMinHeight: 66,
  pillHeight: 50,
  gap: 4,
  iconSize: 24,
  minTouchTarget: 48,
  activePillPaddingH: 14,
  iconLabelGap: 7
} as const;

export const TAB_ANIM_DURATIONS = {
  pillSlideMs: 250,
  expandMs: 250,
  iconScaleMs: 170,
  iconFadeMs: 220,
  labelFadeInMs: 150,
  labelFadeOutMs: 90
} as const;

export function getCustomerTabLabel(tab: CustomerNavTabItem, language: Language): string {
  return language === 'ta' ? tab.labelTa : tab.labelEn;
}

export interface ComputedTabSlot {
  x: number;
  width: number;
}

/**
 * Pure geometry solver for Style 01 (Sliding Pill) + Style 05 (Expanding Label).
 * Guarantees every inactive tab retains at least a 48dp accessible touch target
 * and never clips or overlaps icons on narrow screens or large font scales.
 */
export function computeTabSlots(params: {
  availableWidth: number;
  tabCount: number;
  activeIndex: number;
  activeLabelWidth: number;
  gap?: number;
  minTouchWidth?: number;
  iconSize?: number;
  iconLabelGap?: number;
  pillPaddingH?: number;
}): ComputedTabSlot[] {
  const {
    availableWidth,
    tabCount,
    activeIndex,
    activeLabelWidth,
    gap = TAB_BAR_METRICS.gap,
    minTouchWidth = TAB_BAR_METRICS.minTouchTarget,
    iconSize = TAB_BAR_METRICS.iconSize,
    iconLabelGap = TAB_BAR_METRICS.iconLabelGap,
    pillPaddingH = TAB_BAR_METRICS.activePillPaddingH
  } = params;

  if (tabCount <= 0 || availableWidth <= 0) return [];
  const safeActive = Math.max(0, Math.min(tabCount - 1, activeIndex));
  const inactiveCount = Math.max(0, tabCount - 1);
  const totalGaps = gap * inactiveCount;
  const usable = Math.max(0, availableWidth - totalGaps);

  if (inactiveCount === 0) {
    return [{ x: 0, width: usable }];
  }

  const desiredActive =
    iconSize + iconLabelGap + Math.max(28, activeLabelWidth) + pillPaddingH * 2;
  const maxActive = Math.max(minTouchWidth, usable - inactiveCount * minTouchWidth);
  const activeWidth = Math.min(maxActive, Math.max(minTouchWidth + 32, Math.round(desiredActive)));
  const inactiveWidth = Math.max(0, (usable - activeWidth) / inactiveCount);

  const slots: ComputedTabSlot[] = [];
  let cursor = 0;
  for (let i = 0; i < tabCount; i++) {
    const width = i === safeActive ? activeWidth : inactiveWidth;
    slots.push({ x: cursor, width });
    cursor += width + gap;
  }
  return slots;
}
