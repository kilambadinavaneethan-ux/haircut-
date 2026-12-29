import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { DISCOVERY_REFRESH_MS } from '../../constants/customer';
import { fetchApprovedShops, fetchShopsQueueSummary } from '../../services/shopsService';
import type { Coordinates, ShopWithQueueInfo } from '../../utils/geo';
import { queueSnapshot } from '../../utils/queueState';
import type { Viewport } from './mapResults';

type Catalog = { rows: ShopWithQueueInfo[]; warning?: string; time: number };
type Scope = { center: Coordinates | null; radius: number | null; bounds: Viewport | null };

function keyOf({ center, radius, bounds }: Scope) {
  if (bounds) return JSON.stringify([bounds.west, bounds.south, bounds.east, bounds.north]);
  if (radius === null) return 'all';
  return center ? [center.latitude, center.longitude, radius].join(':') : '';
}

async function withQueue(rows: ShopWithQueueInfo[], prior: ShopWithQueueInfo[]): Promise<Catalog> {
  const metrics = rows.length
    ? await fetchShopsQueueSummary(rows.map(s => s.id)).catch(() => null)
    : {};
  const byId = new Map(prior.map(shop => [shop.id, shop]));
  const time = Date.now();
  return {
    time,
    rows: rows.map(shop => ({
      ...shop,
      ...queueSnapshot(metrics?.[shop.id], byId.get(shop.id), time)
    })),
    warning: metrics ? undefined : 'Live waits unavailable.'
  };
}

// Per-screen cache. Changing chips, panning, changing selection or toggling List never starts a query.
export function useMapCatalog(
  seed: ShopWithQueueInfo[],
  scope: Scope,
  draft: number | null | undefined,
  enabled: boolean,
  poll: boolean
) {
  const cache = useRef(new Map<string, Catalog>());
  const pending = useRef(new Map<string, Promise<Catalog>>());
  const [revision, retry] = useState(0);
  const [current, setCurrent] = useState({ key: '', rows: seed, loading: true, warning: '' });
  const [preview, setPreview] = useState<{ key: string; rows: ShopWithQueueInfo[] | null }>({
    key: '',
    rows: null
  });
  const key = keyOf(scope);
  const draftScope = useMemo(
    () => ({ ...scope, radius: draft ?? null, bounds: null }),
    [scope, draft]
  );
  const draftKey = draft === undefined ? '' : keyOf(draftScope);
  const load = useCallback((target: Scope, refresh = false) => {
    const id = keyOf(target);
    const active = pending.current.get(id);
    if (active) return active;
    const cached = cache.current.get(id);
    if (cached && !refresh && Date.now() - cached.time < DISCOVERY_REFRESH_MS)
      return Promise.resolve(cached);
    const request = (async () => {
      const rows =
        cached && refresh
          ? cached.rows
          : await fetchApprovedShops(
              target.radius === null ? null : target.center,
              target.radius ?? 0,
              target.bounds
            );
      const entry = await withQueue(rows, cached?.rows ?? []);
      cache.current.delete(id);
      cache.current.set(id, entry);
      if (cache.current.size > 5) cache.current.delete(cache.current.keys().next().value!);
      return entry;
    })().finally(() => pending.current.delete(id));
    pending.current.set(id, request);
    return request;
  }, []);

  useEffect(() => {
    if (!key || !enabled) return;
    let cancelled = false;
    async function update(refresh: boolean) {
      try {
        const next = await load(scope, refresh);
        if (!cancelled)
          setCurrent({ key, rows: next.rows, warning: next.warning ?? '', loading: false });
      } catch {
        if (!cancelled)
          setCurrent(old => ({
            key,
            rows: old.rows.map(s => ({ ...s, stale: true })),
            warning: 'Couldn’t refresh salons. Check your connection.',
            loading: false
          }));
      }
    }
    const timer = setTimeout(() => void update(false), 150);
    const tick = () => {
      if (AppState.currentState === 'active') void update(true);
    };
    const interval = poll ? setInterval(tick, DISCOVERY_REFRESH_MS) : null;
    const sub = AppState.addEventListener('change', state => {
      if (
        state === 'active' &&
        poll &&
        Date.now() - (cache.current.get(key)?.time ?? 0) >= DISCOVERY_REFRESH_MS
      )
        tick();
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (interval) clearInterval(interval);
      sub.remove();
    };
  }, [key, scope, load, enabled, poll, revision]);

  useEffect(() => {
    if (!enabled || !draftKey || draftKey === key) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      load(draftScope)
        .then(entry => {
          if (!cancelled) setPreview({ key: draftKey, rows: entry.rows });
        })
        .catch(() => {
          if (!cancelled) setPreview({ key: draftKey, rows: null });
        });
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, draftKey, draftScope, key, load]);

  return {
    rows: current.rows,
    loading: !!key && (current.loading || current.key !== key),
    warning: current.key === key ? current.warning : '',
    preview:
      !draftKey || draftKey === key
        ? current.rows
        : draftKey === preview.key
          ? preview.rows
          : undefined,
    retry: () => {
      cache.current.delete(key);
      setCurrent(old => ({ ...old, loading: true, warning: '' }));
      retry(n => n + 1);
    }
  };
}
