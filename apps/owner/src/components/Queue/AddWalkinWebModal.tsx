import { readWalkinFee } from '../../utils/finance';
import React, { useEffect, useState } from 'react';
import {
  calculateMultiServiceSummary,
  type CustomerLookupMatch,
  PRIVATE_CUSTOMER_LABEL,
  searchShopCustomersByCode,
  type Service
} from '@quickcut/shared';
import { THEME } from '../../theme';
import { IconClose, IconPlus, IconUser } from '../Icons';

interface AddWalkinWebModalProps {
  visible: boolean;
  shopId: string;
  services: Service[];
  onClose: () => void;
  onAddWalkin: (submission: {
    guestName: string;
    serviceId: string;
    serviceIds?: string[];
    customerId?: string | null;
  }) => Promise<void>;
}

export function AddWalkinWebModal({
  visible,
  shopId,
  services,
  onClose,
  onAddWalkin
}: AddWalkinWebModalProps) {
  const activeServices = services.filter(s => s.is_active !== false);
  const serviceOptions = activeServices;

  const [lookupQuery, setLookupQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [matches, setMatches] = useState<CustomerLookupMatch[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerLookupMatch | null>(null);

  const [guestName, setGuestName] = useState('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setLookupQuery('');
      setMatches([]);
      setLookupError(null);
      setSelectedCustomer(null);
      setGuestName('');
      setErrorMessage(null);
      setSelectedServiceIds(serviceOptions[0]?.id ? [serviceOptions[0].id] : []);
    }
    // Reset only when modal opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible || !shopId || selectedCustomer) {
      setSearching(false);
      return;
    }

    const trimmed = lookupQuery.trim();
    if (trimmed.length < 2) {
      setMatches([]);
      setLookupError(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setLookupError(null);

    const timer = setTimeout(() => {
      void searchShopCustomersByCode(shopId, trimmed)
        .then(results => {
          if (cancelled) return;
          setMatches(results);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setMatches([]);
          setLookupError(err instanceof Error ? err.message : 'Customer search failed.');
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lookupQuery, selectedCustomer, shopId, visible]);

  const [fee, setFee] = useState<number | null>(null);
  useEffect(() => {
    let ignore = false;
    if (visible) {
      setFee(null);
      void readWalkinFee()
        .then(value => {
          if (!ignore) setFee(value);
        })
        .catch(() => {
          if (!ignore) setErrorMessage('Fee unavailable. Reopen to retry.');
        });
    }
    return () => {
      ignore = true;
    };
  }, [visible, shopId]);
  if (!visible) return null;
  const activeServiceIds =
    selectedServiceIds.length > 0
      ? selectedServiceIds
      : serviceOptions[0]?.id
        ? [serviceOptions[0].id]
        : [];
  const activeServiceId = activeServiceIds[0] || '';
  const selectedServiceObjects = serviceOptions.filter(s => activeServiceIds.includes(s.id));
  const summary = calculateMultiServiceSummary(selectedServiceObjects, fee ?? 0);
  const price = summary.serviceCount > 0 ? summary.finalServicePaise / 100 : undefined;

  const handleSelectCustomer = (match: CustomerLookupMatch) => {
    if (match.has_active_ticket) {
      setErrorMessage(
        `${match.full_name} (${match.customer_code}) already holds an active queue ticket.`
      );
      return;
    }
    setSelectedCustomer(match);
    setLookupQuery('');
    setMatches([]);
    setGuestName('');
    setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fee == null || price == null) return;
    if (!activeServiceId) {
      setErrorMessage('Please add an active service before enqueuing a walk-in.');
      return;
    }
    if (!selectedCustomer && !guestName.trim()) {
      setErrorMessage('Search by Customer ID or enter a guest name.');
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      if ((await readWalkinFee()) !== fee)
        throw new Error('Fee changed. Reopen to review the total.');
      await onAddWalkin({
        guestName: selectedCustomer
          ? selectedCustomer.hide_name_from_shop
            ? PRIVATE_CUSTOMER_LABEL
            : selectedCustomer.full_name
          : guestName.trim(),
        serviceId: activeServiceId,
        serviceIds: activeServiceIds,
        customerId: selectedCustomer?.id ?? null
      });
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not add walk-in customer.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 500 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 18
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: 18, color: THEME.colors.textPrimary }}>
              Add Walk-in Customer
            </h3>
            <p style={{ margin: '4px 0 0 0', fontSize: 13, color: THEME.colors.textSecondary }}>
              Search by Customer ID (e.g. QC-482910) or enter a guest name
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              backgroundColor: THEME.colors.bgSubtle,
              color: THEME.colors.textPrimary,
              borderRadius: THEME.radii.full,
              width: 34,
              height: 34,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <IconClose size={16} />
          </button>
        </div>

        <form
          onSubmit={e => void handleSubmit(e)}
          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          {errorMessage && (
            <div
              style={{
                backgroundColor: THEME.colors.status.errorBg,
                border: `1px solid ${THEME.colors.status.errorBorder}`,
                color: THEME.colors.status.error,
                borderRadius: THEME.radii.md,
                padding: '10px 12px',
                fontSize: 13,
                fontWeight: 600
              }}
            >
              {errorMessage}
            </div>
          )}

          {selectedCustomer ? (
            <div
              style={{
                backgroundColor: THEME.colors.bgSubtle,
                border: `1.5px solid ${THEME.colors.brandGold}`,
                borderRadius: THEME.radii.lg,
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      backgroundColor: THEME.colors.brandGoldLight,
                      border: `1px solid ${THEME.colors.brandGoldBorder}`,
                      color: THEME.colors.brandEspresso,
                      padding: '2px 8px',
                      borderRadius: THEME.radii.full
                    }}
                  >
                    {selectedCustomer.customer_code}
                  </span>
                  <span
                    style={{ fontSize: 11, fontWeight: 700, color: THEME.colors.status.success }}
                  >
                    Linked Customer
                  </span>
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, color: THEME.colors.textPrimary }}>
                  {selectedCustomer.full_name}
                </div>
                {selectedCustomer.phone && (
                  <div style={{ fontSize: 12, color: THEME.colors.textSecondary }}>
                    {selectedCustomer.phone}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedCustomer(null);
                  setErrorMessage(null);
                }}
                style={{
                  backgroundColor: THEME.colors.card,
                  border: `1px solid ${THEME.colors.border}`,
                  borderRadius: THEME.radii.full,
                  padding: '6px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  color: THEME.colors.textPrimary
                }}
              >
                Change
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 700,
                    color: THEME.colors.textSecondary,
                    marginBottom: 6
                  }}
                >
                  SEARCH BY CUSTOMER ID, NAME, OR PHONE
                </label>
                <input
                  type="text"
                  value={lookupQuery}
                  onChange={e => {
                    setLookupQuery(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="e.g. QC-482910, Rahul, or phone"
                  style={{ width: '100%' }}
                />
              </div>

              {searching && (
                <div style={{ fontSize: 12, color: THEME.colors.textMuted }}>
                  Searching customer accounts...
                </div>
              )}

              {lookupError && (
                <div style={{ fontSize: 12, color: THEME.colors.status.error }}>{lookupError}</div>
              )}

              {!searching &&
                lookupQuery.trim().length >= 2 &&
                matches.length === 0 &&
                !lookupError && (
                  <div style={{ fontSize: 12, color: THEME.colors.textMuted }}>
                    No registered customer matched &ldquo;{lookupQuery.trim()}&rdquo;. Enter a guest
                    name below instead.
                  </div>
                )}

              {matches.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    maxHeight: 190,
                    overflowY: 'auto'
                  }}
                >
                  {matches.map(match => (
                    <button
                      key={match.id}
                      type="button"
                      onClick={() => handleSelectCustomer(match)}
                      style={{
                        textAlign: 'left',
                        backgroundColor: THEME.colors.bg,
                        border: `1px solid ${THEME.colors.border}`,
                        borderRadius: THEME.radii.md,
                        padding: '10px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        opacity: match.has_active_ticket ? 0.65 : 1
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <IconUser size={16} color={THEME.colors.brandEspresso} />
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 800,
                                color: THEME.colors.brandEspresso,
                                backgroundColor: THEME.colors.brandGoldLight,
                                padding: '2px 7px',
                                borderRadius: THEME.radii.sm
                              }}
                            >
                              {match.customer_code}
                            </span>
                            <span
                              style={{
                                fontSize: 13.5,
                                fontWeight: 700,
                                color: THEME.colors.textPrimary
                              }}
                            >
                              {match.full_name}
                            </span>
                          </div>
                          {match.phone && (
                            <div
                              style={{
                                fontSize: 11.5,
                                color: THEME.colors.textSecondary,
                                marginTop: 2
                              }}
                            >
                              {match.phone}
                            </div>
                          )}
                        </div>
                      </div>
                      {match.has_active_ticket ? (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: THEME.colors.status.warning
                          }}
                        >
                          In Queue
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: THEME.colors.brandEspresso
                          }}
                        >
                          Select
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 700,
                    color: THEME.colors.textSecondary,
                    marginBottom: 6
                  }}
                >
                  OR UNREGISTERED GUEST NAME
                </label>
                <input
                  type="text"
                  value={guestName}
                  onChange={e => {
                    setGuestName(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="e.g. David Miller"
                  style={{ width: '100%' }}
                />
              </div>
            </div>
          )}

          <div>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 700,
                color: THEME.colors.textSecondary,
                marginBottom: 6
              }}
            >
              SERVICES ({summary.serviceCount} selected · {summary.totalDurationMinutes}m)
            </label>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                maxHeight: 160,
                overflowY: 'auto'
              }}
            >
              {serviceOptions.length === 0 ? (
                <p style={{ fontSize: 12, color: THEME.colors.textMuted }}>
                  No services configured
                </p>
              ) : (
                serviceOptions.map(svc => {
                  const checked = activeServiceIds.includes(svc.id);
                  return (
                    <label
                      key={svc.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 10px',
                        borderRadius: THEME.radii.md,
                        border: `1px solid ${checked ? THEME.colors.brandGold : THEME.colors.border}`,
                        backgroundColor: checked ? THEME.colors.brandGoldLight : THEME.colors.card,
                        cursor: 'pointer'
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedServiceIds(prev => {
                              if (prev.includes(svc.id)) {
                                return prev.length > 1 ? prev.filter(id => id !== svc.id) : prev;
                              }
                              return [...prev, svc.id];
                            })
                          }
                        />
                        <strong>{svc.name}</strong>
                      </span>
                      <span style={{ fontSize: 12, fontWeight: 700 }}>
                        ₹{svc.price} ({svc.avg_minutes}m)
                      </span>
                    </label>
                  );
                })
              )}
            </div>
            <p style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700 }}>
              {fee == null || price == null
                ? 'Checking fee…'
                : fee === 0
                  ? `Services ₹${summary.finalServicePaise / 100} · Fee FREE · Total ₹${summary.customerTotalPaise / 100}`
                  : `Services ₹${summary.finalServicePaise / 100} · Customer fee ₹${fee / 100} · Total at shop ₹${summary.customerTotalPaise / 100}`}
            </p>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              style={{
                backgroundColor: THEME.colors.card,
                border: `1px solid ${THEME.colors.border}`,
                color: THEME.colors.textPrimary,
                padding: '10px 16px',
                borderRadius: THEME.radii.md,
                fontSize: 13,
                fontWeight: 600
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                loading ||
                fee == null ||
                price == null ||
                (!selectedCustomer && !guestName.trim()) ||
                !activeServiceId
              }
              style={{
                backgroundColor: THEME.colors.brandEspresso,
                color: THEME.colors.textInverse,
                padding: '10px 18px',
                borderRadius: THEME.radii.md,
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              <IconPlus size={14} />
              <span>{loading ? 'Adding...' : 'Add to Queue'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
