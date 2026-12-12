import React, { useState, useEffect } from 'react';
import { AppText, Card } from '@quickcut/ui';
import { getSupabaseClient } from '@quickcut/shared';
type Review = { rating: number; comment: string | null; created_at: string };
export function ShopReviews({ shopId }: { shopId: string }) {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [failed, setFailed] = useState(false);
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
        <Card key={r.created_at + index}>
          <AppText weight="700">
            {r.rating}/5 · {new Date(r.created_at).toLocaleDateString()}
          </AppText>
          {r.comment ? <AppText>{r.comment}</AppText> : null}
        </Card>
      ))}
    </>
  );
}
