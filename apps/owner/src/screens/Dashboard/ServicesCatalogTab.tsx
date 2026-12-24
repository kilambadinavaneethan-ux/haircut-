import React from 'react';
import { Service } from '@quickcut/shared';
import { THEME } from '../../theme';
import { IconClock, IconEdit, IconPlus, IconServices, IconTrash } from '../../components/Icons';

interface ServicesCatalogTabProps {
  services: Service[];
  onAddService: () => void;
  onEditService: (service: Service) => void;
  onDeleteService: (service: Service) => void;
}

export function ServicesCatalogTab({
  services,
  onAddService,
  onEditService,
  onDeleteService
}: ServicesCatalogTabProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: THEME.colors.textPrimary }}>
            Shop Services & Pricing ({services.length})
          </h3>
          <p style={{ margin: '4px 0 0 0', fontSize: 13, color: THEME.colors.textSecondary }}>
            Define the menu of haircuts, beard care, and grooming options available to customers.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddService}
          style={{
            backgroundColor: THEME.colors.brandGold,
            color: THEME.colors.brandEspresso,
            padding: '9px 18px',
            borderRadius: THEME.radii.md,
            fontSize: 13,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <IconPlus size={16} />
          <span>Add Service</span>
        </button>
      </div>

      <div
        className="stack-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
          gap: 16
        }}
      >
        {services.map(svc => (
          <div
            key={svc.id}
            style={{
              backgroundColor: THEME.colors.card,
              border: `1px solid ${THEME.colors.border}`,
              borderRadius: THEME.radii.xl,
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              boxShadow: THEME.shadows.card
            }}
          >
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: 8
                }}
              >
                <h4
                  style={{
                    margin: 0,
                    fontSize: 16,
                    fontWeight: 700,
                    color: THEME.colors.textPrimary
                  }}
                >
                  {svc.name}
                </h4>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                    alignItems: 'center',
                    flexShrink: 0,
                    maxWidth: '100%'
                  }}
                >
                  <span
                    className="badge"
                    style={{
                      fontSize: 10,
                      backgroundColor:
                        svc.service_audience === 'men'
                          ? THEME.colors.status.infoBg
                          : svc.service_audience === 'women'
                            ? THEME.colors.brandGoldLight
                            : THEME.colors.bgSubtle,
                      color:
                        svc.service_audience === 'men'
                          ? THEME.colors.status.info
                          : svc.service_audience === 'women'
                            ? THEME.colors.brandEspresso
                            : THEME.colors.textSecondary
                    }}
                  >
                    {svc.service_audience === 'men'
                      ? 'Men'
                      : svc.service_audience === 'women'
                        ? 'Women'
                        : 'Common'}
                  </span>
                  <span
                    className={`badge ${svc.is_active ? 'badge-approved' : 'badge-suspended'}`}
                    style={{ fontSize: 10 }}
                  >
                    {svc.is_active ? 'Active' : 'Disabled'}
                  </span>
                </div>
              </div>

              <p
                style={{
                  fontSize: 26,
                  fontWeight: 900,
                  color: THEME.colors.brandEspresso,
                  margin: '14px 0 6px 0'
                }}
              >
                ₹{svc.price}
              </p>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 13,
                  color: THEME.colors.textSecondary
                }}
              >
                <IconClock size={14} color={THEME.colors.textMuted} />
                <span>
                  Estimated duration: <strong>{svc.avg_minutes} mins</strong>
                  {svc.supports_live_queue === false ? ' · Appointment only' : ''}
                </span>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                gap: 8,
                marginTop: 20,
                paddingTop: 14,
                borderTop: `1px solid ${THEME.colors.border}`
              }}
            >
              <button
                type="button"
                onClick={() => onEditService(svc)}
                style={{
                  flex: 1,
                  backgroundColor: THEME.colors.card,
                  border: `1px solid ${THEME.colors.border}`,
                  color: THEME.colors.textPrimary,
                  padding: '8px',
                  borderRadius: THEME.radii.sm,
                  fontSize: 12,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                <IconEdit size={14} />
                <span>Edit</span>
              </button>

              <button
                type="button"
                onClick={() => onDeleteService(svc)}
                style={{
                  backgroundColor: 'transparent',
                  border: '1px solid transparent',
                  color: THEME.colors.status.error,
                  padding: '8px 12px',
                  borderRadius: THEME.radii.sm,
                  fontSize: 12,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                <IconTrash size={14} />
                <span>Delete</span>
              </button>
            </div>
          </div>
        ))}

        {services.length === 0 && (
          <div
            style={{
              gridColumn: '1 / -1',
              textAlign: 'center',
              padding: '48px 16px',
              backgroundColor: THEME.colors.card,
              borderRadius: THEME.radii.xl,
              border: `1px dashed ${THEME.colors.border}`
            }}
          >
            <IconServices size={32} color={THEME.colors.textMuted} />
            <h4
              style={{
                margin: '8px 0 4px 0',
                fontSize: 16,
                fontWeight: 700,
                color: THEME.colors.textPrimary
              }}
            >
              No Services Created Yet
            </h4>
            <p style={{ margin: 0, fontSize: 13, color: THEME.colors.textSecondary }}>
              Click &quot;+ Add Service&quot; above to add haircuts, beard trims, and styling
              packages.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
