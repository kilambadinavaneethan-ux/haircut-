import type { Language } from '@quickcut/shared';
import { createExpoSupabaseStorage } from '@quickcut/ui';

export interface StaffSettings {
  autoRefreshQueue: boolean;
  notificationsEnabled: boolean;
  language: Language;
  breakEndsAt: number | null;
}

const STAFF_SETTINGS_STORAGE_KEY = 'quickcut-staff-settings-v1';
const staffStorage = createExpoSupabaseStorage('quickcut-staff');

export const DEFAULT_STAFF_SETTINGS: StaffSettings = {
  autoRefreshQueue: true,
  notificationsEnabled: true,
  language: 'en',
  breakEndsAt: null
};

function normalizeStaffSettings(raw: unknown): StaffSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_STAFF_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    autoRefreshQueue:
      typeof obj.autoRefreshQueue === 'boolean'
        ? obj.autoRefreshQueue
        : DEFAULT_STAFF_SETTINGS.autoRefreshQueue,
    notificationsEnabled:
      typeof obj.notificationsEnabled === 'boolean'
        ? obj.notificationsEnabled
        : DEFAULT_STAFF_SETTINGS.notificationsEnabled,
    language: obj.language === 'ta' ? 'ta' : 'en',
    breakEndsAt:
      typeof obj.breakEndsAt === 'number' && Number.isFinite(obj.breakEndsAt)
        ? obj.breakEndsAt
        : null
  };
}

export async function loadStaffSettings(): Promise<StaffSettings> {
  try {
    const serialized = await staffStorage.getItem(STAFF_SETTINGS_STORAGE_KEY);
    if (!serialized) return { ...DEFAULT_STAFF_SETTINGS };
    return normalizeStaffSettings(JSON.parse(serialized));
  } catch {
    return { ...DEFAULT_STAFF_SETTINGS };
  }
}

export async function saveStaffSettings(settings: StaffSettings): Promise<void> {
  try {
    await staffStorage.setItem(STAFF_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Non-fatal: in-memory preference remains active for current session
  }
}
