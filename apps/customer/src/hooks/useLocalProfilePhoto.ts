import { useCallback, useEffect, useState } from 'react';
import type { ProfilePhotoSourceType } from '@quickcut/shared';
import {
  type LocalPhotoPickResult,
  LocalProfilePhotoService,
  type ResolvedProfilePhotoState
} from '../services/localProfilePhotoService';

type PhotoListener = (state: ResolvedProfilePhotoState) => void;
const listenersByUser = new Map<string, Set<PhotoListener>>();

const EMPTY_STATE: ResolvedProfilePhotoState = {
  uri: null,
  source: 'initials',
  hasCustomPhoto: false,
  hasGooglePhoto: false
};

function subscribeUserPhoto(userId: string, listener: PhotoListener): () => void {
  const set = listenersByUser.get(userId) ?? new Set<PhotoListener>();
  set.add(listener);
  listenersByUser.set(userId, set);
  return () => {
    const current = listenersByUser.get(userId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) listenersByUser.delete(userId);
  };
}

function broadcastUserPhoto(userId: string, state: ResolvedProfilePhotoState): void {
  const set = listenersByUser.get(userId);
  if (!set) return;
  for (const listener of set) {
    listener(state);
  }
}

export function useLocalProfilePhoto(userId?: string | null, googleAvatarUrl?: string | null) {
  const [photoState, setPhotoState] = useState<ResolvedProfilePhotoState>(EMPTY_STATE);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [updatingPhoto, setUpdatingPhoto] = useState(false);

  useEffect(() => {
    // Clear immediately on logout or account switch so another account's photo never flashes
    setPhotoState(EMPTY_STATE);
    if (!userId) return;

    let alive = true;
    const unsubscribe = subscribeUserPhoto(userId, next => {
      if (alive) setPhotoState(next);
    });

    setLoadingPhoto(true);
    void LocalProfilePhotoService.resolveActiveProfilePhoto(userId, googleAvatarUrl)
      .then(resolved => {
        if (alive) setPhotoState(resolved);
      })
      .finally(() => {
        if (alive) setLoadingPhoto(false);
      });

    return () => {
      alive = false;
      unsubscribe();
    };
  }, [userId, googleAvatarUrl]);

  const pickAndSavePhoto = useCallback(
    async (source: 'camera' | 'gallery'): Promise<LocalPhotoPickResult> => {
      if (!userId) throw new Error('Please sign in to update your profile photo.');
      setUpdatingPhoto(true);
      try {
        const res = await LocalProfilePhotoService.pickAndSaveProfilePhoto(userId, source);
        if (res.status === 'saved') {
          const nextState: ResolvedProfilePhotoState = {
            uri: res.uri,
            source: 'custom',
            hasCustomPhoto: true,
            hasGooglePhoto: photoState.hasGooglePhoto
          };
          setPhotoState(nextState);
          broadcastUserPhoto(userId, nextState);
        }
        return res;
      } finally {
        setUpdatingPhoto(false);
      }
    },
    [photoState.hasGooglePhoto, userId]
  );

  const removeCustomPhoto = useCallback(async () => {
    if (!userId) return;
    setUpdatingPhoto(true);
    try {
      await LocalProfilePhotoService.removeProfilePhoto(userId);
      const nextState = await LocalProfilePhotoService.resolveActiveProfilePhoto(
        userId,
        googleAvatarUrl
      );
      setPhotoState(nextState);
      broadcastUserPhoto(userId, nextState);
    } finally {
      setUpdatingPhoto(false);
    }
  }, [googleAvatarUrl, userId]);

  const restoreGooglePhoto = useCallback(async () => {
    if (!userId) return;
    setUpdatingPhoto(true);
    try {
      await LocalProfilePhotoService.removeProfilePhoto(userId);
      const nextState = await LocalProfilePhotoService.resolveActiveProfilePhoto(
        userId,
        googleAvatarUrl
      );
      setPhotoState(nextState);
      broadcastUserPhoto(userId, nextState);
    } finally {
      setUpdatingPhoto(false);
    }
  }, [googleAvatarUrl, userId]);

  const clearOnMissingOrCorrupt = useCallback(() => {
    if (!userId) {
      setPhotoState(EMPTY_STATE);
      return;
    }
    void LocalProfilePhotoService.resolveActiveProfilePhoto(userId, googleAvatarUrl).then(next => {
      const safeNext: ResolvedProfilePhotoState =
        next.uri === photoState.uri
          ? {
              uri: null,
              source: 'initials' as ProfilePhotoSourceType,
              hasCustomPhoto: false,
              hasGooglePhoto: false
            }
          : next;
      setPhotoState(safeNext);
      broadcastUserPhoto(userId, safeNext);
    });
  }, [googleAvatarUrl, photoState.uri, userId]);

  return {
    photoUri: photoState.uri,
    photoSource: photoState.source,
    hasCustomPhoto: photoState.hasCustomPhoto,
    hasGooglePhoto: photoState.hasGooglePhoto,
    loadingPhoto,
    updatingPhoto,
    pickAndSavePhoto,
    removePhoto: removeCustomPhoto,
    restoreGooglePhoto,
    clearOnMissingOrCorrupt
  };
}
