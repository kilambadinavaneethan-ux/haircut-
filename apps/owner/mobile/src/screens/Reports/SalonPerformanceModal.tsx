import { useResponsiveLayout } from '@quickcut/ui';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getSupabaseClient, sanitizeDiagnosticText } from '@quickcut/shared';
import { AppText, Button, Card, Input, ModalSheet, useTheme, trimlyAlert } from '@quickcut/ui';

interface SalonPerformanceModalProps {
  visible: boolean;
  shopId: string;
  shopName: string;
  onClose: () => void;
}

interface ReviewItem {
  id: string;
  queue_id: string;
  rating: number;
  comment: string | null;
  owner_reply: string | null;
  moderation_status: string;
  created_at: string;
}

export function SalonPerformanceModal({
  visible,
  shopId,
  shopName,
  onClose
}: SalonPerformanceModalProps) {
  const layout = useResponsiveLayout();
  const tileSize = layout.tileStyle(4);
  const theme = useTheme();
  const [loading, setLoading] = useState(true);
  const [scoreRow, setScoreRow] = useState<Record<string, unknown> | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      await supabase.rpc('recalculate_salon_quality_score', { p_shop_id: shopId } as never);
      const [scoreRes, revRes] = await Promise.all([
        supabase.from('salon_quality_scores').select('*').eq('shop_id', shopId).maybeSingle(),
        supabase
          .from('shop_reviews')
          .select('id, queue_id, rating, comment, owner_reply, moderation_status, created_at')
          .eq('shop_id', shopId)
          .order('created_at', { ascending: false })
          .limit(20)
      ]);
      setScoreRow((scoreRes.data as Record<string, unknown> | null) ?? null);
      setReviews(Array.isArray(revRes.data) ? (revRes.data as ReviewItem[]) : []);
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    if (visible) void loadData();
  }, [visible, loadData]);

  const handleReply = async (reviewId: string) => {
    const text = (replyDrafts[reviewId] ?? '').trim();
    if (text.length < 2) {
      trimlyAlert('Reply too short', 'Please enter at least 2 characters.');
      return;
    }
    setSavingId(reviewId);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('owner_reply_to_review', {
        p_review_id: reviewId,
        p_reply: text
      } as never);
      if (error) throw error;
      setReplyDrafts(prev => ({ ...prev, [reviewId]: '' }));
      await loadData();
    } catch (err) {
      trimlyAlert('Reply failed', sanitizeDiagnosticText(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleReportReview = async (queueId: string) => {
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('report_shop_review', {
        p_queue_id: queueId,
        p_reason: 'Reported by salon owner for moderation review'
      } as never);
      if (error) throw error;
      trimlyAlert('Reported', 'Review flagged for admin moderation.');
      await loadData();
    } catch (err) {
      trimlyAlert('Report failed', sanitizeDiagnosticText(err));
    }
  };

  return (
    <ModalSheet visible={visible} onClose={onClose} title="Salon Performance" subtitle={shopName}>
      {loading ? (
        <View style={{ paddingVertical: 28, alignItems: 'center' }}>
          <ActivityIndicator size="small" color="#C9A968" />
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <View style={styles.heroCard}>
            <View style={{ flex: 1 }}>
              <AppText variant="micro" weight="800" style={{ color: '#C9A968' }}>
                TRIMMLY SCORE
              </AppText>
              <AppText variant="heading" weight="800" style={{ color: '#FFFFFF' }}>
                {scoreRow?.trimly_score != null
                  ? `${Math.round(Number(scoreRow.trimly_score))}%`
                  : '—'}
              </AppText>
              <AppText variant="caption" style={{ color: '#FAF8F3' }}>
                {String(scoreRow?.classification ?? 'New Salon')} •{' '}
                {Number(scoreRow?.verified_review_count ?? 0)} verified reviews
              </AppText>
            </View>
          </View>

          <Card>
            <AppText variant="body" weight="700" style={{ marginBottom: 8 }}>
              Customer Retention & Reliability
            </AppText>
            <View style={styles.grid}>
              {[
                { label: 'Unique Customers', val: String(scoreRow?.unique_customers ?? 0) },
                { label: 'Repeat Customers', val: String(scoreRow?.repeat_customers ?? 0) },
                {
                  label: 'Repeat Ratio',
                  val:
                    scoreRow?.repeat_customer_ratio != null
                      ? `${Math.round(Number(scoreRow.repeat_customer_ratio))}%`
                      : '—'
                },
                {
                  label: 'Returning Share',
                  val:
                    scoreRow?.returning_customer_share != null
                      ? `${Math.round(Number(scoreRow.returning_customer_share))}%`
                      : '—'
                },
                {
                  label: 'Avg Wait',
                  val:
                    scoreRow?.avg_wait_minutes != null
                      ? `${Math.round(Number(scoreRow.avg_wait_minutes))}m`
                      : '—'
                },
                {
                  label: 'Booking Reliability',
                  val:
                    scoreRow?.booking_reliability_pct != null
                      ? `${Math.round(Number(scoreRow.booking_reliability_pct))}%`
                      : '—'
                }
              ].map(m => (
                <View
                  key={m.label}
                  style={[styles.cell, tileSize, { backgroundColor: theme.colors.surfaceMuted }]}
                >
                  <AppText variant="subheading" weight="800">
                    {m.val}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    {m.label}
                  </AppText>
                </View>
              ))}
            </View>
          </Card>

          <Card>
            <AppText variant="body" weight="700" style={{ marginBottom: 8 }}>
              Verified Customer Reviews
            </AppText>
            {reviews.length === 0 ? (
              <AppText variant="caption" color="secondary">
                No verified reviews yet.
              </AppText>
            ) : (
              <View style={{ gap: 10 }}>
                {reviews.map(rev => (
                  <View key={rev.id} style={[styles.revCard, { borderColor: theme.colors.border }]}>
                    <View style={styles.revHeader}>
                      <View
                        style={styles.starsRow}
                        accessibilityLabel={`${rev.rating} out of 5 stars`}
                      >
                        {[1, 2, 3, 4, 5].map(idx => {
                          const filled = idx <= Math.max(0, Math.min(5, Math.round(rev.rating)));
                          return (
                            <Ionicons
                              key={idx}
                              name={filled ? 'star' : 'star-outline'}
                              size={14}
                              color={filled ? theme.colors.accent : theme.colors.textMuted}
                            />
                          );
                        })}
                      </View>
                      <AppText variant="micro" color="secondary">
                        {new Date(rev.created_at).toLocaleDateString()}
                      </AppText>
                    </View>
                    {rev.comment ? (
                      <AppText variant="caption" style={{ marginTop: 4 }}>
                        {rev.comment}
                      </AppText>
                    ) : null}
                    {rev.owner_reply ? (
                      <View
                        style={[styles.replyBox, { backgroundColor: theme.colors.surfaceMuted }]}
                      >
                        <AppText variant="micro" weight="700">
                          Your reply:
                        </AppText>
                        <AppText variant="caption">{rev.owner_reply}</AppText>
                      </View>
                    ) : (
                      <View style={{ gap: 6, marginTop: 6 }}>
                        <Input
                          placeholder="Write a public reply..."
                          value={replyDrafts[rev.id] ?? ''}
                          onChangeText={t => setReplyDrafts(prev => ({ ...prev, [rev.id]: t }))}
                        />
                        <View style={styles.replyActions}>
                          <Button
                            label="Post Reply"
                            size="sm"
                            loading={savingId === rev.id}
                            onPress={() => void handleReply(rev.id)}
                          />
                          <Button
                            label="Report"
                            size="sm"
                            variant="outline"
                            onPress={() => void handleReportReview(rev.queue_id)}
                          />
                        </View>
                      </View>
                    )}
                  </View>
                ))}
              </View>
            )}
          </Card>
        </View>
      )}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: '#381B15',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#C9A968'
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { padding: 10, borderRadius: 10, gap: 2 },
  revCard: { paddingTop: 8, borderTopWidth: 1 },
  revHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6
  },
  starsRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  replyActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  replyBox: { marginTop: 6, padding: 8, borderRadius: 8 }
});
