import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import type { CustomerAnimationPreferences } from './animationConfig';
import { QueueTicketAnimation, type QueueTicketAnimationPayload } from './QueueTicketAnimation';
import {
  ReceiptPrinterAnimation,
  type ReceiptPrinterAnimationPayload
} from './ReceiptPrinterAnimation';
import { ScissorCutAnimation, type ScissorCutAnimationPayload } from './ScissorCutAnimation';
import {
  claimAnimationEventOnce,
  getAnimationEventGuardEpoch,
  setAnimationEventGuardCustomer
} from './useAnimationEventGuard';
import { useAnimationPreferencesState } from './useAnimationPreferences';
import { WalletCoinAnimation, type WalletCoinAnimationPayload } from './WalletCoinAnimation';

type QueuedAnimationItem =
  | {
      type: 'queue_ticket';
      payload: QueueTicketAnimationPayload;
      onTrack?: () => void;
      onDetails?: () => void;
    }
  | {
      type: 'scissor_cut';
      payload: ScissorCutAnimationPayload;
      onRate?: () => void;
      onReceipt?: () => void;
    }
  | { type: 'wallet_coin'; payload: WalletCoinAnimationPayload }
  | { type: 'receipt_print'; payload: ReceiptPrinterAnimationPayload; onViewBooking?: () => void };

export interface AnimationContextValue {
  preferences: CustomerAnimationPreferences;
  preferencesLoaded: boolean;
  animationsActive: boolean;
  sparklesActive: boolean;
  effectiveReducedMotion: boolean;
  systemReducedMotion: boolean;
  updatePreferences: (patch: Partial<CustomerAnimationPreferences>) => void;
  setActiveCustomerId: (customerId: string | null | undefined) => void;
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
    loaded: preferencesLoaded,
    systemReducedMotion,
    effectiveReducedMotion,
    animationsActive,
    sparklesActive,
    updatePreferences
  } = useAnimationPreferencesState();

  const [queue, setQueue] = useState<QueuedAnimationItem[]>([]);
  const active = queue[0] ?? null;

  // Always read latest preferences/loaded state across async cold-start calls
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const loadedRef = useRef(preferencesLoaded);
  loadedRef.current = preferencesLoaded;
  const activeCustomerRef = useRef<string | null>(null);
  const deferredCallsRef = useRef<Array<() => void>>([]);
  const lastDismissedKeyRef = useRef<string | null>(null);

  // Flush any events that arrived during cold start strictly AFTER preferences load
  useEffect(() => {
    if (!preferencesLoaded) return;
    if (deferredCallsRef.current.length === 0) return;
    const pending = deferredCallsRef.current.splice(0);
    for (const run of pending) {
      run();
    }
  }, [preferencesLoaded]);

  // If user disables premiumAnimations, drop queued items immediately
  useEffect(() => {
    if (preferencesLoaded && !preferences.premiumAnimations) {
      setQueue([]);
    }
  }, [preferences.premiumAnimations, preferencesLoaded]);

  const setActiveCustomerId = useCallback((customerId: string | null | undefined) => {
    const clean = customerId && customerId.trim() ? customerId.trim() : null;
    if (activeCustomerRef.current === clean) return;
    activeCustomerRef.current = clean;
    deferredCallsRef.current = [];
    setQueue([]);
    setAnimationEventGuardCustomer(clean);
  }, []);

  const shiftQueueFor = useCallback(
    (expectedType?: QueuedAnimationItem['type'], expectedId?: string) => {
      if (expectedType && expectedId) {
        const key = `${expectedType}:${expectedId}`;
        if (lastDismissedKeyRef.current === key) return;
        lastDismissedKeyRef.current = key;
      }
      setQueue(prev => {
        if (prev.length === 0) return prev;
        if (expectedType && expectedId) {
          if (prev[0].type !== expectedType || prev[0].payload.eventId !== expectedId) {
            return prev;
          }
        }
        return prev.slice(1);
      });
    },
    []
  );

  const pushUnique = useCallback((item: QueuedAnimationItem) => {
    setQueue(prev => {
      if (prev.some(p => p.type === item.type && p.payload.eventId === item.payload.eventId)) {
        return prev;
      }
      return [...prev, item];
    });
  }, []);

  const runAfterPrefsLoaded = useCallback(
    async (guardKey: string, factory: () => QueuedAnimationItem): Promise<void> => {
      const epoch = getAnimationEventGuardEpoch();

      const execute = async () => {
        if (epoch !== getAnimationEventGuardEpoch()) return;
        if (!prefsRef.current.premiumAnimations) return;
        const fresh = await claimAnimationEventOnce(guardKey, epoch);
        if (!fresh || epoch !== getAnimationEventGuardEpoch()) return;
        if (!prefsRef.current.premiumAnimations) return;
        pushUnique(factory());
      };

      if (!loadedRef.current) {
        deferredCallsRef.current.push(() => {
          void execute();
        });
        return;
      }
      await execute();
    },
    [pushUnique]
  );

  const enqueueQueueTicket = useCallback<AnimationContextValue['enqueueQueueTicket']>(
    async (payload, callbacks) => {
      await runAfterPrefsLoaded(`ticket:${payload.eventId}`, () => ({
        type: 'queue_ticket',
        payload,
        onTrack: callbacks?.onTrack,
        onDetails: callbacks?.onDetails
      }));
    },
    [runAfterPrefsLoaded]
  );

  const enqueueScissorCut = useCallback<AnimationContextValue['enqueueScissorCut']>(
    async (payload, callbacks) => {
      await runAfterPrefsLoaded(`scissor:${payload.eventId}`, () => ({
        type: 'scissor_cut',
        payload,
        onRate: callbacks?.onRate,
        onReceipt: callbacks?.onReceipt
      }));
    },
    [runAfterPrefsLoaded]
  );

  const enqueueWalletCoin = useCallback<AnimationContextValue['enqueueWalletCoin']>(
    async payload => {
      if (!Number.isFinite(payload.addedPaise) || payload.addedPaise <= 0) return;
      await runAfterPrefsLoaded(`wallet:${payload.eventId}`, () => ({
        type: 'wallet_coin',
        payload
      }));
    },
    [runAfterPrefsLoaded]
  );

  const enqueueReceiptPrint = useCallback<AnimationContextValue['enqueueReceiptPrint']>(
    async (payload, callbacks) => {
      await runAfterPrefsLoaded(`receipt:${payload.eventId}`, () => ({
        type: 'receipt_print',
        payload,
        onViewBooking: callbacks?.onViewBooking
      }));
    },
    [runAfterPrefsLoaded]
  );

  const clearQueue = useCallback(() => {
    deferredCallsRef.current = [];
    lastDismissedKeyRef.current = null;
    setQueue([]);
  }, []);

  const value = useMemo<AnimationContextValue>(
    () => ({
      preferences,
      preferencesLoaded,
      animationsActive,
      sparklesActive,
      effectiveReducedMotion,
      systemReducedMotion,
      updatePreferences,
      setActiveCustomerId,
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
      preferencesLoaded,
      setActiveCustomerId,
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
          const id = active?.type === 'queue_ticket' ? active.payload.eventId : undefined;
          const cb = active?.type === 'queue_ticket' ? active.onTrack : undefined;
          shiftQueueFor('queue_ticket', id);
          cb?.();
        }}
        onViewDetails={() => {
          const id = active?.type === 'queue_ticket' ? active.payload.eventId : undefined;
          const cb = active?.type === 'queue_ticket' ? active.onDetails : undefined;
          shiftQueueFor('queue_ticket', id);
          cb?.();
        }}
        onDone={() => {
          const id = active?.type === 'queue_ticket' ? active.payload.eventId : undefined;
          shiftQueueFor('queue_ticket', id);
        }}
      />

      <ScissorCutAnimation
        visible={active?.type === 'scissor_cut'}
        payload={active?.type === 'scissor_cut' ? active.payload : null}
        animationsActive={animationsActive}
        sparklesActive={sparklesActive}
        hapticsEnabled={preferences.hapticsEnabled}
        onRateExperience={() => {
          const id = active?.type === 'scissor_cut' ? active.payload.eventId : undefined;
          const cb = active?.type === 'scissor_cut' ? active.onRate : undefined;
          shiftQueueFor('scissor_cut', id);
          cb?.();
        }}
        onViewReceipt={() => {
          const id = active?.type === 'scissor_cut' ? active.payload.eventId : undefined;
          const cb = active?.type === 'scissor_cut' ? active.onReceipt : undefined;
          shiftQueueFor('scissor_cut', id);
          cb?.();
        }}
        onDone={() => {
          const id = active?.type === 'scissor_cut' ? active.payload.eventId : undefined;
          shiftQueueFor('scissor_cut', id);
        }}
      />

      <WalletCoinAnimation
        visible={active?.type === 'wallet_coin'}
        payload={active?.type === 'wallet_coin' ? active.payload : null}
        animationsActive={animationsActive}
        sparklesActive={sparklesActive}
        hapticsEnabled={preferences.hapticsEnabled}
        onDone={() => {
          const id = active?.type === 'wallet_coin' ? active.payload.eventId : undefined;
          shiftQueueFor('wallet_coin', id);
        }}
      />

      <ReceiptPrinterAnimation
        visible={active?.type === 'receipt_print'}
        payload={active?.type === 'receipt_print' ? active.payload : null}
        animationsActive={animationsActive}
        hapticsEnabled={preferences.hapticsEnabled}
        onViewBooking={() => {
          const id = active?.type === 'receipt_print' ? active.payload.eventId : undefined;
          const cb = active?.type === 'receipt_print' ? active.onViewBooking : undefined;
          shiftQueueFor('receipt_print', id);
          cb?.();
        }}
        onDone={() => {
          const id = active?.type === 'receipt_print' ? active.payload.eventId : undefined;
          shiftQueueFor('receipt_print', id);
        }}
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
