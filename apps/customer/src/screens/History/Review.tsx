import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, useTheme } from '@quickcut/ui';
import type { HistoryReviewData } from '../../utils/historyUi';

interface ReviewBadgeActionProps {
  review: HistoryReviewData | null;
  onPress: () => void;
}

export function Review({ review, onPress }: ReviewBadgeActionProps) {
  const theme = useTheme();
  const hasRating = Boolean(review && review.rating >= 1);

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={
        hasRating ? `Rated ${review?.rating} out of 5 stars. Tap to edit.` : 'Rate this visit'
      }
      style={[
        styles.pill,
        {
          backgroundColor: hasRating ? theme.colors.accentSoft : theme.colors.surfaceMuted,
          borderColor: hasRating ? theme.colors.accentBorder : theme.colors.border
        }
      ]}
    >
      <Ionicons
        name={hasRating ? 'star' : 'star-outline'}
        size={13}
        color={hasRating ? theme.colors.accent : theme.colors.ink}
      />
      <AppText variant="micro" weight="700" color={hasRating ? 'ink' : 'primary'}>
        {hasRating ? `${review?.rating.toFixed(1)}` : 'Rate Visit'}
      </AppText>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 28
  }
});
