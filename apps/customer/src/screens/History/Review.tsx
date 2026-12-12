import React, { useState } from 'react';
import { Alert } from 'react-native';
import { getSupabaseClient, type QueueEntryWithDetails } from '@quickcut/shared';
import { Button, Input, AppText, FilterChips } from '@quickcut/ui';
export function Review({
  entry
}: {
  entry: QueueEntryWithDetails & { shop_reviews?: { rating: number } | null };
}) {
  const [rating, setRating] = useState('');
  const [comment, setComment] = useState('');
  const [saved, setSaved] = useState(entry.shop_reviews?.rating);
  const [busy, setBusy] = useState(false);
  if (saved) return <AppText>Your rating · {saved}/5</AppText>;
  async function submit() {
    setBusy(true);
    try {
      const { error } = await getSupabaseClient()
        .from('shop_reviews')
        .insert({
          queue_id: entry.id,
          shop_id: entry.shop_id,
          rating: Number(rating),
          comment: comment.trim() || null
        } as never);
      if (error) throw error;
      setSaved(Number(rating));
    } catch {
      Alert.alert(
        'Unable to post review',
        'Refresh your history and check if this visit has already been reviewed.'
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppText>Rate this visit out of 5</AppText>
      <FilterChips
        scrollable
        options={['1', '2', '3', '4', '5'].map(key => ({ key, label: key + ' ★' }))}
        value={rating}
        onChange={setRating}
      />
      {rating ? (
        <>
          <Input
            label="Review (optional, visible to other customers)"
            value={comment}
            onChangeText={setComment}
            maxLength={1000}
            multiline
          />
          <Button label="Post review" loading={busy} disabled={busy} onPress={submit} />
        </>
      ) : null}
    </>
  );
}
