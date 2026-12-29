type PreviousVisit = { status: string; shop_id: string; service?: { name?: string | null } | null };
type Listing = { id: string; serviceNames?: readonly string[] };
function normalized(s: string) {
  return s.toLowerCase().trim().replace(/\s+/g, ' ');
}
/** Use newest completed visits only. Recommendations always state their matching service. */
export function visitDiscovery<T extends Listing>(
  history: readonly PreviousVisit[],
  shops: readonly T[]
) {
  const visited = new Set<string>();
  const services = new Set<string>();
  for (const row of history) {
    if (row.status !== 'completed') continue;
    visited.add(row.shop_id);
    if (row.service?.name?.trim()) services.add(normalized(row.service.name));
  }
  const byId = new Map(shops.map(shop => [shop.id, shop]));
  const recent = Array.from(visited)
    .flatMap(id => {
      const s = byId.get(id);
      return s ? [s] : [];
    })
    .slice(0, 5);
  const recommended = shops
    .flatMap(shop => {
      if (visited.has(shop.id)) return [];
      const service = shop.serviceNames?.find(name => services.has(normalized(name)));
      return service ? [{ shop, service }] : [];
    })
    .slice(0, 5);
  return { recent, recommended };
}
