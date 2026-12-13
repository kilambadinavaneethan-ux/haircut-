import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { getSupabaseClient, type QueueEntryWithDetails } from '@quickcut/shared';
import { Button, Input, AppText, FilterChips } from '@quickcut/ui';

export function Review({
  entry
}: {
  entry: QueueEntryWithDetails & {
    shop_reviews?: { rating: number; comment?: string | null } | null;
  };
}) {
  const [saved, setSaved] = useState<{ rating: number; comment: string } | null>(
    entry.shop_reviews?.rating
      ? { rating: entry.shop_reviews.rating, comment: entry.shop_reviews.comment ?? '' }
      : null
  );
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(saved ? String(saved.rating) : '');
  const [comment, setComment] = useState(saved?.comment ?? '');
  const [busy, setBusy] = useState(false);

  if (saved && !editing) {
    return (
      <View style={{ gap: 6 }}>
        <AppText>
          Your rating · {saved.rating}/5{saved.comment ? ` · "${saved.comment}"` : ''}
        </AppText>
        <Button
          label="Edit Review"
          size="sm"
          variant="outline"
          onPress={() => {
            setRating(String(saved.rating));
            setComment(saved.comment);
            setEditing(true);
          }}
        />
      </View>
    );
  }

  async function submit() {
    setBusy(true);
    try {
      if (saved) {
        const { error } = await getSupabaseClient()
          .from('shop_reviews')
          .update({
            rating: Number(rating),
            comment: comment.trim() || null,
            updated_at: new Date().toISOString()
          } as never)
          .eq('queue_id', entry.id);
        if (error) throw error;
      } else {
        const { error } = await getSupabaseClient()
          .from('shop_reviews')
          .insert({
            queue_id: entry.id,
            shop_id: entry.shop_id,
            rating: Number(rating),
            comment: comment.trim() || null
          } as never);
        if (error) throw error;
      }
      setSaved({ rating: Number(rating), comment: comment.trim() });
      setEditing(false);
    } catch {
      Alert.alert(
        'Unable to save review',
        'Refresh your history and check if this visit is eligible.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AppText>{saved ? 'Update your review' : 'Rate this visit out of 5'}</AppText>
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
          <Button
            label={saved ? 'Save' : 'Post review'}
            loading={busy}
            disabled={busy}
            onPress={() => void submit()}
          />
          {editing ? (
            <Button label="Cancel" variant="ghost" size="sm" onPress={() => setEditing(false)} />
          ) : null}
        </>
      ) : null}
    </>
  );
}
