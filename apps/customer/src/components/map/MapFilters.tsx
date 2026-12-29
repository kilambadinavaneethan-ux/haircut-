import React, { memo, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Chip, ModalSheet, useTheme } from '@quickcut/ui';
import { DEFAULT_DISCOVERY_FILTERS, deriveRealPriceCapOptions } from '../../utils/discoveryFilters';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { homeRating } from '../../utils/homeShelves';
import { useTrimlyAnimationsOptional } from '../animations/AnimationProvider';
import { initialFilters, type MapFiltersState } from './mapResults';

interface MapFiltersProps {
  filters: MapFiltersState;
  onChange: (f: MapFiltersState) => void;
  shops: ShopWithQueueInfo[];
  count: (f: MapFiltersState, exitArea?: boolean) => number;
  area: boolean;
  onRadius: (km: number | null) => void;
  onPreviewRadius?: (km: number | null | undefined) => void;
}

const defaults = initialFilters(DEFAULT_DISCOVERY_FILTERS, 'all');
const categories = ['all', 'men', 'women', 'unisex'] as const;
const distances = [1, 3, 5, 10, 25, 50, null];
const orders = [
  ['nearest', 'Nearest first'],
  ['wait', 'Shortest wait'],
  ['rating', 'Highest rated'],
  ['price', 'Lowest price'],
  ['fastest', 'Travel + wait']
] as const;
const radiusLabel = (km: number | null) => (km == null ? 'All areas' : km + ' km');

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText weight="700">{title}</AppText>
      <View style={styles.wrap}>{children}</View>
    </View>
  );
}

function AdvancedFilters({
  filters,
  onChange,
  shops,
  count,
  area,
  onRadius,
  onPreviewRadius,
  close
}: MapFiltersProps & { close: () => void }) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState(filters);
  const [exitArea, setExitArea] = useState(false);
  const [serviceQuery, setServiceQuery] = useState('');
  const update = (patch: Partial<MapFiltersState>) => setDraft(prev => ({ ...prev, ...patch }));
  const services = useMemo(
    () => [...new Set(shops.flatMap(s => s.serviceNames ?? []))].filter(Boolean).sort(),
    [shops]
  );
  const prices = useMemo(() => deriveRealPriceCapOptions(shops), [shops]);
  const ratings =
    filters.minRating != null || filters.sortBy === 'rating' || shops.some(s => homeRating(s) > 0);
  const matches = useMemo(() => count(draft, exitArea), [count, draft, exitArea]);
  const withinArea = area && !exitArea;
  const preview = (km: number | null) => {
    setExitArea(area);
    onPreviewRadius?.(area || km !== filters.radius ? km : undefined);
  };
  const apply = () => {
    onChange(draft);
    if (exitArea || filters.radius !== draft.radius) onRadius(draft.radius);
    close();
  };
  const reset = () => {
    setDraft(defaults);
    preview(defaults.radius);
    setServiceQuery('');
  };
  return (
    <ModalSheet
      visible
      onClose={close}
      title="More filters"
      snapPoint="90%"
      footer={
        <View style={styles.wrap}>
          <Button variant="outline" label="Reset Filters" onPress={reset} style={styles.reset} />
          <Button
            label={matches < 0 ? 'Show Results' : 'Show Results (' + matches + ')'}
            onPress={apply}
            style={styles.apply}
          />
        </View>
      }
    >
      <Section title="Distance">
        {area && (
          <Chip
            label="Map area"
            selected={withinArea}
            onPress={() => {
              setExitArea(false);
              onPreviewRadius?.(undefined);
              update({ radius: filters.radius });
            }}
          />
        )}
        {distances.map(km => (
          <Chip
            key={radiusLabel(km)}
            label={radiusLabel(km)}
            selected={!withinArea && km === draft.radius}
            onPress={() => {
              preview(km);
              update({ radius: km });
            }}
          />
        ))}
      </Section>
      <Section title="Sort by">
        {orders
          .filter(([sortBy]) => sortBy !== 'rating' || ratings)
          .map(([sortBy, label]) => (
            <Chip
              key={sortBy}
              label={label}
              selected={draft.sortBy === sortBy}
              onPress={() => update({ sortBy })}
            />
          ))}
      </Section>
      <Section title="Availability">
        <Chip
          label="Open now"
          selected={draft.openNow}
          onPress={() => update({ openNow: !draft.openNow, closedOnly: false })}
        />
        <Chip
          label="Closed"
          selected={draft.closedOnly}
          onPress={() =>
            update({
              closedOnly: !draft.closedOnly,
              openNow: false,
              availableNow: false,
              maxWaitMinutes: null
            })
          }
        />
        <Chip
          label="Active stylist"
          selected={draft.availableNow}
          onPress={() => update({ availableNow: !draft.availableNow, closedOnly: false })}
        />
        <Chip
          label="Takes appointments"
          selected={draft.appointmentsOnly}
          onPress={() => update({ appointmentsOnly: !draft.appointmentsOnly })}
        />
        <Chip
          label="Walk-ins"
          selected={draft.walkinsOnly}
          onPress={() => update({ walkinsOnly: !draft.walkinsOnly })}
        />
      </Section>
      <Section title="Waiting time">
        {[null, 0, 9, 15, 30, 60].map(maxWaitMinutes => (
          <Chip
            key={String(maxWaitMinutes)}
            label={
              maxWaitMinutes == null
                ? 'Any'
                : maxWaitMinutes === 0
                  ? 'No waiting'
                  : maxWaitMinutes === 9
                    ? 'Under 10 min'
                    : 'Up to ' + maxWaitMinutes + ' min'
            }
            selected={draft.maxWaitMinutes === maxWaitMinutes}
            onPress={() =>
              update({ maxWaitMinutes, closedOnly: maxWaitMinutes == null && draft.closedOnly })
            }
          />
        ))}
      </Section>
      <Section title="Starting price">
        {[...new Set([null, 199.99, ...prices, draft.maxPrice])].map(maxPrice => (
          <Chip
            key={String(maxPrice)}
            selected={draft.maxPrice === maxPrice}
            label={
              maxPrice == null ? 'Any' : maxPrice === 199.99 ? 'Under ₹200' : 'Up to ₹' + maxPrice
            }
            onPress={() => update({ maxPrice })}
          />
        ))}
      </Section>
      {ratings && (
        <Section title="Customer rating">
          {[null, 3, 4, 4.5].map(minRating => (
            <Chip
              key={String(minRating)}
              label={minRating == null ? 'Any' : minRating + '★ & up'}
              selected={draft.minRating === minRating}
              onPress={() => update({ minRating })}
            />
          ))}
        </Section>
      )}
      {(services.length > 0 || !!draft.service) && (
        <Section title="Service">
          {services.length > 12 && (
            <TextInput
              accessibilityLabel="Find a service"
              placeholder="Find a service"
              placeholderTextColor={colors.textMuted}
              value={serviceQuery}
              onChangeText={setServiceQuery}
              style={[styles.search, { borderColor: colors.border, color: colors.text }]}
            />
          )}
          <Chip
            label="Any service"
            selected={!draft.service}
            onPress={() => update({ service: '' })}
          />
          {!!draft.service && (
            <Chip label={draft.service} selected onPress={() => update({ service: '' })} />
          )}
          {services
            .filter(
              s =>
                s !== draft.service && s.toLowerCase().includes(serviceQuery.trim().toLowerCase())
            )
            .slice(0, 12)
            .map(service => (
              <Chip key={service} label={service} onPress={() => update({ service })} />
            ))}
        </Section>
      )}
    </ModalSheet>
  );
}

export const MapFilters = memo(function MapFilters(props: MapFiltersProps) {
  const { filters: f, onChange, area, onRadius } = props;
  const { colors, shadows } = useTheme();
  const animated = useTrimlyAnimationsOptional()?.animationsActive;
  const [visible, setVisible] = useState(false);
  const show = () => setVisible(true);
  const change = (patch: Partial<MapFiltersState>) => () => onChange({ ...f, ...patch });
  function pill(
    label: string,
    icon: React.ComponentProps<typeof Ionicons>['name'],
    active: boolean,
    press: () => void
  ) {
    const color = active ? colors.activeTabText : colors.text;
    return (
      <TouchableOpacity
        key={label}
        onPress={press}
        activeOpacity={animated ? 0.72 : 1}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        style={[
          styles.pill,
          shadows.sm,
          {
            backgroundColor: active ? colors.activeTabBackground : colors.surface,
            borderColor: active ? colors.activeTabBackground : colors.border
          }
        ]}
      >
        <Ionicons name={icon} size={15} color={color} />
        <AppText variant="caption" weight="700" style={{ color }}>
          {label}
        </AppText>
      </TouchableOpacity>
    );
  }
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.rail}
        contentContainerStyle={styles.row}
        keyboardShouldPersistTaps="handled"
      >
        {categories.map(category =>
          pill(
            category[0].toUpperCase() + category.slice(1),
            category === 'all'
              ? 'grid-outline'
              : category === 'men'
                ? 'man-outline'
                : category === 'women'
                  ? 'woman-outline'
                  : 'people-outline',
            f.category === category,
            change({ category })
          )
        )}
        {pill('Nearby · 5 km', 'location-outline', !area && f.radius === 5, () => onRadius(5))}
        {pill(
          area
            ? 'More filters · Map area'
            : f.radius === 5
              ? 'More filters'
              : 'More filters · ' + radiusLabel(f.radius),
          'options-outline',
          !!(
            f.service ||
            f.appointmentsOnly ||
            f.walkinsOnly ||
            f.availableNow ||
            f.closedOnly ||
            f.sortBy !== 'nearest'
          ),
          show
        )}
        {pill(
          'Open now',
          'sunny-outline',
          f.openNow,
          change({ openNow: !f.openNow, closedOnly: false })
        )}
        {pill(
          'No waiting',
          'checkmark-circle-outline',
          f.maxWaitMinutes === 0,
          change({ maxWaitMinutes: f.maxWaitMinutes === 0 ? null : 0, closedOnly: false })
        )}
        {pill(
          'Under 10 min',
          'time-outline',
          f.maxWaitMinutes === 9,
          change({ maxWaitMinutes: f.maxWaitMinutes === 9 ? null : 9, closedOnly: false })
        )}
        {pill(
          'Under ₹200',
          'pricetag-outline',
          f.maxPrice === 199.99,
          change({ maxPrice: f.maxPrice === 199.99 ? null : 199.99 })
        )}
        {(f.minRating != null || props.shops.some(s => homeRating(s) > 0)) &&
          pill(
            'Top rated · 4.5+',
            'star-outline',
            f.minRating === 4.5,
            change({ minRating: f.minRating === 4.5 ? null : 4.5 })
          )}
        {pill(
          'Favourites',
          'heart-outline',
          f.favouritesOnly,
          change({ favouritesOnly: !f.favouritesOnly })
        )}
        {pill('Reset filters', 'refresh-outline', false, () => {
          onChange(defaults);
          if (area || f.radius !== defaults.radius) onRadius(defaults.radius);
        })}
      </ScrollView>
      {visible && (
        <AdvancedFilters
          {...props}
          close={() => {
            props.onPreviewRadius?.(undefined);
            setVisible(false);
          }}
        />
      )}
    </>
  );
});

const styles = StyleSheet.create({
  rail: { flexGrow: 0 },
  row: { gap: 8, paddingHorizontal: 16, paddingVertical: 4 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: 24,
    borderWidth: 1
  },
  section: { gap: 8, marginBottom: 24 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reset: { flexGrow: 1 },
  apply: { flexGrow: 2 },
  search: { width: '100%', borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, minHeight: 48 }
});
