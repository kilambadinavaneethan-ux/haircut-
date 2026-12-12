import { createExpoSupabaseStorage } from '@quickcut/ui';

export interface StaffSettings {
  autoRefreshQueue: boolean;
}

const STAFF_SETTINGS_STORAGE_KEY = 'quickcut-staff-settings-v1';
const staffStorage = createExpoSupabaseStorage('quickcut-staff');

export const DEFAULT_STAFF_SETTINGS: StaffSettings = {
  autoRefreshQueue: true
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
        : DEFAULT_STAFF_SETTINGS.autoRefreshQueue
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
