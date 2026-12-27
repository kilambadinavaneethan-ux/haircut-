import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, type ThemePreference, useTheme } from '@quickcut/ui';

export interface ThemeSelectorCardProps {
  value: ThemePreference;
  resolvedMode: 'light' | 'dark';
  language: Language;
  onSelect: (next: ThemePreference) => void;
}

const OPTIONS: ReadonlyArray<{
  key: ThemePreference;
  labelEn: string;
  labelTa: string;
  subEn?: string;
  subTa?: string;
  icon: 'phone-portrait-outline' | 'sunny-outline' | 'moon-outline';
}> = [
  {
    key: 'system',
    labelEn: 'System Default',
    labelTa: 'சாதன அமைப்பு',
    subEn: 'Recommended',
    subTa: 'பரிந்துரைக்கப்படுகிறது',
    icon: 'phone-portrait-outline'
  },
  {
    key: 'light',
    labelEn: 'Light Mode',
    labelTa: 'வெளிச்சம்',
    icon: 'sunny-outline'
  },
  {
    key: 'dark',
    labelEn: 'Dark Mode',
    labelTa: 'இருள்',
    icon: 'moon-outline'
  }
];

function MiniPreview({ kind }: { kind: ThemePreference }) {
  if (kind === 'system') {
    return (
      <View style={styles.previewBox}>
        <View style={[styles.previewHalf, { backgroundColor: '#FAF7F2' }]}>
          <View style={[styles.previewBar, { backgroundColor: '#3B2118' }]} />
          <View style={[styles.previewLine, { backgroundColor: '#FFFFFF' }]} />
        </View>
        <View style={[styles.previewHalf, { backgroundColor: '#12100F' }]}>
          <View style={[styles.previewBar, { backgroundColor: '#241914' }]} />
          <View style={[styles.previewLine, { backgroundColor: '#2B221E' }]} />
        </View>
      </View>
    );
  }
  const dark = kind === 'dark';
  return (
    <View style={[styles.previewBox, { backgroundColor: dark ? '#12100F' : '#FAF7F2' }]}>
      <View style={styles.previewFull}>
        <View style={[styles.previewBar, { backgroundColor: dark ? '#241914' : '#3B2118' }]} />
        <View style={[styles.previewLine, { backgroundColor: dark ? '#211B18' : '#FFFFFF' }]} />
        <View style={[styles.previewAccent, { backgroundColor: '#E4BA68' }]} />
      </View>
    </View>
  );
}

/**
 * 3-option visual preview theme selector: System Default, Light Mode, Dark Mode.
 * Displays a golden checkmark (#E4BA68) on the active selection.
 */
export function ThemeSelectorCard({
  value,
  resolvedMode,
  language,
  onSelect
}: ThemeSelectorCardProps) {
  const theme = useTheme();

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <AppText variant="caption" weight="700" color="secondary">
          {language === 'ta' ? 'தோற்றம் & தீம்' : 'Appearance & Theme'}
        </AppText>
        <AppText variant="micro" color="muted">
          {resolvedMode === 'dark'
            ? language === 'ta' ? 'இருள் பயன்முறை' : 'Currently Dark'
            : language === 'ta' ? 'வெளிச்ச பயன்முறை' : 'Currently Light'}
        </AppText>
      </View>

      <View style={styles.grid}>
        {OPTIONS.map(opt => {
          const selected = value === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              activeOpacity={0.84}
              onPress={() => onSelect(opt.key)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={language === 'ta' ? opt.labelTa : opt.labelEn}
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: selected ? '#E4BA68' : theme.colors.border,
                  borderWidth: selected ? 2 : 1
                }
              ]}
            >
              {selected ? (
                <View style={styles.checkBadge}>
                  <Ionicons name="checkmark" size={12} color="#241914" />
                </View>
              ) : null}

              <MiniPreview kind={opt.key} />

              <Ionicons
                name={opt.icon}
                size={18}
                color={selected ? '#E4BA68' : theme.colors.textSecondary}
                style={styles.icon}
              />

              <AppText variant="micro" weight={selected ? '800' : '600'} align="center" numberOfLines={2}>
                {language === 'ta' ? opt.labelTa : opt.labelEn}
              </AppText>

              {opt.subEn ? (
                <AppText variant="micro" color="muted" align="center" style={styles.subLabel}>
                  {language === 'ta' ? opt.subTa : opt.subEn}
                </AppText>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  grid: {
    flexDirection: 'row',
    gap: 8
  },
  card: {
    flex: 1,
    borderRadius: 14,
    padding: 8,
    alignItems: 'center',
    gap: 5,
    minHeight: 112
  },
  checkBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#E4BA68',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2
  },
  previewBox: {
    width: '100%',
    height: 40,
    borderRadius: 8,
    overflow: 'hidden',
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(113,103,98,0.28)'
  },
  previewHalf: {
    flex: 1,
    padding: 3,
    gap: 3
  },
  previewFull: {
    flex: 1,
    padding: 4,
    gap: 3
  },
  previewBar: {
    height: 8,
    borderRadius: 3
  },
  previewLine: {
    height: 10,
    borderRadius: 3
  },
  previewAccent: {
    height: 4,
    width: '55%',
    borderRadius: 2
  },
  icon: {
    marginTop: 2
  },
  subLabel: {
    fontSize: 9,
    lineHeight: 11
  }
});
