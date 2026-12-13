import React, { useState, useEffect } from 'react';
import { Alert } from 'react-native';
import { AppText, Button, Card } from '@quickcut/ui';
import { getSupabaseClient } from '@quickcut/shared';

type Review = {
  queue_id: string;
  customer_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at: string;
  moderation_status: string;
};

export function ShopReviews({ shopId }: { shopId: string }) {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const { data, error } = await getSupabaseClient().rpc(
          'get_shop_reviews' as never,
          { p_shop_id: shopId } as never
        );
        if (error) throw error;
        if (alive) setReviews(data as Review[] | null);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [shopId]);

  async function handleReport(queueId: string) {
    try {
      const { error } = await getSupabaseClient().rpc(
        'report_shop_review' as never,
        { p_queue_id: queueId, p_reason: 'Inappropriate content reported by customer' } as never
      );
      if (error) throw error;
      setReportedIds(prev => ({ ...prev, [queueId]: true }));
      Alert.alert('Reported', 'Thank you. Our moderation team will review this feedback.');
    } catch {
      Alert.alert('Report failed', 'Could not report review right now.');
    }
  }

  if (failed) return <AppText>Reviews unavailable</AppText>;
  if (!reviews) return <AppText>Loading reviews…</AppText>;
  if (!reviews.length) return <AppText>No reviews yet</AppText>;

  return (
    <>
      <AppText weight="700">
        Latest verified visits ·{' '}
        {(reviews.reduce((n, r) => n + r.rating, 0) / reviews.length).toFixed(1)}/5 (
        {reviews.length})
      </AppText>
      {reviews.map((r, index) => (
        <Card key={r.queue_id || r.created_at + index}>
          <AppText weight="700">
            {r.rating}/5 · {new Date(r.created_at).toLocaleDateString()}
          </AppText>
          {r.comment ? <AppText>{r.comment}</AppText> : null}
          {r.queue_id && !reportedIds[r.queue_id] ? (
            <Button
              label="Report Review"
              size="sm"
              variant="ghost"
              onPress={() => void handleReport(r.queue_id)}
            />
          ) : reportedIds[r.queue_id] ? (
            <AppText variant="micro" color="muted">
              Reported for moderation
            </AppText>
          ) : null}
        </Card>
      ))}
    </>
  );
}
