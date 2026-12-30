import { useCallback, useEffect, useState } from 'react';
import type {
  CustomerWallet,
  WalletCreditGrant,
  WalletGiftCard,
  WalletLedgerEntry,
  WalletSettings
} from '@quickcut/shared';
import {
  DEFAULT_WALLET_SETTINGS,
  fetchCustomerGiftCards,
  fetchCustomerWalletBundle,
  fetchWalletTransactions
} from '../services/walletService';

const PAGE_SIZE = 20;

export function useCustomerWallet(customerId: string | undefined) {
  const [wallet, setWallet] = useState<CustomerWallet | null>(null);
  const [settings, setSettings] = useState<WalletSettings>(DEFAULT_WALLET_SETTINGS);
  const [activeGrants, setActiveGrants] = useState<WalletCreditGrant[]>([]);
  const [giftCards, setGiftCards] = useState<WalletGiftCard[]>([]);
  const [transactions, setTransactions] = useState<WalletLedgerEntry[]>([]);
  const [loadingWallet, setLoadingWallet] = useState(false);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const loadWallet = useCallback(async () => {
    if (!customerId) {
      setWallet(null);
      setTransactions([]);
      setActiveGrants([]);
      setGiftCards([]);
      setWalletError(null);
      return;
    }

    setLoadingWallet(true);
    setWalletError(null);
    try {
      const [bundle, txns, cards] = await Promise.all([
        fetchCustomerWalletBundle(customerId),
        fetchWalletTransactions(customerId, { limit: PAGE_SIZE, offset: 0, category: 'all' }),
        fetchCustomerGiftCards(customerId).catch(() => [])
      ]);
      setWallet(bundle.wallet);
      setSettings(bundle.settings);
      setActiveGrants(bundle.activeGrants);
      setGiftCards(cards);
      setTransactions(txns);
      setHasMore(txns.length === PAGE_SIZE);
    } catch (err) {
      setWalletError(
        err instanceof Error ? err.message : 'Unable to load your Trimmly Wallet right now.'
      );
    } finally {
      setLoadingWallet(false);
    }
  }, [customerId]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const loadMoreTransactions = useCallback(
    async (category: 'all' | 'cash' | 'credits' = 'all') => {
      if (!customerId || loadingTransactions || !hasMore) return;
      setLoadingTransactions(true);
      try {
        const next = await fetchWalletTransactions(customerId, {
          limit: PAGE_SIZE,
          offset: transactions.length,
          category
        });
        setTransactions(prev => [...prev, ...next]);
        setHasMore(next.length === PAGE_SIZE);
      } catch {
        // Preserve existing list on pagination error
      } finally {
        setLoadingTransactions(false);
      }
    },
    [customerId, hasMore, loadingTransactions, transactions.length]
  );

  return {
    wallet,
    settings,
    activeGrants,
    giftCards,
    transactions,
    loadingWallet,
    loadingTransactions,
    walletError,
    hasMore,
    refreshWallet: loadWallet,
    loadMoreTransactions
  };
}
