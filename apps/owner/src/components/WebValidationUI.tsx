import React from 'react';
import { formatValidationSummary, UI_ERROR_COLORS } from '@quickcut/shared';

export function getWebInputErrorStyle(hasError?: boolean): React.CSSProperties {
  if (!hasError) return {};
  return {
    borderColor: UI_ERROR_COLORS.border,
    backgroundColor: UI_ERROR_COLORS.background
  };
}

export function WebFieldError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 6,
        marginTop: 5,
        color: UI_ERROR_COLORS.text,
        fontSize: 12,
        fontWeight: 600,
        lineHeight: 1.35
      }}
    >
      <span aria-hidden="true" style={{ fontWeight: 800, lineHeight: 1.1 }}>
        &#9888;
      </span>
      <span>{message}</span>
    </div>
  );
}

export function WebValidationSummary({ errorCount }: { errorCount: number }) {
  if (errorCount <= 0) return null;
  return (
    <div
      role="alert"
      style={{
        backgroundColor: UI_ERROR_COLORS.background,
        border: `1px solid ${UI_ERROR_COLORS.border}`,
        color: UI_ERROR_COLORS.text,
        padding: '10px 12px',
        borderRadius: 8,
        fontSize: 12.5,
        fontWeight: 700,
        display: 'flex',
        alignItems: 'center',
        gap: 8
      }}
    >
      <span aria-hidden="true">&#9888;</span>
      <span>{formatValidationSummary(errorCount)}</span>
    </div>
  );
}
