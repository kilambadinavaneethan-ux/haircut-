import React, { useState } from 'react';
import { getSupabaseClient, Shop } from '@quickcut/shared';
import { THEME } from '../theme';
import {
  IconClose,
  IconMapPin,
  IconClock,
  IconPhone,
  IconStore,
  IconAlertCircle,
  IconCheckCircle
} from './Icons';

interface SubmitShopModalProps {
  visible: boolean;
  ownerId: string;
  onClose: () => void;
  onShopSubmitted: (shop: Shop) => void;
}

export function SubmitShopModal({
  visible,
  ownerId,
  onClose,
  onShopSubmitted
}: SubmitShopModalProps) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [openingTime, setOpeningTime] = useState('09:00:00');
  const [closingTime, setClosingTime] = useState('21:00:00');
  const [latitude, setLatitude] = useState('12.9716');
  const [longitude, setLongitude] = useState('77.5946');

  // Active step or view
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const supabase = getSupabaseClient();

  if (!visible) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanName = name.trim();
    const cleanAddress = address.trim();

    if (!cleanName || !cleanAddress) {
      setErrorMsg('Barbershop name and physical address are required.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await (supabase.from('shops') as any)
        .insert({
          owner_id: ownerId,
          name: cleanName,
          address: cleanAddress,
          phone: phone.trim() || null,
          opening_time: openingTime,
          closing_time: closingTime,
          latitude: parseFloat(latitude) || 12.9716,
          longitude: parseFloat(longitude) || 77.5946,
          status: 'pending' // Pending platform administrative review
        })
        .select('*')
        .single();

      if (error) throw error;

      setSuccessMsg(`Shop "${cleanName}" submitted successfully for platform review!`);
      setTimeout(() => {
        onShopSubmitted(data as unknown as Shop);
        onClose();
      }, 800);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not submit shop registration';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const mapEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(
    latitude + ',' + longitude
  )}&z=15&output=embed`;

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 580 }}>
        {/* Header */}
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
              Submit New Barbershop
            </h3>
            <p
              style={{
                fontSize: 13,
                color: THEME.colors.textSecondary,
                margin: '4px 0 0 0'
              }}
            >
              Register a new shop location for platform verification and discovery.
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

        {/* Step Indicator */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 20,
            paddingBottom: 16,
            borderBottom: `1px solid ${THEME.colors.border}`
          }}
        >
          {[
            { step: 1, title: 'Shop Info' },
            { step: 2, title: 'Location & Map' },
            { step: 3, title: 'Operating Hours' }
          ].map((item) => (
            <button
              key={item.step}
              type="button"
              onClick={() => setActiveStep(item.step as 1 | 2 | 3)}
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 10px',
                borderRadius: THEME.radii.md,
                backgroundColor: activeStep === item.step ? THEME.colors.brandGoldLight : 'transparent',
                border: `1px solid ${activeStep === item.step ? THEME.colors.brandGoldBorder : THEME.colors.border}`,
                color: activeStep === item.step ? THEME.colors.brandEspresso : THEME.colors.textSecondary,
                fontSize: 12,
                fontWeight: activeStep === item.step ? 700 : 500
              }}
            >
              <span
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: THEME.radii.full,
                  backgroundColor: activeStep === item.step ? THEME.colors.brandGold : '#E5E7EB',
                  color: activeStep === item.step ? THEME.colors.brandEspresso : '#4B5563',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                  fontWeight: 800
                }}
              >
                {item.step}
              </span>
              <span>{item.title}</span>
            </button>
          ))}
        </div>

        {/* Alerts */}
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

        {successMsg && (
          <div
            style={{
              backgroundColor: THEME.colors.status.successBg,
              border: `1px solid ${THEME.colors.status.successBorder}`,
              color: THEME.colors.status.success,
              padding: '11px 14px',
              borderRadius: THEME.radii.md,
              fontSize: 13,
              marginBottom: 18,
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <IconCheckCircle size={16} color={THEME.colors.status.success} style={{ flexShrink: 0 }} />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Step 1: Shop Basic Info */}
          {activeStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
                  Barbershop Name *
                </label>
                <div style={{ position: 'relative' }}>
                  <span
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: THEME.colors.textMuted,
                      display: 'flex',
                      alignItems: 'center',
                      pointerEvents: 'none'
                    }}
                  >
                    <IconStore size={16} />
                  </span>
                  <input
                    type="text"
                    placeholder="e.g. Royal Fade Studio"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    style={{ width: '100%', paddingLeft: 38, boxSizing: 'border-box' }}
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
                  Contact Phone Number
                </label>
                <div style={{ position: 'relative' }}>
                  <span
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: THEME.colors.textMuted,
                      display: 'flex',
                      alignItems: 'center',
                      pointerEvents: 'none'
                    }}
                  >
                    <IconPhone size={16} />
                  </span>
                  <input
                    type="text"
                    placeholder="+91 80 1234 5678"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    style={{ width: '100%', paddingLeft: 38, boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  backgroundColor: THEME.colors.status.warningBg,
                  border: `1px solid ${THEME.colors.status.warningBorder}`,
                  borderRadius: THEME.radii.md,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }}
              >
                <div>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: THEME.colors.status.warning }}>
                    Initial Approval Status: Pending Review
                  </p>
                  <p style={{ margin: '2px 0 0 0', fontSize: 12, color: THEME.colors.textSecondary }}>
                    Platform admins verify ownership and location before making the shop searchable to customers.
                  </p>
                </div>
                <span className="badge badge-pending">Pending</span>
              </div>
            </div>
          )}

          {/* Step 2: Location & Google Map */}
          {activeStep === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
                  Full Street Address & Landmark *
                </label>
                <div style={{ position: 'relative' }}>
                  <span
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: 12,
                      color: THEME.colors.textMuted,
                      display: 'flex',
                      alignItems: 'center',
                      pointerEvents: 'none'
                    }}
                  >
                    <IconMapPin size={16} />
                  </span>
                  <textarea
                    rows={2}
                    placeholder="e.g. 74 100ft Road, Indiranagar, Bengaluru, Karnataka 560038"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    style={{ width: '100%', paddingLeft: 38, boxSizing: 'border-box', resize: 'vertical' }}
                    required
                  />
                </div>
              </div>

              {/* Coordinates */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
                    Latitude (GPS)
                  </label>
                  <input
                    type="text"
                    value={latitude}
                    onChange={(e) => setLatitude(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box' }}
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
                    Longitude (GPS)
                  </label>
                  <input
                    type="text"
                    value={longitude}
                    onChange={(e) => setLongitude(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              {/* Google Maps Location Picker / Preview */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6
                  }}
                >
                  <label
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: THEME.colors.textPrimary
                    }}
                  >
                    Location Map Preview
                  </label>
                  <span style={{ fontSize: 11, color: THEME.colors.textMuted }}>
                    Target: {latitude}, {longitude}
                  </span>
                </div>
                <div
                  style={{
                    borderRadius: THEME.radii.md,
                    overflow: 'hidden',
                    border: `1px solid ${THEME.colors.border}`,
                    height: 160,
                    backgroundColor: '#F3F4F6'
                  }}
                >
                  <iframe
                    title="Google Maps Location Preview"
                    width="100%"
                    height="100%"
                    style={{ border: 0 }}
                    src={mapEmbedUrl}
                    loading="lazy"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Step 3: Operating Hours */}
          {activeStep === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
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
                    Opening Time
                  </label>
                  <div style={{ position: 'relative' }}>
                    <span
                      style={{
                        position: 'absolute',
                        left: 12,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: THEME.colors.textMuted,
                        display: 'flex',
                        alignItems: 'center',
                        pointerEvents: 'none'
                      }}
                    >
                      <IconClock size={16} />
                    </span>
                    <input
                      type="time"
                      value={openingTime}
                      onChange={(e) => setOpeningTime(e.target.value)}
                      style={{ width: '100%', paddingLeft: 38, boxSizing: 'border-box' }}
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
                    Closing Time
                  </label>
                  <div style={{ position: 'relative' }}>
                    <span
                      style={{
                        position: 'absolute',
                        left: 12,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: THEME.colors.textMuted,
                        display: 'flex',
                        alignItems: 'center',
                        pointerEvents: 'none'
                      }}
                    >
                      <IconClock size={16} />
                    </span>
                    <input
                      type="time"
                      value={closingTime}
                      onChange={(e) => setClosingTime(e.target.value)}
                      style={{ width: '100%', paddingLeft: 38, boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              </div>

              {/* Summary Overview */}
              <div
                style={{
                  padding: '16px',
                  backgroundColor: '#FAF8F5',
                  borderRadius: THEME.radii.md,
                  border: `1px solid ${THEME.colors.border}`
                }}
              >
                <h4 style={{ margin: '0 0 8px 0', fontSize: 13, fontWeight: 700, color: THEME.colors.brandEspresso }}>
                  Submission Summary
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
                  <div>
                    <span style={{ color: THEME.colors.textMuted }}>Shop Name: </span>
                    <strong style={{ color: THEME.colors.textPrimary }}>{name || '(Not set)'}</strong>
                  </div>
                  <div>
                    <span style={{ color: THEME.colors.textMuted }}>Hours: </span>
                    <strong style={{ color: THEME.colors.textPrimary }}>
                      {openingTime} - {closingTime}
                    </strong>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <span style={{ color: THEME.colors.textMuted }}>Address: </span>
                    <strong style={{ color: THEME.colors.textPrimary }}>{address || '(Not set)'}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Stepper Navigation and Submit */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 10,
              paddingTop: 16,
              borderTop: `1px solid ${THEME.colors.border}`
            }}
          >
            <div>
              {activeStep > 1 ? (
                <button
                  type="button"
                  onClick={() => setActiveStep((prev) => (prev - 1) as 1 | 2 | 3)}
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: `1px solid ${THEME.colors.border}`,
                    color: THEME.colors.textSecondary,
                    padding: '8px 16px',
                    borderRadius: THEME.radii.md,
                    fontSize: 13,
                    fontWeight: 600
                  }}
                >
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: `1px solid ${THEME.colors.border}`,
                    color: THEME.colors.textSecondary,
                    padding: '8px 16px',
                    borderRadius: THEME.radii.md,
                    fontSize: 13,
                    fontWeight: 600
                  }}
                >
                  Cancel
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              {activeStep < 3 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (activeStep === 1 && !name.trim()) {
                      setErrorMsg('Please specify a barbershop name first.');
                      return;
                    }
                    setErrorMsg(null);
                    setActiveStep((prev) => (prev + 1) as 1 | 2 | 3);
                  }}
                  style={{
                    backgroundColor: THEME.colors.brandEspresso,
                    color: '#FFFFFF',
                    padding: '8px 20px',
                    borderRadius: THEME.radii.md,
                    fontSize: 13,
                    fontWeight: 600
                  }}
                >
                  Continue to {activeStep === 1 ? 'Location' : 'Hours'}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    backgroundColor: THEME.colors.brandGold,
                    color: THEME.colors.brandEspresso,
                    padding: '8px 22px',
                    borderRadius: THEME.radii.md,
                    fontSize: 13,
                    fontWeight: 700,
                    boxShadow: '0 1px 3px rgba(200, 169, 110, 0.3)'
                  }}
                >
                  {submitting ? 'Submitting Application...' : 'Submit for Review'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
