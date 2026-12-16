function secureRandomInt(maxExclusive: number): number {
  const cryptoObj = (globalThis as { crypto?: { getRandomValues?: (arr: Uint32Array) => void } })
    .crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    cryptoObj.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

/**
 * Generates a cryptographically strong 16-character temporary password
 * containing uppercase, lowercase, numbers, and special characters
 * (excludes ambiguous look-alike characters 0, O, o, 1, I, l).
 */
export function generateTemporaryPassword(length = 16): string {
  const safeLength = Math.max(16, Math.min(72, length));
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const specials = '!@#$%&*_-+=';
  const all = upper + lower + digits + specials;

  const chars: string[] = [
    upper[secureRandomInt(upper.length)],
    lower[secureRandomInt(lower.length)],
    digits[secureRandomInt(digits.length)],
    specials[secureRandomInt(specials.length)]
  ];

  while (chars.length < safeLength) {
    chars.push(all[secureRandomInt(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = secureRandomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

const GENERIC_ADMIN_TITLES = new Set([
  'platform administrator',
  'platform admin',
  'super admin',
  'administrator',
  'admin'
]);

export function getFirstName(fullName?: string | null): string {
  const trimmed = (fullName || '').trim();
  if (!trimmed) return 'Admin';
  if (GENERIC_ADMIN_TITLES.has(trimmed.toLowerCase())) return 'Admin';
  const first = trimmed.split(/\s+/)[0] || 'Admin';
  if (GENERIC_ADMIN_TITLES.has(first.toLowerCase()) && trimmed.toLowerCase().includes('admin')) {
    return 'Admin';
  }
  return first;
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getLocalMidnightIso(daysAgo = 0): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo).toISOString();
}

export function getCurrentMonthYYYYMM(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getPreviousMonthYYYYMM(): string {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

export function stepMonthYYYYMM(monthStr: string, delta: -1 | 1): string {
  const [yStr, mStr] = monthStr.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = (Number(mStr) || 1) - 1;
  const next = new Date(y, m + delta, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthStr: string): string {
  const [yStr, mStr] = monthStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  if (!y || Number.isNaN(m)) return monthStr;
  return new Date(y, m, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric'
  });
}

export function formatShortDateTime(iso?: string | null): string {
  if (!iso) return 'Unknown date';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}
