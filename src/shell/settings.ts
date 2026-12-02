import type { Platform } from '../platform';

/** Настройки сборника — общие для всех игр. */
export interface Settings {
  sound: boolean;
  vibration: boolean;
}

const KEY = 'settings_v1';

export async function loadSettings(platform: Platform): Promise<Settings> {
  const settings: Settings = { sound: true, vibration: true };
  try {
    const raw = await platform.load(KEY);
    if (raw) {
      const data = JSON.parse(raw) as Partial<Settings>;
      if (typeof data.sound === 'boolean') settings.sound = data.sound;
      if (typeof data.vibration === 'boolean') settings.vibration = data.vibration;
    }
  } catch {
    // повреждённые настройки — берём значения по умолчанию
  }
  return settings;
}

export function saveSettings(platform: Platform, settings: Settings): Promise<void> {
  return platform.save(KEY, JSON.stringify(settings)).catch(() => {});
}
