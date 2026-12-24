import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { CustomerAnimationPreferences } from './animationConfig';
import {
  QueueTicketAnimation,
  type QueueTicketAnimationPayload
} from './QueueTicketAnimation';
import {
  ReceiptPrinterAnimation,
  type ReceiptPrinterAnimationPayload
} from './ReceiptPrinterAnimation';
import {
  ScissorCutAnimation,
  type ScissorCutAnimationPayload
} from './ScissorCutAnimation';
import { claimAnimationEventOnce } from './useAnimationEventGuard';
import { useAnimationPreferencesState } from './useAnimationPreferences';
import {
  WalletCoinAnimation,
  type WalletCoinAnimationPayload
} from './WalletCoinAnimation';

type QueuedAnimationItem =
  | { type: 'queue_ticket'; payload: QueueTicketAnimationPayload; onTrack?: () => void; onDetails?: () => void }
  | { type: 'scissor_cut'; payload: ScissorCutAnimationPayload; onRate?: () => void; onReceipt?: () => void }
  | { type: 'wallet_coin'; payload: WalletCoinAnimationPayload }
  | { type: 'receipt_print'; payload: ReceiptPrinterAnimationPayload; onViewBooking?: () => void };

export interface AnimationContextValue {
  preferences: CustomerAnimationPreferences;
  animationsActive: boolean;
  sparklesActive: boolean;
  effectiveReducedMotion: boolean;
  systemReducedMotion: boolean;
  updatePreferences: (patch: Partial<CustomerAnimationPreferences>) => void;
  enqueueQueueTicket: (
    payload: QueueTicketAnimationPayload,
    callbacks?: { onTrack?: () => void; onDetails?: () => void }
  ) => Promise<void>;
  enqueueScissorCut: (
    payload: ScissorCutAnimationPayload,
    callbacks?: { onRate?: () => void; onReceipt?: () => void }
  ) => Promise<void>;
  enqueueWalletCoin: (payload: WalletCoinAnimationPayload) => Promise<void>;
  enqueueReceiptPrint: (
    payload: ReceiptPrinterAnimationPayload,
    callbacks?: { onViewBooking?: () => void }
  ) => Promise<void>;
  clearQueue: () => void;
}

const AnimationContext = createContext<AnimationContextValue | null>(null);

export function AnimationProvider({ children }: { children: React.ReactNode }) {
  const {
    preferences,
    systemReducedMotion,
    effectiveReducedMotion,
    animationsActive,
    sparklesActive,
    updatePreferences
  } = useAnimationPreferencesState();

  const [queue, setQueue] = useState<QueuedAnimationItem[]>([]);
  const active = queue[0] ?? null;

  const shiftQueue = useCallback(() => {
    setQueue(prev => prev.slice(1));
  }, []);

  const pushUnique = useCallback((item: QueuedAnimationItem) => {
    setQueue(prev => {
      if (prev.some(p => p.type === item.type && p.payload.eventId === item.payload.eventId)) {
        return prev;
      }
      return [...prev, item];
    });
  }, []);

  const enqueueQueueTicket = useCallback<AnimationContextValue['enqueueQueueTicket']>(
    async (payload, callbacks) => {
      if (!preferences.premiumAnimations) return;
      const fresh = await claimAnimationEventOnce(`ticket:${payload.eventId}`);
      if (!fresh) return;
      pushUnique({
        type: 'queue_ticket',
        payload,
        onTrack: callbacks?.onTrack,
        onDetails: callbacks?.onDetails
      });
    },
    [preferences.premiumAnimations, pushUnique]
  );

  const enqueueScissorCut = useCallback<AnimationContextValue['enqueueScissorCut']>(
    async (payload, callbacks) => {
      if (!preferences.premiumAnimations) return;
      const fresh = await claimAnimationEventOnce(`scissor:${payload.eventId}`);
      if (!fresh) return;
      pushUnique({
        type: 'scissor_cut',
        payload,
        onRate: callbacks?.onRate,
        onReceipt: callbacks?.onReceipt
      });
    },
    [preferences.premiumAnimations, pushUnique]
  );

  const enqueueWalletCoin = useCallback<AnimationContextValue['enqueueWalletCoin']>(
    async payload => {
      if (!preferences.premiumAnimations || payload.addedPaise <= 0) return;
      const fresh = await claimAnimationEventOnce(`wallet:${payload.eventId}`);
      if (!fresh) return;
      pushUnique({ type: 'wallet_coin', payload });
    },
    [preferences.premiumAnimations, pushUnique]
  );

  const enqueueReceiptPrint = useCallback<AnimationContextValue['enqueueReceiptPrint']>(
    async (payload, callbacks) => {
      if (!preferences.premiumAnimations) return;
      const fresh = await claimAnimationEventOnce(`receipt:${payload.eventId}`);
      if (!fresh) return;
      pushUnique({
        type: 'receipt_print',
        payload,
        onViewBooking: callbacks?.onViewBooking
      });
    },
    [preferences.premiumAnimations, pushUnique]
  );

  const clearQueue = useCallback(() => setQueue([]), []);

  const value = useMemo<AnimationContextValue>(
    () => ({
      preferences,
      animationsActive,
      sparklesActive,
      effectiveReducedMotion,
      systemReducedMotion,
      updatePreferences,
      enqueueQueueTicket,
      enqueueScissorCut,
      enqueueWalletCoin,
      enqueueReceiptPrint,
      clearQueue
    }),
    [
      animationsActive,
      clearQueue,
      effectiveReducedMotion,
      enqueueQueueTicket,
      enqueueReceiptPrint,
      enqueueScissorCut,
      enqueueWalletCoin,
      preferences,
      sparklesActive,
      systemReducedMotion,
      updatePreferences
    ]
  );

  return (
    <AnimationContext.Provider value={value}>
      {children}

      {/* Serialized single active full-screen animation — never overlaps */}
      <QueueTicketAnimation
        visible={active?.type === 'queue_ticket'}
        payload={active?.type === 'queue_ticket' ? active.payload : null}
        animationsActive={animationsActive}
        sparklesActive={sparklesActive}
        hapticsEnabled={preferences.hapticsEnabled}
        onTrackQueue={() => {
          const cb = active?.type === 'queue_ticket' ? active.onTrack : undefined;
          shiftQueue();
          cb?.();
        }}
        onViewDetails={() => {
          const cb = active?.type === 'queue_ticket' ? active.onDetails : undefined;
          shiftQueue();
          cb?.();
        }}
        onDone={shiftQueue}
      />

      <ScissorCutAnimation
        visible={active?.type === 'scissor_cut'}
        payload={active?.type === 'scissor_cut' ? active.payload : null}
        animationsActive={animationsActive}
        sparklesActive={sparklesActive}
        hapticsEnabled={preferences.hapticsEnabled}
        onRateExperience={() => {
          const cb = active?.type === 'scissor_cut' ? active.onRate : undefined;
          shiftQueue();
          cb?.();
        }}
        onViewReceipt={() => {
          const cb = active?.type === 'scissor_cut' ? active.onReceipt : undefined;
          shiftQueue();
          cb?.();
        }}
        onDone={shiftQueue}
      />

      <WalletCoinAnimation
        visible={active?.type === 'wallet_coin'}
        payload={active?.type === 'wallet_coin' ? active.payload : null}
        animationsActive={animationsActive}
        sparklesActive={sparklesActive}
        hapticsEnabled={preferences.hapticsEnabled}
        onDone={shiftQueue}
      />

      <ReceiptPrinterAnimation
        visible={active?.type === 'receipt_print'}
        payload={active?.type === 'receipt_print' ? active.payload : null}
        animationsActive={animationsActive}
        hapticsEnabled={preferences.hapticsEnabled}
        onViewBooking={() => {
          const cb = active?.type === 'receipt_print' ? active.onViewBooking : undefined;
          shiftQueue();
          cb?.();
        }}
        onDone={shiftQueue}
      />
    </AnimationContext.Provider>
  );
}

export function useTrimlyAnimations(): AnimationContextValue {
  const ctx = useContext(AnimationContext);
  if (!ctx) {
    throw new Error('useTrimlyAnimations must be used inside AnimationProvider');
  }
  return ctx;
}

export function useTrimlyAnimationsOptional(): AnimationContextValue | null {
  return useContext(AnimationContext);
}
