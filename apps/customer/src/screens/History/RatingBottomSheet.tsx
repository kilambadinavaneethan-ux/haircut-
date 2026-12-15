import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, ErrorBanner, Input, ModalSheet, useTheme } from '@quickcut/ui';
import { saveVisitReview } from '../../services/queueService';
import {
  type HistoryReviewData,
  isVisitEligibleForReview,
  type UnifiedBookingRecord
} from '../../utils/historyUi';

interface RatingBottomSheetProps {
  visible: boolean;
  record: UnifiedBookingRecord | null;
  onClose: () => void;
  onReviewSaved: (queueId: string, review: HistoryReviewData) => void;
}

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

export function RatingBottomSheet({
  visible,
  record,
  onClose,
  onReviewSaved
}: RatingBottomSheetProps) {
  const theme = useTheme();
  const [selectedRating, setSelectedRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!visible || !record) return;
    setSelectedRating(record.review?.rating ?? 0);
    setComment(record.review?.comment ?? '');
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [visible, record]);

  const isEligible = record ? isVisitEligibleForReview(record) : false;
  const isEditing = Boolean(record?.review?.rating);

  const handleSubmit = async () => {
    if (!record || !isEligible) {
      setErrorMsg('Only completed salon visits can be rated.');
      return;
    }
    if (selectedRating < 1 || selectedRating > 5) {
      setErrorMsg('Please select a star rating from 1 to 5.');
      return;
    }
    if (submittingRef.current) return;

    submittingRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const saved = await saveVisitReview({
        queueId: record.recordId,
        shopId: record.shopId,
        rating: selectedRating,
        comment,
        isUpdate: isEditing
      });
      onReviewSaved(record.recordId, saved);
      setSuccessMsg(isEditing ? 'Review updated.' : 'Thank you! Review submitted.');
      setTimeout(() => {
        onClose();
      }, 650);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to save review. Refresh and check visit eligibility.';
      setErrorMsg(msg);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!record) return null;

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={isEditing ? 'Edit Review' : 'Rate Visit'}
      subtitle={record.shopName}
      footer={
        <View style={styles.footerRow}>
          <Button
            label="Cancel"
            variant="outline"
            onPress={onClose}
            disabled={submitting}
            style={styles.footerBtn}
          />
          <Button
            label={isEditing ? 'Update Review' : 'Submit Review'}
            variant="primary"
            loading={submitting}
            disabled={!isEligible || submitting || selectedRating < 1}
            onPress={() => {
              void handleSubmit();
            }}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <View style={styles.content}>
        <AppText variant="body" weight="600" color="secondary" numberOfLines={2}>
          {record.serviceName}
        </AppText>

        {!isEligible ? (
          <ErrorBanner message="Only completed salon visits are eligible for reviews." />
        ) : null}

        {errorMsg ? <ErrorBanner message={errorMsg} /> : null}

        {successMsg ? (
          <View
            style={[
              styles.successBox,
              {
                backgroundColor: theme.colors.status.success.bg,
                borderColor: theme.colors.status.success.border
              }
            ]}
          >
            <Ionicons
              name="checkmark-circle-outline"
              size={16}
              color={theme.colors.status.success.text}
            />
            <AppText variant="caption" weight="700" color="success">
              {successMsg}
            </AppText>
          </View>
        ) : null}

        {/* Interactive 5-Star Selector */}
        <View
          style={[
            styles.starsBox,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderColor: theme.colors.border
            }
          ]}
        >
          <View style={styles.starsRow}>
            {STAR_VALUES.map(star => {
              const selected = star <= selectedRating;
              return (
                <TouchableOpacity
                  key={star}
                  activeOpacity={0.75}
                  disabled={!isEligible || submitting}
                  onPress={() => {
                    setSelectedRating(star);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Rate ${star} out of 5 stars`}
                  accessibilityState={{ selected }}
                  style={styles.starButton}
                >
                  <Ionicons
                    name={selected ? 'star' : 'star-outline'}
                    size={32}
                    color={selected ? theme.colors.accent : theme.colors.textMuted}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
          <AppText variant="caption" weight="600" color="secondary" align="center">
            {selectedRating > 0
              ? `${selectedRating} out of 5 stars`
              : 'Tap a star to rate your experience'}
          </AppText>
        </View>

        <Input
          label="Written feedback (optional)"
          placeholder="Share how your visit went..."
          value={comment}
          onChangeText={setComment}
          editable={isEligible && !submitting}
          maxLength={1000}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          style={styles.commentInput}
        />
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 12
  },
  starsBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 10,
    gap: 8,
    alignItems: 'center'
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  },
  starButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center'
  },
  commentInput: {
    minHeight: 88,
    paddingTop: 10
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  }
});
