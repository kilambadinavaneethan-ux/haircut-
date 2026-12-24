import React, { RefObject, useState } from 'react';
import {
  formatShopTime12h,
  getWebBrowserCoordinates,
  SALON_TYPE_BADGES,
  type SalonType,
  UI_ERROR_COLORS
} from '@quickcut/shared';
import { THEME } from '../../theme';
import { getWebInputErrorStyle, WebFieldError } from '../WebValidationUI';
import { IconMapPin, IconPhone, IconStore } from '../../components/Icons';
import { CLOSING_TIME_PRESETS, OPENING_TIME_PRESETS, ShopTimePicker } from './ShopTimePicker';

export type SubmitShopField = 'salonType' | 'shopName' | 'shopPhone' | 'shopAddress' | 'hours';

interface SubmitShopStepFormProps {
  activeStep: 1 | 2 | 3;
  name: string;
  onChangeName: (value: string) => void;
  salonType: SalonType | null;
  onChangeSalonType: (value: SalonType) => void;
  phone: string;
  onChangePhone: (value: string) => void;
  address: string;
  onChangeAddress: (value: string) => void;
  latitude: string;
  onChangeLatitude: (value: string) => void;
  longitude: string;
  onChangeLongitude: (value: string) => void;
  openingTime: string;
  onChangeOpeningTime: (value: string) => void;
  closingTime: string;
  onChangeClosingTime: (value: string) => void;
  fieldErrors?: Partial<Record<SubmitShopField, string>>;
  nameInputRef?: RefObject<HTMLInputElement | null>;
  phoneInputRef?: RefObject<HTMLInputElement | null>;
  addressInputRef?: RefObject<HTMLTextAreaElement | null>;
}

export function SubmitShopStepForm({
  activeStep,
  name,
  onChangeName,
  salonType,
  onChangeSalonType,
  phone,
  onChangePhone,
  address,
  onChangeAddress,
  latitude,
  onChangeLatitude,
  longitude,
  onChangeLongitude,
  openingTime,
  onChangeOpeningTime,
  closingTime,
  onChangeClosingTime,
  fieldErrors = {},
  nameInputRef,
  phoneInputRef,
  addressInputRef
}: SubmitShopStepFormProps) {
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const mapEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(
    latitude + ',' + longitude
  )}&z=15&output=embed`;

  const handleUseMyLocation = async () => {
    setLocatingGps(true);
    setGpsError(null);
    try {
      const outcome = await getWebBrowserCoordinates();
      if (!outcome.ok) {
        setGpsError(
          outcome.reason === 'permission_denied'
            ? 'Browser location permission was denied. Enable location access or enter coordinates manually.'
            : 'Could not detect your current location in this browser.'
        );
        return;
      }
      onChangeLatitude(outcome.coords.latitude.toFixed(6));
      onChangeLongitude(outcome.coords.longitude.toFixed(6));
    } finally {
      setLocatingGps(false);
    }
  };

  if (activeStep === 1) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div
          style={
            fieldErrors.salonType
              ? {
                  padding: 10,
                  borderRadius: THEME.radii.md,
                  border: `1px solid ${UI_ERROR_COLORS.border}`,
                  backgroundColor: UI_ERROR_COLORS.background
                }
              : undefined
          }
        >
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 600,
              color: THEME.colors.textPrimary,
              marginBottom: 8
            }}
          >
            Select Your Salon Type *
          </label>
          <div
            className="stack-grid"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}
          >
            {(['men', 'women', 'unisex'] as const).map(type => {
              const meta = SALON_TYPE_BADGES[type];
              const isSelected = salonType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => onChangeSalonType(type)}
                  style={{
                    textAlign: 'left',
                    padding: '12px',
                    borderRadius: THEME.radii.md,
                    border: `${isSelected ? 2 : 1}px solid ${isSelected ? meta.color : THEME.colors.border}`,
                    backgroundColor: isSelected ? meta.bgColor : THEME.colors.bg,
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: THEME.colors.textPrimary }}>
                    {meta.label}
                  </div>
                  <div style={{ fontSize: 11, color: THEME.colors.textSecondary, marginTop: 4 }}>
                    {meta.description}
                  </div>
                </button>
              );
            })}
          </div>
          <WebFieldError message={fieldErrors.salonType} />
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
            Salon Name *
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
              ref={nameInputRef}
              type="text"
              placeholder="e.g. Royal Fade Studio"
              value={name}
              onChange={e => onChangeName(e.target.value)}
              style={{
                width: '100%',
                paddingLeft: 38,
                boxSizing: 'border-box',
                ...getWebInputErrorStyle(Boolean(fieldErrors.shopName))
              }}
            />
          </div>
          <WebFieldError message={fieldErrors.shopName} />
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
              ref={phoneInputRef}
              type="text"
              placeholder="+91 98765 43210"
              value={phone}
              onChange={e => onChangePhone(e.target.value)}
              style={{
                width: '100%',
                paddingLeft: 38,
                boxSizing: 'border-box',
                ...getWebInputErrorStyle(Boolean(fieldErrors.shopPhone))
              }}
            />
          </div>
          <WebFieldError message={fieldErrors.shopPhone} />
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
            <p
              style={{
                margin: 0,
                fontSize: 13,
                fontWeight: 700,
                color: THEME.colors.status.warning
              }}
            >
              Initial Approval Status: Pending Review
            </p>
            <p style={{ margin: '2px 0 0 0', fontSize: 12, color: THEME.colors.textSecondary }}>
              Platform admins verify ownership and location before making the shop searchable to
              customers.
            </p>
          </div>
          <span className="badge badge-pending">Pending</span>
        </div>
      </div>
    );
  }

  if (activeStep === 2) {
    return (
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
              ref={addressInputRef}
              rows={2}
              placeholder="e.g. 74 100ft Road, Indiranagar, Bengaluru, Karnataka 560038"
              value={address}
              onChange={e => onChangeAddress(e.target.value)}
              style={{
                width: '100%',
                paddingLeft: 38,
                boxSizing: 'border-box',
                resize: 'vertical',
                ...getWebInputErrorStyle(Boolean(fieldErrors.shopAddress))
              }}
            />
          </div>
          <WebFieldError message={fieldErrors.shopAddress} />
        </div>

        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8,
              gap: 8,
              flexWrap: 'wrap'
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 600, color: THEME.colors.textSecondary }}>
              Shop GPS Coordinates
            </span>
            <button
              type="button"
              onClick={() => void handleUseMyLocation()}
              disabled={locatingGps}
              style={{
                padding: '5px 10px',
                borderRadius: THEME.radii.sm,
                fontSize: 12,
                fontWeight: 700,
                background: THEME.colors.bgSubtle,
                color: THEME.colors.textPrimary,
                border: `1px solid ${THEME.colors.border}`
              }}
            >
              {locatingGps ? 'Detecting Location...' : 'Use My Location'}
            </button>
          </div>
          {gpsError ? (
            <div style={{ fontSize: 11.5, color: THEME.colors.status.error, marginBottom: 8 }}>
              {gpsError}
            </div>
          ) : null}
          <div
            className="stack-grid"
            style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}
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
                Latitude (GPS)
              </label>
              <input
                type="text"
                value={latitude}
                onChange={e => onChangeLatitude(e.target.value)}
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
                onChange={e => onChangeLongitude(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box' }}
              />
            </div>
          </div>
        </div>

        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6
            }}
          >
            <label style={{ fontSize: 12, fontWeight: 600, color: THEME.colors.textPrimary }}>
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
              backgroundColor: THEME.colors.bgSubtle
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
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={
          fieldErrors.hours
            ? {
                padding: 10,
                borderRadius: THEME.radii.md,
                border: `1px solid ${UI_ERROR_COLORS.border}`,
                backgroundColor: UI_ERROR_COLORS.background
              }
            : undefined
        }
      >
        <div
          className="stack-grid"
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}
        >
          <ShopTimePicker
            label="Opening Time"
            value={openingTime}
            onChange={onChangeOpeningTime}
            presets={OPENING_TIME_PRESETS}
            fallbackTime="09:00:00"
          />
          <ShopTimePicker
            label="Closing Time"
            value={closingTime}
            onChange={onChangeClosingTime}
            presets={CLOSING_TIME_PRESETS}
            fallbackTime="21:00:00"
          />
        </div>
        <WebFieldError message={fieldErrors.hours} />
      </div>

      <div
        style={{
          padding: '16px',
          backgroundColor: THEME.colors.bgSubtle,
          borderRadius: THEME.radii.md,
          border: `1px solid ${THEME.colors.border}`
        }}
      >
        <h4
          style={{
            margin: '0 0 8px 0',
            fontSize: 13,
            fontWeight: 700,
            color: THEME.colors.brandEspresso
          }}
        >
          Submission Summary
        </h4>
        <div
          className="stack-grid"
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}
        >
          <div>
            <span style={{ color: THEME.colors.textMuted }}>Shop Name: </span>
            <strong style={{ color: THEME.colors.textPrimary }}>{name || '(Not set)'}</strong>
          </div>
          <div>
            <span style={{ color: THEME.colors.textMuted }}>Hours: </span>
            <strong style={{ color: THEME.colors.textPrimary }}>
              {formatShopTime12h(openingTime)} – {formatShopTime12h(closingTime)}
            </strong>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <span style={{ color: THEME.colors.textMuted }}>Address: </span>
            <strong style={{ color: THEME.colors.textPrimary }}>{address || '(Not set)'}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
