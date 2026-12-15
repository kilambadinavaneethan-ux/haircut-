import React, { useEffect, useRef, useState } from 'react';
import {
  mapSupabaseAuthError,
  normalizeIndianMobile,
  parseAndFormatShopTime,
  type SalonType,
  Shop,
  validateOwnerShopStep
} from '@quickcut/shared';
import { THEME } from '../../theme';
import { submitNewShop } from '../../services/ownerWebShopService';
import { WebValidationSummary } from '../WebValidationUI';
import { SubmitShopField, SubmitShopStepForm } from './SubmitShopStepForm';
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
  const [phone, setPhone] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00:00');
  const [closingTime, setClosingTime] = useState('21:00:00');
  const [latitude, setLatitude] = useState('12.9716');
  const [longitude, setLongitude] = useState('77.5946');

  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [hasAttemptedStep, setHasAttemptedStep] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<SubmitShopField, string>>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const submitLockRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const addressInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (visible) {
      setName('');
      setSalonType(null);
      setAddress('');
      setPhone('');
      setOpeningTime('09:00:00');
      setClosingTime('21:00:00');
      setLatitude('12.9716');
      setLongitude('77.5946');
      setActiveStep(1);
      setSubmitting(false);
      setHasAttemptedStep(false);
      setFieldErrors({});
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [visible]);

  if (!visible) return null;

  const focusShopError = (field: SubmitShopField | null) => {
    setTimeout(() => {
      if (field === 'shopName') nameInputRef.current?.focus();
      else if (field === 'shopPhone') phoneInputRef.current?.focus();
      else if (field === 'shopAddress') addressInputRef.current?.focus();
    }, 40);
  };

  const getAllShopValidation = (
    overrides?: Partial<{
      salonType: SalonType | null;
      name: string;
      address: string;
      phone: string;
      openingTime: string;
      closingTime: string;
    }>
  ) => {
    return validateOwnerShopStep({
      salonType: overrides?.salonType !== undefined ? overrides.salonType : salonType,
      shopName: overrides?.name !== undefined ? overrides.name : name,
      shopAddress: overrides?.address !== undefined ? overrides.address : address,
      shopPhone: overrides?.phone !== undefined ? overrides.phone : phone,
      openingTime: overrides?.openingTime !== undefined ? overrides.openingTime : openingTime,
      closingTime: overrides?.closingTime !== undefined ? overrides.closingTime : closingTime
    });
  };

  const handleContinueStep = () => {
    setErrorMsg(null);
    setHasAttemptedStep(true);
    const full = getAllShopValidation();
    if (activeStep === 1) {
      const step1Errors: Partial<Record<SubmitShopField, string>> = {};
      if (full.errors.salonType) step1Errors.salonType = full.errors.salonType;
      if (full.errors.shopName) step1Errors.shopName = full.errors.shopName;
      if (full.errors.shopPhone) step1Errors.shopPhone = full.errors.shopPhone;
      setFieldErrors(step1Errors);
      if (Object.keys(step1Errors).length > 0) {
        const first: SubmitShopField = step1Errors.salonType
          ? 'salonType'
          : step1Errors.shopName
            ? 'shopName'
            : 'shopPhone';
        focusShopError(first);
        return;
      }
      setFieldErrors({});
      setHasAttemptedStep(false);
      setActiveStep(2);
      return;
    }
    if (activeStep === 2) {
      const step2Errors: Partial<Record<SubmitShopField, string>> = {};
      if (full.errors.shopAddress) step2Errors.shopAddress = full.errors.shopAddress;
      setFieldErrors(step2Errors);
      if (step2Errors.shopAddress) {
        focusShopError('shopAddress');
        return;
      }
      setFieldErrors({});
      setHasAttemptedStep(false);
      setActiveStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setHasAttemptedStep(true);

    const full = getAllShopValidation();
    if (!full.valid) {
      setFieldErrors(full.errors as Partial<Record<SubmitShopField, string>>);
      if (full.errors.salonType || full.errors.shopName || full.errors.shopPhone) {
        setActiveStep(1);
        const first: SubmitShopField = full.errors.salonType
          ? 'salonType'
          : full.errors.shopName
            ? 'shopName'
            : 'shopPhone';
        focusShopError(first);
      } else if (full.errors.shopAddress) {
        setActiveStep(2);
        focusShopError('shopAddress');
      } else {
        setActiveStep(3);
      }
      return;
    }

    const cleanName = name.trim();
    const cleanAddress = address.trim();
    const normalizedPhone = phone.trim() ? normalizeIndianMobile(phone) : null;
    const formattedOpen = parseAndFormatShopTime(openingTime) || '09:00:00';
    const formattedClose = parseAndFormatShopTime(closingTime) || '21:00:00';

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const shop = await submitNewShop({
        ownerId,
        name: cleanName,
        salonType,
        address: cleanAddress,
        phone: normalizedPhone,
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
      setErrorMsg(mapSupabaseAuthError(err, { context: 'shop' }));
    } finally {
      submitLockRef.current = false;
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

        <form
          noValidate
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          <SubmitShopStepForm
            activeStep={activeStep}
            name={name}
            onChangeName={val => {
              setName(val);
              if (hasAttemptedStep || fieldErrors.shopName) {
                const full = getAllShopValidation({ name: val });
                setFieldErrors(prev => {
                  const next = { ...prev };
                  if (full.errors.shopName) next.shopName = full.errors.shopName;
                  else delete next.shopName;
                  return next;
                });
              }
            }}
            salonType={salonType}
            onChangeSalonType={val => {
              setSalonType(val);
              if (hasAttemptedStep || fieldErrors.salonType) {
                const full = getAllShopValidation({ salonType: val });
                setFieldErrors(prev => {
                  const next = { ...prev };
                  if (full.errors.salonType) next.salonType = full.errors.salonType;
                  else delete next.salonType;
                  return next;
                });
              }
            }}
            phone={phone}
            onChangePhone={val => {
              setPhone(val);
              if (hasAttemptedStep || fieldErrors.shopPhone) {
                const full = getAllShopValidation({ phone: val });
                setFieldErrors(prev => {
                  const next = { ...prev };
                  if (full.errors.shopPhone) next.shopPhone = full.errors.shopPhone;
                  else delete next.shopPhone;
                  return next;
                });
              }
            }}
            address={address}
            onChangeAddress={val => {
              setAddress(val);
              if (hasAttemptedStep || fieldErrors.shopAddress) {
                const full = getAllShopValidation({ address: val });
                setFieldErrors(prev => {
                  const next = { ...prev };
                  if (full.errors.shopAddress) next.shopAddress = full.errors.shopAddress;
                  else delete next.shopAddress;
                  return next;
                });
              }
            }}
            latitude={latitude}
            onChangeLatitude={setLatitude}
            longitude={longitude}
            onChangeLongitude={setLongitude}
            openingTime={openingTime}
            onChangeOpeningTime={val => {
              setOpeningTime(val);
              if (hasAttemptedStep || fieldErrors.hours) {
                const full = getAllShopValidation({ openingTime: val });
                setFieldErrors(prev => {
                  const next = { ...prev };
                  if (full.errors.hours) next.hours = full.errors.hours;
                  else delete next.hours;
                  return next;
                });
              }
            }}
            closingTime={closingTime}
            onChangeClosingTime={val => {
              setClosingTime(val);
              if (hasAttemptedStep || fieldErrors.hours) {
                const full = getAllShopValidation({ closingTime: val });
                setFieldErrors(prev => {
                  const next = { ...prev };
                  if (full.errors.hours) next.hours = full.errors.hours;
                  else delete next.hours;
                  return next;
                });
              }
            }}
            fieldErrors={fieldErrors}
            nameInputRef={nameInputRef}
            phoneInputRef={phoneInputRef}
            addressInputRef={addressInputRef}
          />

          <WebValidationSummary errorCount={Object.values(fieldErrors).filter(Boolean).length} />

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
                  onClick={handleContinueStep}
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
