import type { Language } from '@quickcut/shared';
import { createExpoSupabaseStorage } from '@quickcut/ui';

export interface OwnerSettings {
  language: Language;
  notificationsEnabled: boolean;
  autoRefreshQueue: boolean;
}

const OWNER_SETTINGS_KEY = 'quickcut-owner-settings-v1';
const storage = createExpoSupabaseStorage('quickcut-owner');

export const DEFAULT_OWNER_SETTINGS: OwnerSettings = {
  language: 'en',
  notificationsEnabled: true,
  autoRefreshQueue: true
};

export async function loadOwnerSettings(): Promise<OwnerSettings> {
  try {
    const raw = await storage.getItem(OWNER_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_OWNER_SETTINGS };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      language: parsed.language === 'ta' ? 'ta' : 'en',
      notificationsEnabled:
        typeof parsed.notificationsEnabled === 'boolean'
          ? parsed.notificationsEnabled
          : DEFAULT_OWNER_SETTINGS.notificationsEnabled,
      autoRefreshQueue:
        typeof parsed.autoRefreshQueue === 'boolean'
          ? parsed.autoRefreshQueue
          : DEFAULT_OWNER_SETTINGS.autoRefreshQueue
    };
  } catch {
    return { ...DEFAULT_OWNER_SETTINGS };
  }
}

export async function saveOwnerSettings(settings: OwnerSettings): Promise<void> {
  try {
    await storage.setItem(OWNER_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Non-fatal
  }
}
