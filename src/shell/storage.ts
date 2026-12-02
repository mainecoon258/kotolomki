import type { GameStorage } from '../games/types';
import type { Platform } from '../platform';

/** Ключ, под которым хранится прогресс игры. */
export const storageKey = (gameId: string) => `${gameId}_v1`;

/**
 * Отдельная ячейка сохранений для каждой игры. onSaved — узнать о каждом сохранении
 * (по нему пересчитываются достижения).
 */
export function gameStorage(platform: Platform, gameId: string, onSaved?: (value: string) => void): GameStorage {
  const key = storageKey(gameId);
  return {
    load: () => platform.load(key),
    save: async (value) => {
      try {
        await platform.save(key, value);
      } catch (err) {
        console.warn(`Не удалось сохранить прогресс игры «${gameId}»`, err);
      }
      onSaved?.(value);
    },
  };
}
