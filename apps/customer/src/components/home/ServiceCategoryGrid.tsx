import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { useResponsiveLayout, AppText, useTheme } from '@quickcut/ui';
import {
  customerHomeT,
  HOME_SERVICE_CATEGORIES,
  type HomeServiceCategoryItem,
  TRIMLY_COLORS
} from '../../constants/homeRedesign';
import type { ShopWithQueueInfo } from '../../utils/geo';

interface ServiceCategoryGridProps {
  shops: readonly ShopWithQueueInfo[];
  selectedCategoryId: string | null;
  language?: Language;
  onSelectCategory: (category: HomeServiceCategoryItem) => void;
}

export function ServiceCategoryGrid({
  shops,
  selectedCategoryId,
  language = 'en',
  onSelectCategory
}: ServiceCategoryGridProps) {
  const theme = useTheme();
  const { columns, tablet, gutter } = useResponsiveLayout();
  const count = columns(language === 'ta' ? 94 : 76, 6, tablet ? 6 : 4);
  const itemWidthPct = (100 / count + '%') as `${number}%`;

  // Show categories that match real salon services when catalog is loaded;
  // always keep Haircut, Beard, Hair Styling, Facial, and More visible as core anchors.
  const allServiceNames = shops.flatMap(s => s.serviceNames ?? []).map(n => n.toLowerCase());
  const visibleCategories = HOME_SERVICE_CATEGORIES.filter(cat => {
    if (cat.id === 'more' || allServiceNames.length === 0) return true;
    const hasRealMatch = cat.keywords.some(kw => allServiceNames.some(svc => svc.includes(kw)));
    return (
      hasRealMatch ||
      cat.id === 'haircut' ||
      cat.id === 'beard' ||
      cat.id === 'styling' ||
      cat.id === 'facial'
    );
  });

  if (visibleCategories.length === 0) return null;

  return (
    <View style={[styles.section, { paddingHorizontal: gutter }]}>
      <View style={styles.headerRow}>
        <AppText variant="subheading" weight="800" style={{ color: theme.colors.text }}>
          {customerHomeT('service_categories', language)}
        </AppText>
        {selectedCategoryId ? (
          <TouchableOpacity
            onPress={() => {
              const moreCat = HOME_SERVICE_CATEGORIES.find(c => c.id === 'more');
              if (moreCat) onSelectCategory(moreCat);
            }}
            hitSlop={8}
          >
            <AppText variant="caption" weight="700" style={{ color: theme.colors.ink }}>
              {language === 'ta' ? 'அனைத்தும்' : 'Show All'}
            </AppText>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.grid}>
        {visibleCategories.map(cat => {
          const isSelected = selectedCategoryId === cat.id;
          return (
            <TouchableOpacity
              key={cat.id}
              style={[styles.item, { width: itemWidthPct }]}
              onPress={() => onSelectCategory(cat)}
              activeOpacity={0.82}
            >
              <View
                style={[
                  styles.iconBox,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border
                  },
                  isSelected
                    ? [
                        styles.iconBoxActive,
                        theme.mode === 'dark'
                          ? { backgroundColor: '#332721', borderColor: '#E4BA68' }
                          : null
                      ]
                    : null
                ]}
              >
                <Ionicons
                  name={cat.icon}
                  size={22}
                  color={isSelected ? '#E4BA68' : theme.mode === 'dark' ? '#E4BA68' : TRIMLY_COLORS.darkBrown}
                />
              </View>
              <AppText
                variant="micro"
                weight={isSelected ? '800' : '600'}
                align="center"

                style={{ color: isSelected ? theme.colors.ink : theme.colors.text }}
              >
                {language === 'ta' ? cat.labelTa : cat.labelEn}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: 16,
    gap: 12
  },
  headerRow: {
    flexWrap: 'wrap',
    gap: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 12
  },
  item: { paddingHorizontal: 3, alignItems: 'center', gap: 6 },
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: TRIMLY_COLORS.white,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  iconBoxActive: {
    backgroundColor: TRIMLY_COLORS.darkBrown,
    borderColor: TRIMLY_COLORS.gold
  }
});
