import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type FeedbackCategoriesInput,
  getSupabaseClient,
  NEGATIVE_FEEDBACK_TAGS,
  POSITIVE_FEEDBACK_TAGS,
  type QuickAnswer
} from '@quickcut/shared';
import { AppText, Button, ErrorBanner, Input, ModalSheet, useTheme } from '@quickcut/ui';
import {
  type FeedbackRewardContext,
  fetchFeedbackRewardContext,
  submitVerifiedFeedback
} from '../../services/trustAndRewardsService';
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

const SALON_QUALITY_CATEGORIES: {
  key: 'service_quality' | 'hygiene' | 'staff_behaviour' | 'value_for_money' | 'waiting_experience';
  label: string;
}[] = [
  { key: 'service_quality', label: 'Service quality' },
  { key: 'hygiene', label: 'Hygiene & cleanliness' },
  { key: 'staff_behaviour', label: 'Staff behaviour' },
  { key: 'value_for_money', label: 'Value for money' },
  { key: 'waiting_experience', label: 'Waiting experience' }
];

const QUICK_QUESTIONS: {
  key: 'price_correct' | 'wait_reasonable' | 'visit_again' | 'would_recommend' | 'info_accurate';
  label: string;
}[] = [
  { key: 'price_correct', label: 'Was the displayed price correct?' },
  { key: 'wait_reasonable', label: 'Was your waiting time reasonable?' },
  { key: 'visit_again', label: 'Would you visit again?' },
  { key: 'would_recommend', label: 'Would you recommend this salon?' },
  { key: 'info_accurate', label: 'Was the salon information accurate?' }
];

export function RatingBottomSheet({
  visible,
  record,
  onClose,
  onReviewSaved
}: RatingBottomSheetProps) {
  const theme = useTheme();
  const [selectedRating, setSelectedRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [categories, setCategories] = useState<FeedbackCategoriesInput>({});
  const [positiveTags, setPositiveTags] = useState<string[]>([]);
  const [negativeTags, setNegativeTags] = useState<string[]>([]);
  const [stylistOverall, setStylistOverall] = useState<number>(0);
  const [stylistSkill, setStylistSkill] = useState<number>(0);
  const [stylistComm, setStylistComm] = useState<number>(0);
  const [stylistHygiene, setStylistHygiene] = useState<number>(0);
  const [stylistBehaviour, setStylistBehaviour] = useState<number>(0);
  const [rewardCtx, setRewardCtx] = useState<FeedbackRewardContext | null>(null);
  const [showHowRewardsWork, setShowHowRewardsWork] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>('');

  useEffect(() => {
    if (!visible || !record) return;
    setSelectedRating(record.review?.rating ?? 0);
    setComment(record.review?.comment ?? '');
    setCategories({});
    setPositiveTags([]);
    setNegativeTags([]);
    setStylistOverall(0);
    setStylistSkill(0);
    setStylistComm(0);
    setStylistHygiene(0);
    setStylistBehaviour(0);
    setShowHowRewardsWork(false);
    setErrorMsg(null);
    setSuccessMsg(null);
    idempotencyKeyRef.current = `feedback:${record.recordId}:${Date.now()}`;

    let cancelled = false;
    void (async () => {
      try {
        const supabase = getSupabaseClient();
        const { data } = await supabase.auth.getUser();
        const uid = data.user?.id;
        if (!uid || cancelled) return;
        const ctx = await fetchFeedbackRewardContext(uid, record.shopId);
        if (!cancelled) {
          setRewardCtx(ctx);
          if (ctx.existingRating && !record.review?.rating) {
            setSelectedRating(ctx.existingRating);
            setComment(ctx.existingComment ?? '');
          }
        }
      } catch {
        // Keep form usable even if reward context fails to load
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visible, record]);

  const isEligible = record ? isVisitEligibleForReview(record) : false;
  const isEditing = Boolean(record?.review?.rating || rewardCtx?.existingReviewId);

  const toggleTag = (tag: string, polarity: 'positive' | 'negative') => {
    if (polarity === 'positive') {
      setPositiveTags(prev => (prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]));
    } else {
      setNegativeTags(prev => (prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]));
    }
  };

  const submitLabel = useMemo(() => {
    if (isEditing) return 'Update Feedback';
    if (
      rewardCtx?.rewardsEnabled &&
      rewardCtx.ruleEnabled &&
      rewardCtx.claimStatus === 'none' &&
      rewardCtx.rewardCredits > 0
    ) {
      return `Submit Feedback & Earn ${rewardCtx.rewardCredits} Credits`;
    }
    return 'Submit Feedback';
  }, [isEditing, rewardCtx]);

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
      const hasStylistRating =
        Boolean(record.barberName) &&
        (stylistOverall > 0 ||
          stylistSkill > 0 ||
          stylistComm > 0 ||
          stylistHygiene > 0 ||
          stylistBehaviour > 0);

      const res = await submitVerifiedFeedback({
        shopId: record.shopId,
        queueId: record.source === 'queue' ? record.recordId : null,
        appointmentId: record.source === 'appointment' ? record.recordId : null,
        rating: selectedRating,
        comment,
        categories,
        positiveTags,
        negativeTags,
        stylistRating: hasStylistRating
          ? {
              overall: stylistOverall || selectedRating,
              service_quality: stylistSkill || undefined,
              communication: stylistComm || undefined,
              hygiene: stylistHygiene || undefined,
              behaviour: stylistBehaviour || undefined
            }
          : null,
        idempotencyKey: idempotencyKeyRef.current
      });

      onReviewSaved(record.recordId, { rating: selectedRating, comment: comment.trim() });

      if (res.rewardStatus === 'issued' && res.creditsAwarded > 0) {
        setSuccessMsg(
          `Feedback submitted! +${res.creditsAwarded} Trimmly Credits added to your wallet.`
        );
      } else if (res.rewardStatus === 'pending_verification' && res.creditsAwarded > 0) {
        setSuccessMsg(
          `Feedback submitted! ${res.creditsAwarded} Trimmly Credits are pending verification.`
        );
      } else if (res.isUpdate) {
        setSuccessMsg('Your salon review has been updated.');
      } else {
        setSuccessMsg('Thank you! Your verified feedback has been submitted.');
      }

      setTimeout(() => {
        onClose();
      }, 900);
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

  const rewardInrDisplay = rewardCtx
    ? `₹${(rewardCtx.rewardInrPaise / 100).toFixed(rewardCtx.rewardInrPaise % 100 === 0 ? 0 : 2)}`
    : '₹1';

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={isEditing ? 'Update Feedback' : 'Share Verified Feedback'}
      subtitle={record.shopName}
      footer={
        <View style={styles.footerRow}>
          <Button
            label="Cancel"
            variant="outline"
            onPress={onClose}
            disabled={submitting}
            style={styles.cancelBtn}
          />
          <Button
            label={submitLabel}
            variant="primary"
            loading={submitting}
            disabled={!isEligible || submitting || selectedRating < 1}
            onPress={() => {
              void handleSubmit();
            }}
            style={styles.submitBtn}
          />
        </View>
      }
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* Highlighted Trimmly Reward Card at the very top */}
        {rewardCtx?.rewardsEnabled && rewardCtx.ruleEnabled ? (
          <View style={styles.rewardCard}>
            <View style={styles.rewardHeaderRow}>
              <View style={styles.giftBadge}>
                <Ionicons name="gift-outline" size={18} color="#C9A968" />
              </View>
              <View style={{ flex: 1 }}>
                {rewardCtx.claimStatus === 'issued' ? (
                  <AppText variant="body" weight="700" style={styles.rewardTitle}>
                    Feedback Credits Earned
                  </AppText>
                ) : rewardCtx.claimStatus === 'pending_verification' ||
                  rewardCtx.claimStatus === 'held' ? (
                  <AppText variant="body" weight="700" style={styles.rewardTitle}>
                    Reward Under Verification
                  </AppText>
                ) : (
                  <AppText variant="body" weight="700" style={styles.rewardTitle}>
                    Earn {rewardCtx.rewardCredits} Trimmly Credits
                  </AppText>
                )}
              </View>
              <TouchableOpacity onPress={() => setShowHowRewardsWork(v => !v)}>
                <AppText variant="caption" weight="700" style={styles.howLink}>
                  How it works
                </AppText>
              </TouchableOpacity>
            </View>

            {rewardCtx.claimStatus === 'issued' ? (
              <AppText variant="caption" style={styles.rewardBody}>
                You have already earned feedback credits from this salon. You can still update your
                review.
              </AppText>
            ) : rewardCtx.claimStatus === 'pending_verification' ||
              rewardCtx.claimStatus === 'held' ? (
              <AppText variant="caption" style={styles.rewardBody}>
                Your feedback reward is under verification.
              </AppText>
            ) : (
              <>
                <AppText variant="caption" style={styles.rewardBody}>
                  Share your honest experience and earn credits for your next eligible booking.
                </AppText>
                <View style={styles.rewardMetaRow}>
                  <AppText variant="caption" weight="600" style={styles.rewardMetaText}>
                    Balance: {rewardCtx.currentCreditsBalance} Credits
                  </AppText>
                  <AppText variant="caption" weight="600" style={styles.rewardMetaText}>
                    Reward value: {rewardInrDisplay} • Valid {rewardCtx.validityDays}d
                  </AppText>
                </View>
                <AppText variant="caption" style={styles.rewardFairNote}>
                  All genuine ratings receive equal rewards.
                </AppText>
              </>
            )}

            {showHowRewardsWork ? (
              <View style={styles.howBox}>
                <AppText variant="caption" style={styles.rewardBody}>
                  • One verified lifetime feedback reward per salon.{'\n'}• Positive and negative
                  honest ratings earn identical credits.{'\n'}• Holding period:{' '}
                  {rewardCtx.holdingHours}h verification before spendable balance.
                </AppText>
              </View>
            ) : null}
          </View>
        ) : null}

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
            <AppText variant="caption" weight="700" color="success" style={{ flex: 1 }}>
              {successMsg}
            </AppText>
          </View>
        ) : null}

        {/* SECTION 1 — Overall Experience */}
        <View
          style={[
            styles.sectionCard,
            { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.border }
          ]}
        >
          <AppText variant="body" weight="700">
            1. Overall Experience *
          </AppText>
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
                  style={styles.starButton}
                >
                  <Ionicons
                    name={selected ? 'star' : 'star-outline'}
                    size={30}
                    color={selected ? theme.colors.accent : theme.colors.textMuted}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* SECTION 2 — Salon Quality */}
        <View
          style={[
            styles.sectionCard,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
          ]}
        >
          <AppText variant="body" weight="700">
            2. Salon Quality (Optional)
          </AppText>
          {SALON_QUALITY_CATEGORIES.map(cat => {
            const val = categories[cat.key] ?? 0;
            return (
              <View key={cat.key} style={styles.catRow}>
                <AppText variant="caption" weight="600" style={{ flex: 1 }}>
                  {cat.label}
                </AppText>
                <View style={styles.miniStarsRow}>
                  {STAR_VALUES.map(s => (
                    <TouchableOpacity
                      key={s}
                      onPress={() => setCategories(prev => ({ ...prev, [cat.key]: s }))}
                      disabled={!isEligible || submitting}
                      style={{ padding: 2 }}
                    >
                      <Ionicons
                        name={s <= val ? 'star' : 'star-outline'}
                        size={18}
                        color={s <= val ? '#C9A968' : theme.colors.textMuted}
                      />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            );
          })}
        </View>

        {/* SECTION 3 — Quick Questions */}
        <View
          style={[
            styles.sectionCard,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
          ]}
        >
          <AppText variant="body" weight="700">
            3. Quick Questions
          </AppText>
          {QUICK_QUESTIONS.map(q => {
            const current = categories[q.key] ?? null;
            return (
              <View key={q.key} style={styles.questionBlock}>
                <AppText variant="caption" weight="600">
                  {q.label}
                </AppText>
                <View style={styles.answerRow}>
                  {(['yes', 'no', 'na'] as QuickAnswer[]).map(ans => {
                    const active = current === ans;
                    return (
                      <TouchableOpacity
                        key={ans}
                        onPress={() => setCategories(prev => ({ ...prev, [q.key]: ans }))}
                        style={[
                          styles.answerChip,
                          {
                            borderColor: active
                              ? theme.mode === 'dark'
                                ? theme.colors.accent
                                : '#381B15'
                              : theme.colors.border,
                            backgroundColor: active
                              ? theme.mode === 'dark'
                                ? '#332721'
                                : '#381B15'
                              : theme.colors.surfaceMuted
                          }
                        ]}
                      >
                        <AppText
                          variant="caption"
                          weight="600"
                          style={{ color: active ? '#FFFFFF' : theme.colors.text }}
                        >
                          {ans === 'yes' ? 'Yes' : ans === 'no' ? 'No' : 'N/A'}
                        </AppText>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>

        {/* SECTION 4 — Quick Feedback Tags */}
        <View
          style={[
            styles.sectionCard,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
          ]}
        >
          <AppText variant="body" weight="700">
            4. Quick Feedback Tags
          </AppText>
          <AppText variant="caption" color="secondary" weight="600">
            What went well
          </AppText>
          <View style={styles.tagsWrap}>
            {POSITIVE_FEEDBACK_TAGS.map(tag => {
              const active = positiveTags.includes(tag);
              return (
                <TouchableOpacity
                  key={tag}
                  onPress={() => toggleTag(tag, 'positive')}
                  style={[
                    styles.tagChip,
                    {
                      borderColor: active ? theme.colors.status.success.solid : theme.colors.border,
                      backgroundColor: active
                        ? theme.colors.status.success.bg
                        : theme.colors.surfaceMuted
                    }
                  ]}
                >
                  <AppText
                    variant="caption"
                    style={{ color: active ? theme.colors.status.success.text : theme.colors.text }}
                  >
                    {tag}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
          <AppText variant="caption" color="secondary" weight="600" style={{ marginTop: 6 }}>
            What could improve
          </AppText>
          <View style={styles.tagsWrap}>
            {NEGATIVE_FEEDBACK_TAGS.map(tag => {
              const active = negativeTags.includes(tag);
              return (
                <TouchableOpacity
                  key={tag}
                  onPress={() => toggleTag(tag, 'negative')}
                  style={[
                    styles.tagChip,
                    {
                      borderColor: active ? theme.colors.status.danger.solid : theme.colors.border,
                      backgroundColor: active
                        ? theme.colors.status.danger.bg
                        : theme.colors.surfaceMuted
                    }
                  ]}
                >
                  <AppText
                    variant="caption"
                    style={{ color: active ? theme.colors.status.danger.text : theme.colors.text }}
                  >
                    {tag}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* SECTION 5 — Rate Your Stylist */}
        {record.barberName ? (
          <View
            style={[
              styles.sectionCard,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
            ]}
          >
            <AppText variant="body" weight="700">
              5. Rate Your Stylist — {record.barberName}
            </AppText>
            {[
              { label: 'Overall stylist rating', val: stylistOverall, set: setStylistOverall },
              { label: 'Professional skill', val: stylistSkill, set: setStylistSkill },
              { label: 'Communication', val: stylistComm, set: setStylistComm },
              { label: 'Hygiene', val: stylistHygiene, set: setStylistHygiene },
              { label: 'Professional behaviour', val: stylistBehaviour, set: setStylistBehaviour }
            ].map(item => (
              <View key={item.label} style={styles.catRow}>
                <AppText variant="caption" weight="600" style={{ flex: 1 }}>
                  {item.label}
                </AppText>
                <View style={styles.miniStarsRow}>
                  {STAR_VALUES.map(s => (
                    <TouchableOpacity key={s} onPress={() => item.set(s)} style={{ padding: 2 }}>
                      <Ionicons
                        name={s <= item.val ? 'star' : 'star-outline'}
                        size={18}
                        color={s <= item.val ? '#C9A968' : theme.colors.textMuted}
                      />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {/* SECTION 6 — Written Review */}
        <Input
          label={`6. Written review (optional • ${comment.length}/1000)`}
          placeholder="Share your experience in English or தமிழ்..."
          value={comment}
          onChangeText={setComment}
          editable={isEligible && !submitting}
          maxLength={1000}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          style={styles.commentInput}
        />
      </ScrollView>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 12 },
  rewardCard: {
    backgroundColor: '#381B15',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#C9A968',
    gap: 6
  },
  rewardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  giftBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(201, 169, 104, 0.16)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  rewardTitle: { color: '#FFFFFF' },
  rewardBody: { color: '#FAF8F3', opacity: 0.92 },
  rewardMetaRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2
  },
  rewardMetaText: { color: '#C9A968' },
  rewardFairNote: { color: '#E7D7B7', fontStyle: 'italic' },
  howLink: { color: '#C9A968', textDecorationLine: 'underline' },
  howBox: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(201, 169, 104, 0.3)'
  },
  sectionCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8
  },
  starsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  starButton: {
    flexShrink: 1,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center'
  },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  miniStarsRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  questionBlock: { gap: 4 },
  answerRow: { flexWrap: 'wrap', flexDirection: 'row', gap: 8 },
  answerChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, borderWidth: 1 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1 },
  commentInput: { minHeight: 88, paddingTop: 10 },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1
  },
  footerRow: { flexWrap: 'wrap', flexDirection: 'row', gap: 10 },
  cancelBtn: { flexGrow: 1, flexBasis: 110 },
  submitBtn: { flexGrow: 2, flexBasis: 158 }
});
