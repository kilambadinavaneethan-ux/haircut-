import React, { useEffect, useMemo, useState } from 'react';
import {
  SALON_SERVICE_TEMPLATES,
  type SalonType,
  Service,
  type ServiceAudience
} from '@quickcut/shared';
import { THEME } from '../theme';
import { saveShopService } from '../services/ownerWebShopService';
import { IconClose, IconAlertCircle } from './Icons';

interface ServiceModalProps {
  visible: boolean;
  shopId: string;
  salonType?: SalonType | string | null;
  serviceToEdit: Service | null;
  onClose: () => void;
  onSaved: () => void;
}

export function ServiceModal({
  visible,
  shopId,
  salonType,
  serviceToEdit,
  onClose,
  onSaved
}: ServiceModalProps) {
  const defaultAudience: ServiceAudience =
    salonType === 'men' ? 'men' : salonType === 'women' ? 'women' : 'all';

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [avgMinutes, setAvgMinutes] = useState('30');
  const [serviceAudience, setServiceAudience] = useState<ServiceAudience>(defaultAudience);
  const [supportsLiveQueue, setSupportsLiveQueue] = useState(true);
  const [supportsAppointments, setSupportsAppointments] = useState(true);
  const [requiresPrivateRoom, setRequiresPrivateRoom] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setErrorMsg(null);
      if (serviceToEdit) {
        setName(serviceToEdit.name);
        setPrice(String(serviceToEdit.price));
        setAvgMinutes(String(serviceToEdit.avg_minutes));
        setServiceAudience((serviceToEdit.service_audience as ServiceAudience) ?? defaultAudience);
        setSupportsLiveQueue(serviceToEdit.supports_live_queue ?? true);
        setSupportsAppointments(serviceToEdit.supports_appointments ?? true);
        setRequiresPrivateRoom(
          serviceToEdit.required_resource === 'private_room' ||
            serviceToEdit.required_resource === 'bridal_room'
        );
        setIsActive(serviceToEdit.is_active);
      } else {
        setName('');
        setPrice('');
        setAvgMinutes('30');
        setServiceAudience(defaultAudience);
        setSupportsLiveQueue(true);
        setSupportsAppointments(true);
        setRequiresPrivateRoom(false);
        setIsActive(true);
      }
    }
  }, [visible, serviceToEdit, defaultAudience]);

  const templates = useMemo(() => {
    if (salonType === 'men') {
      return SALON_SERVICE_TEMPLATES.filter(t => t.audience === 'men' || t.audience === 'all');
    }
    if (salonType === 'women') {
      return SALON_SERVICE_TEMPLATES.filter(t => t.audience === 'women' || t.audience === 'all');
    }
    return SALON_SERVICE_TEMPLATES;
  }, [salonType]);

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
    if (!price.trim() || isNaN(numPrice) || numPrice < 0) {
      setErrorMsg('Please confirm and enter a valid price (0 or higher).');
      return;
    }

    const numDuration = parseInt(avgMinutes, 10);
    if (isNaN(numDuration) || numDuration <= 0) {
      setErrorMsg('Please enter a valid estimated duration in minutes.');
      return;
    }

    setSubmitting(true);
    try {
      await saveShopService({
        shopId,
        serviceId: serviceToEdit?.id,
        name: cleanName,
        price: numPrice,
        avgMinutes: numDuration,
        isActive,
        serviceAudience,
        supportsLiveQueue,
        supportsAppointments,
        requiredResource: requiresPrivateRoom ? 'private_room' : null
      });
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
            <IconAlertCircle
              size={16}
              color={THEME.colors.status.error}
              style={{ flexShrink: 0 }}
            />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!serviceToEdit && (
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
                Quick Templates (confirm your price below)
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {templates.slice(0, 12).map(tpl => (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={() => {
                      setName(tpl.name);
                      setAvgMinutes(String(tpl.recommendedMinutes));
                      setServiceAudience(tpl.audience);
                      setSupportsLiveQueue(tpl.supportsLiveQueue);
                      setSupportsAppointments(tpl.supportsAppointments);
                      setRequiresPrivateRoom(
                        tpl.requiredResource === 'private_room' ||
                          tpl.requiredResource === 'bridal_room'
                      );
                    }}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 600,
                      border: `1px solid ${name === tpl.name ? THEME.colors.brandGold : THEME.colors.border}`,
                      backgroundColor:
                        name === tpl.name ? THEME.colors.brandGoldLight : THEME.colors.bg,
                      color: THEME.colors.textPrimary,
                      cursor: 'pointer'
                    }}
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            </div>
          )}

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
              placeholder="e.g. Haircut / Facial / Bridal Makeup"
              value={name}
              onChange={e => setName(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>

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
              Service Audience
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              {(['all', 'men', 'women'] as const).map(aud => (
                <button
                  key={aud}
                  type="button"
                  onClick={() => setServiceAudience(aud)}
                  style={{
                    flex: 1,
                    padding: '8px',
                    borderRadius: THEME.radii.sm,
                    border: `1px solid ${serviceAudience === aud ? THEME.colors.brandGold : THEME.colors.border}`,
                    backgroundColor:
                      serviceAudience === aud ? THEME.colors.brandGoldLight : THEME.colors.bg,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {aud === 'all' ? 'Common (All)' : aud === 'men' ? 'Men' : 'Women'}
                </button>
              ))}
            </div>
          </div>

          <div
            className="stack-grid"
            style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}
          >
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
                  backgroundColor: THEME.colors.card
                }}
              >
                <span
                  style={{
                    backgroundColor: THEME.colors.bgSubtle,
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
                  onChange={e => setPrice(e.target.value)}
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
                  backgroundColor: THEME.colors.card
                }}
              >
                <input
                  type="number"
                  min="5"
                  step="5"
                  value={avgMinutes}
                  onChange={e => setAvgMinutes(e.target.value)}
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
                    backgroundColor: THEME.colors.bgSubtle,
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

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 600
              }}
            >
              <input
                type="checkbox"
                checked={supportsLiveQueue}
                onChange={e => setSupportsLiveQueue(e.target.checked)}
              />
              Live Queue Eligible
            </label>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 600
              }}
            >
              <input
                type="checkbox"
                checked={supportsAppointments}
                onChange={e => setSupportsAppointments(e.target.checked)}
              />
              Appointment Eligible
            </label>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 600
              }}
            >
              <input
                type="checkbox"
                checked={requiresPrivateRoom}
                onChange={e => setRequiresPrivateRoom(e.target.checked)}
              />
              Private / Bridal Room
            </label>
          </div>

          <div
            style={{
              padding: '12px 14px',
              backgroundColor: THEME.colors.bg,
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
              <p
                style={{
                  margin: 0,
                  fontSize: 13,
                  fontWeight: 600,
                  color: THEME.colors.textPrimary
                }}
              >
                Active in Booking Menu
              </p>
              <p style={{ margin: '2px 0 0 0', fontSize: 12, color: THEME.colors.textSecondary }}>
                Visible to customers when joining the live queue.
              </p>
            </div>
            <input
              type="checkbox"
              checked={isActive}
              onChange={e => setIsActive(e.target.checked)}
              style={{
                width: 18,
                height: 18,
                cursor: 'pointer',
                accentColor: THEME.colors.brandGold
              }}
              onClick={e => e.stopPropagation()}
            />
          </div>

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
                backgroundColor: THEME.colors.card,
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
                boxShadow: THEME.shadows.goldGlow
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
