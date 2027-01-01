import { ACTIVE_SUPPORT_EMAIL, CONTACT_EMAIL } from '@quickcut/shared';

export function EmailLinks() {
  return (
    <div style={{ textAlign: 'center', fontSize: 14, lineHeight: 1.8, overflowWrap: 'anywhere' }}>
      <a style={{ color: 'inherit' }} href={'mailto:' + ACTIVE_SUPPORT_EMAIL}>
        Get support
      </a>
      {' · '}
      <a style={{ color: 'inherit' }} href={'mailto:' + CONTACT_EMAIL}>
        Contact Trimmly
      </a>
    </div>
  );
}
