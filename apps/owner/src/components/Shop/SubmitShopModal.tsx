import React, { useEffect, useState } from 'react';
import { parseAndFormatShopTime, type SalonType, Shop } from '@quickcut/shared';
import { THEME } from '../../theme';
import { submitNewShop } from '../../services/ownerWebShopService';
import { SubmitShopStepForm } from './SubmitShopStepForm';
import { IconAlertCircle, IconCheckCircle, IconClose } from '../../components/Icons';

interface SubmitShopModalProps {
  visible: boolean;
  ownerId: string;
  onClose: () => void;
  onShopSubmitted: (shop: Shop) => void;
}

const STEPS = [
  { step: 1, title: 'Shop Info' },
  { step: 2, title: 'Location & Map' },
  { step: 3, title: 'Operating Hours' }
] as const;

export function SubmitShopModal({
  visible,
  ownerId,
  onClose,
  onShopSubmitted
}: SubmitShopModalProps) {
  const [name, setName] = useState('');
  const [salonType, setSalonType] = useState<SalonType | null>(null);
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [openingTime, setOpeningTime] = useState('09:00:00');
  const [closingTime, setClosingTime] = useState('21:00:00');
  const [latitude, setLatitude] = useState('12.9716');
  const [longitude, setLongitude] = useState('77.5946');

  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setName('');
      setSalonType(null);
      setAddress('');
      setPhone('+91 ');
      setOpeningTime('09:00:00');
      setClosingTime('21:00:00');
      setLatitude('12.9716');
      setLongitude('77.5946');
      setActiveStep(1);
      setSubmitting(false);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [visible]);

  if (!visible) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanName = name.trim();
    const cleanAddress = address.trim();

    if (!salonType) {
      setErrorMsg("Please select your salon type (Men's Salon, Women's Salon, or Unisex Salon).");
      return;
    }

    if (!cleanName || !cleanAddress) {
      setErrorMsg('Salon name and physical address are required.');
      return;
    }

    const formattedOpen = parseAndFormatShopTime(openingTime);
    if (!formattedOpen) {
      setErrorMsg('Please select a valid opening time.');
      return;
    }

    const formattedClose = parseAndFormatShopTime(closingTime);
    if (!formattedClose) {
      setErrorMsg('Please select a valid closing time.');
      return;
    }

    setSubmitting(true);
    try {
      const shop = await submitNewShop({
        ownerId,
        name: cleanName,
        salonType,
        address: cleanAddress,
        phone: phone.trim() || null,
        openingTime: formattedOpen,
        closingTime: formattedClose,
        latitude: parseFloat(latitude) || 12.9716,
        longitude: parseFloat(longitude) || 77.5946
      });

      setSuccessMsg(`Shop "${cleanName}" submitted successfully for platform review!`);
      setTimeout(() => {
        onShopSubmitted(shop);
        onClose();
      }, 800);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not submit shop registration';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 580 }}>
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
              style={{ fontSize: 18, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}
            >
              Submit New Barbershop
            </h3>
            <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: '4px 0 0 0' }}>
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
          {STEPS.map(item => (
            <button
              key={item.step}
              type="button"
              onClick={() => setActiveStep(item.step)}
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 10px',
                borderRadius: THEME.radii.md,
                backgroundColor:
                  activeStep === item.step ? THEME.colors.brandGoldLight : 'transparent',
                border: `1px solid ${
                  activeStep === item.step ? THEME.colors.brandGoldBorder : THEME.colors.border
                }`,
                color:
                  activeStep === item.step
                    ? THEME.colors.brandEspresso
                    : THEME.colors.textSecondary,
                fontSize: 12,
                fontWeight: activeStep === item.step ? 700 : 500
              }}
            >
              <span
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: THEME.radii.full,
                  backgroundColor:
                    activeStep === item.step ? THEME.colors.brandGold : THEME.colors.bgMuted,
                  color:
                    activeStep === item.step
                      ? THEME.colors.brandEspresso
                      : THEME.colors.textSecondary,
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
            <IconCheckCircle
              size={16}
              color={THEME.colors.status.success}
              style={{ flexShrink: 0 }}
            />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <SubmitShopStepForm
            activeStep={activeStep}
            name={name}
            onChangeName={setName}
            salonType={salonType}
            onChangeSalonType={setSalonType}
            phone={phone}
            onChangePhone={setPhone}
            address={address}
            onChangeAddress={setAddress}
            latitude={latitude}
            onChangeLatitude={setLatitude}
            longitude={longitude}
            onChangeLongitude={setLongitude}
            openingTime={openingTime}
            onChangeOpeningTime={setOpeningTime}
            closingTime={closingTime}
            onChangeClosingTime={setClosingTime}
          />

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
                  onClick={() => setActiveStep(prev => (prev - 1) as 1 | 2 | 3)}
                  style={{
                    backgroundColor: THEME.colors.card,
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
                    backgroundColor: THEME.colors.card,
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
                    setActiveStep(prev => (prev + 1) as 1 | 2 | 3);
                  }}
                  style={{
                    backgroundColor: THEME.colors.brandEspresso,
                    color: THEME.colors.textInverse,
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
                    boxShadow: THEME.shadows.goldGlow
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
