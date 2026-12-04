import React from 'react';
import { THEME } from '../../theme';
import { IconClock, IconMapPin, IconPhone, IconStore } from '../../components/Icons';

interface SubmitShopStepFormProps {
  activeStep: 1 | 2 | 3;
  name: string;
  onChangeName: (value: string) => void;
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
}

export function SubmitShopStepForm({
  activeStep,
  name,
  onChangeName,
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
  onChangeClosingTime
}: SubmitShopStepFormProps) {
  const mapEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(
    latitude + ',' + longitude
  )}&z=15&output=embed`;

  if (activeStep === 1) {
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
              onChange={e => onChangeName(e.target.value)}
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
              onChange={e => onChangePhone(e.target.value)}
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
              rows={2}
              placeholder="e.g. 74 100ft Road, Indiranagar, Bengaluru, Karnataka 560038"
              value={address}
              onChange={e => onChangeAddress(e.target.value)}
              style={{
                width: '100%',
                paddingLeft: 38,
                boxSizing: 'border-box',
                resize: 'vertical'
              }}
              required
            />
          </div>
        </div>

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
              onChange={e => onChangeOpeningTime(e.target.value)}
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
              onChange={e => onChangeClosingTime(e.target.value)}
              style={{ width: '100%', paddingLeft: 38, boxSizing: 'border-box' }}
            />
          </div>
        </div>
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
  );
}
