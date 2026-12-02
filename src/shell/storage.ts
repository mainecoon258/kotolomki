import type { GameStorage } from '../games/types';
import type { Platform } from '../platform';

/** Отдельная ячейка сохранений для каждой игры. Ключ — `<id игры>_v1`. */
export function gameStorage(platform: Platform, gameId: string): GameStorage {
  const key = `${gameId}_v1`;
  return {
    load: () => platform.load(key),
    save: async (value) => {
      try {
        await platform.save(key, value);
      } catch (err) {
        console.warn(`Не удалось сохранить прогресс игры «${gameId}»`, err);
      }
    },
  };
}
