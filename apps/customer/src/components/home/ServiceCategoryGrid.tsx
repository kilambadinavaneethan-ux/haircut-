import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { useResponsiveLayout, AppText, useTheme, ModalSheet } from '@quickcut/ui';
import {
  HOME_SERVICE_CATEGORIES,
  TRIMLY_COLORS,
  type HomeServiceCategoryItem
} from '../../constants/homeRedesign';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { photos, servicePhoto } from '../Editorial';
import { TrimlyLogo } from '../Brand';

interface ServiceCategoryGridProps {
  shops: readonly ShopWithQueueInfo[];
  selectedCategoryId: string | null;
  language?: Language;
  motionActive?: boolean;
  onPickerVisibilityChange?: (open: boolean) => void;
  onSelectCategory: (category: HomeServiceCategoryItem) => void;
}

const categories: readonly HomeServiceCategoryItem[] = [
  {
    id: 'for-you',
    labelEn: 'For You',
    labelTa: 'உங்களுக்காக',
    icon: 'sparkles-outline',
    keywords: []
  },
  ...HOME_SERVICE_CATEGORIES
];
const tiles: Record<string, number> = {
  haircut: photos.crop,
  beard: photos.beard,
  styling: photos.layer,
  facial: photos.facial,
  colour: photos.colour,
  spa: photos.spa,
  makeup: photos.bridal,
  bridal: photos.braid,
  more: photos.tools
};

export function matchesCategory(shop: ShopWithQueueInfo, category: HomeServiceCategoryItem) {
  if (category.id === 'for-you') return true;
  return (
    shop.serviceNames?.some(name => {
      const normalized = name.trim().toLowerCase();
      return category.id.startsWith('service:')
        ? normalized === category.keywords[0]
        : category.keywords.some(keyword => normalized.includes(keyword));
    }) ?? false
  );
}

const gap = 6;
const underlineWidth = 34;

export function ServiceCategoryGrid({
  shops,
  selectedCategoryId,
  language = 'en',
  motionActive = false,
  onPickerVisibilityChange,
  onSelectCategory
}: ServiceCategoryGridProps) {
  const theme = useTheme();
  const { gutter, usableWidth, fontScale, compact, tablet } = useResponsiveLayout();
  const ta = language === 'ta';
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    onPickerVisibilityChange?.(true);
    return () => onPickerVisibilityChange?.(false);
  }, [open, onPickerVisibilityChange]);
  const [limit, setLimit] = useState(24);
  const catalog = useMemo(() => {
    if (!open) return [];
    const names = new Map<string, string>();
    shops.forEach(s =>
      s.serviceNames?.forEach(name => {
        const key = name.trim().toLowerCase();
        if (key && !names.has(key)) names.set(key, name.trim());
      })
    );
    return Array.from(names.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [shops, open]);
  const diameter = tablet ? 68 : compact ? 54 : 60;

  const itemWidth = Math.max(diameter + 10, Math.ceil((ta ? 99 : 77) * Math.max(1, fontScale)));
  const [width, setWidth] = useState(usableWidth);
  const selectedId = selectedCategoryId?.startsWith('service:')
    ? 'more'
    : (selectedCategoryId ?? 'for-you');
  const index = Math.max(
    0,
    categories.findIndex(c => c.id === selectedId)
  );
  const stride = itemWidth + gap;
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const x = useRef(new Animated.Value(index * stride)).current;
  const previousIndex = useRef(index);
  useEffect(() => {
    const changed = previousIndex.current !== index;
    previousIndex.current = index;
    const center = gutter + index * stride + itemWidth / 2;
    const maxOffset = Math.max(0, gutter * 2 + categories.length * stride - gap - width);
    const offset = Math.min(maxOffset, Math.max(0, center - width / 2));
    scroll.current?.scrollTo({ x: offset, animated: motionActive && changed });
    if (!motionActive || !changed) {
      x.setValue(index * stride);
      return;
    }
    const animation = Animated.timing(x, {
      toValue: index * stride,
      duration: 220,
      isInteraction: false,
      useNativeDriver: true
    });
    animation.start();
    return () => animation.stop();
  }, [index, stride, width, itemWidth, gutter, x, motionActive]);

  const dark = theme.mode === 'dark';
  const ink = dark ? TRIMLY_COLORS.gold : TRIMLY_COLORS.darkBrown;
  return (
    <View>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onLayout={e => {
          if (e.nativeEvent.layout.width > 0) setWidth(e.nativeEvent.layout.width);
        }}
        contentContainerStyle={{ paddingHorizontal: gutter }}
      >
        <View style={styles.strip}>
          {categories.map((cat, i) => {
            const selected = i === index;
            const label = ta ? cat.labelTa : cat.labelEn;
            const more = cat.id === 'more';
            const first = i === 0;
            return (
              <Pressable
                key={cat.id}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                onPress={() => {
                  if (more) {
                    setLimit(24);
                    setOpen(true);
                  } else onSelectCategory(cat);
                }}
                style={({ pressed }) => [
                  styles.item,
                  {
                    width: itemWidth,
                    opacity: pressed ? 0.78 : 1,
                    transform: [{ scale: pressed && motionActive ? 0.97 : 1 }]
                  }
                ]}
              >
                <View
                  style={[
                    styles.frame,
                    {
                      width: diameter,
                      height: diameter,
                      borderRadius: diameter / 2,
                      borderColor: selected ? TRIMLY_COLORS.gold : 'rgba(255,255,255,.38)',
                      backgroundColor: first ? TRIMLY_COLORS.darkBrown : theme.colors.surface
                    }
                  ]}
                >
                  {first ? (
                    <TrimlyLogo size={Math.round(diameter * 0.64)} accessibilityLabel="" />
                  ) : (
                    <Image
                      accessible={false}
                      fadeDuration={motionActive ? 140 : 0}
                      style={styles.pic}
                      source={tiles[cat.id] ?? photos.tools}
                    />
                  )}
                  {more && (
                    <View style={styles.more}>
                      <Ionicons name="grid-outline" color={TRIMLY_COLORS.white} size={22} />
                    </View>
                  )}
                </View>
                <View
                  style={[
                    styles.label,
                    { backgroundColor: dark ? 'rgba(34,19,12,.82)' : 'rgba(255,249,242,.88)' }
                  ]}
                >
                  <AppText
                    align="center"
                    weight={selected ? '700' : '500'}
                    variant="caption"
                    style={{ fontSize: 12, color: selected ? ink : theme.colors.text }}
                  >
                    {label}
                  </AppText>
                </View>
              </Pressable>
            );
          })}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.underline,
              {
                left: (itemWidth - underlineWidth) / 2,
                backgroundColor: ink,
                transform: [{ translateX: x }]
              }
            ]}
          />
        </View>
      </ScrollView>
      <ModalSheet
        visible={open}
        onClose={() => setOpen(false)}
        title={ta ? 'அனைத்து சேவைகள்' : 'All services'}
      >
        {!catalog.length ? (
          <AppText color="secondary">
            {ta ? 'சேவைகள் இல்லை' : 'No services available here yet.'}
          </AppText>
        ) : null}
        {catalog.slice(0, limit).map(([key, name]) => (
          <TouchableOpacity
            key={key}
            style={styles.row}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedCategoryId === 'service:' + key }}
            onPress={() => {
              setOpen(false);
              onSelectCategory({
                id: 'service:' + key,
                labelEn: name,
                labelTa: name,
                keywords: [key],
                icon: 'grid-outline'
              });
            }}
          >
            <Image
              source={servicePhoto(name) ?? photos.tools}
              accessible={false}
              style={styles.thumb}
            />
            <AppText style={{ flex: 1 }}>{name}</AppText>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        ))}
        {limit < catalog.length ? (
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.row}
            onPress={() => setLimit(n => n + 24)}
          >
            <AppText weight="700">{ta ? 'மேலும்' : 'Show more'}</AppText>
          </TouchableOpacity>
        ) : null}
      </ModalSheet>
    </View>
  );
}
const styles = StyleSheet.create({
  strip: { flexDirection: 'row', gap, paddingTop: 3, paddingBottom: 8 },
  item: { gap: 5, alignItems: 'center' },
  frame: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, overflow: 'hidden' },
  pic: { width: '100%', height: '100%' },
  label: { maxWidth: '100%', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 10 },
  underline: { position: 'absolute', bottom: 0, width: underlineWidth, height: 3, borderRadius: 2 },
  more: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(31,17,12,.54)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, minHeight: 56 },
  thumb: { width: 42, height: 42, borderRadius: 12 }
});
