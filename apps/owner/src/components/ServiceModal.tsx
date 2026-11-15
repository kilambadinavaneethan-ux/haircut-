import React, { useState, useEffect } from 'react';
import { getSupabaseClient, Service } from '@quickcut/shared';
import { THEME } from '../theme';
import { IconClose, IconAlertCircle } from './Icons';

interface ServiceModalProps {
  visible: boolean;
  shopId: string;
  serviceToEdit: Service | null;
  onClose: () => void;
  onSaved: () => void;
}

export function ServiceModal({
  visible,
  shopId,
  serviceToEdit,
  onClose,
  onSaved
}: ServiceModalProps) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('350');
  const [avgMinutes, setAvgMinutes] = useState('25');
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const supabase = getSupabaseClient();

  useEffect(() => {
    if (visible) {
      setErrorMsg(null);
      if (serviceToEdit) {
        setName(serviceToEdit.name);
        setPrice(String(serviceToEdit.price));
        setAvgMinutes(String(serviceToEdit.avg_minutes));
        setIsActive(serviceToEdit.is_active);
      } else {
        setName('');
        setPrice('300');
        setAvgMinutes('25');
        setIsActive(true);
      }
    }
  }, [visible, serviceToEdit]);

  if (!visible) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('Service name is required.');
      return;
    }

    const numPrice = parseFloat(price);
    if (isNaN(numPrice) || numPrice < 0) {
      setErrorMsg('Please enter a valid price (greater than or equal to 0).');
      return;
    }

    const numDuration = parseInt(avgMinutes, 10);
    if (isNaN(numDuration) || numDuration <= 0) {
      setErrorMsg('Please enter a valid estimated duration in minutes.');
      return;
    }

    setSubmitting(true);
    try {
      if (serviceToEdit) {
        // Edit existing service
        const { error } = await (supabase.from('services') as any)
          .update({
            name: cleanName,
            price: numPrice,
            avg_minutes: numDuration,
            is_active: isActive
          })
          .eq('id', serviceToEdit.id);

        if (error) throw error;
      } else {
        // Add new service
        const { error } = await (supabase.from('services') as any)
          .insert({
            shop_id: shopId,
            name: cleanName,
            price: numPrice,
            avg_minutes: numDuration,
            is_active: isActive
          });

        if (error) throw error;
      }

      onSaved();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not save service';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 500 }}>
        {/* Modal Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: 20
          }}
        >
          <div>
            <h3
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: THEME.colors.textPrimary,
                margin: 0
              }}
            >
              {serviceToEdit ? 'Edit Service Offering' : 'Add New Service'}
            </h3>
            <p
              style={{
                fontSize: 13,
                color: THEME.colors.textSecondary,
                margin: '4px 0 0 0'
              }}
            >
              Define service name, pricing, and estimated chair duration.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              color: THEME.colors.textMuted,
              padding: 4,
              display: 'flex',
              borderRadius: THEME.radii.sm
            }}
          >
            <IconClose size={20} />
          </button>
        </div>

        {/* Inline Error Alert */}
        {errorMsg && (
          <div
            style={{
              backgroundColor: THEME.colors.status.errorBg,
              border: `1px solid ${THEME.colors.status.errorBorder}`,
              color: THEME.colors.status.error,
              padding: '11px 14px',
              borderRadius: THEME.radii.md,
              fontSize: 13,
              marginBottom: 18,
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <IconAlertCircle size={16} color={THEME.colors.status.error} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Service Name */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 600,
                color: THEME.colors.textPrimary,
                marginBottom: 6
              }}
            >
              Service Name *
            </label>
            <input
              type="text"
              placeholder="e.g. Classic Fade & Beard Sculpting"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>

          {/* Price & Duration Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            {/* Price with ₹ prefix */}
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.colors.textPrimary,
                  marginBottom: 6
                }}
              >
                Price (INR) *
              </label>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'stretch',
                  borderRadius: THEME.radii.md,
                  border: `1px solid ${THEME.colors.border}`,
                  overflow: 'hidden',
                  backgroundColor: '#FFFFFF'
                }}
              >
                <span
                  style={{
                    backgroundColor: '#F7F6F3',
                    borderRight: `1px solid ${THEME.colors.border}`,
                    color: THEME.colors.textSecondary,
                    padding: '0 12px',
                    display: 'flex',
                    alignItems: 'center',
                    fontSize: 14,
                    fontWeight: 700
                  }}
                >
                  ₹
                </span>
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  style={{
                    flex: 1,
                    border: 'none',
                    borderRadius: 0,
                    outline: 'none',
                    padding: '10px 12px'
                  }}
                  required
                />
              </div>
            </div>

            {/* Duration with minutes suffix */}
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.colors.textPrimary,
                  marginBottom: 6
                }}
              >
                Estimated Duration *
              </label>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'stretch',
                  borderRadius: THEME.radii.md,
                  border: `1px solid ${THEME.colors.border}`,
                  overflow: 'hidden',
                  backgroundColor: '#FFFFFF'
                }}
              >
                <input
                  type="number"
                  min="5"
                  step="5"
                  value={avgMinutes}
                  onChange={(e) => setAvgMinutes(e.target.value)}
                  style={{
                    flex: 1,
                    border: 'none',
                    borderRadius: 0,
                    outline: 'none',
                    padding: '10px 12px'
                  }}
                  required
                />
                <span
                  style={{
                    backgroundColor: '#F7F6F3',
                    borderLeft: `1px solid ${THEME.colors.border}`,
                    color: THEME.colors.textSecondary,
                    padding: '0 12px',
                    display: 'flex',
                    alignItems: 'center',
                    fontSize: 12,
                    fontWeight: 600
                  }}
                >
                  minutes
                </span>
              </div>
            </div>
          </div>

          {/* Active status checkbox */}
          <div
            style={{
              padding: '12px 14px',
              backgroundColor: '#FAF9F6',
              borderRadius: THEME.radii.md,
              border: `1px solid ${THEME.colors.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer'
            }}
            onClick={() => setIsActive(!isActive)}
          >
            <div>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: THEME.colors.textPrimary }}>
                Active in Booking Menu
              </p>
              <p style={{ margin: '2px 0 0 0', fontSize: 12, color: THEME.colors.textSecondary }}>
                Visible to customers when joining the live queue.
              </p>
            </div>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              style={{
                width: 18,
                height: 18,
                cursor: 'pointer',
                accentColor: THEME.colors.brandGold
              }}
              onClick={(e) => e.stopPropagation()}
            />
          </div>

          {/* Buttons */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 10,
              marginTop: 8,
              paddingTop: 16,
              borderTop: `1px solid ${THEME.colors.border}`
            }}
          >
            <button
              type="button"
              onClick={onClose}
              style={{
                backgroundColor: '#FFFFFF',
                border: `1px solid ${THEME.colors.border}`,
                color: THEME.colors.textSecondary,
                padding: '9px 18px',
                borderRadius: THEME.radii.md,
                fontSize: 13,
                fontWeight: 600
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{
                backgroundColor: THEME.colors.brandGold,
                color: THEME.colors.brandEspresso,
                padding: '9px 22px',
                borderRadius: THEME.radii.md,
                fontSize: 13,
                fontWeight: 700,
                boxShadow: '0 1px 3px rgba(200, 169, 110, 0.3)'
              }}
            >
              {submitting ? 'Saving...' : serviceToEdit ? 'Save Changes' : 'Create Service'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
