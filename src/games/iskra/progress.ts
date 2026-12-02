import type { GameStorage } from '../types';

export interface IskraProgress {
  /** Уровень, который сейчас играется (максимальный открытый). */
  level: number;
  /** Лучший результат (ходы) по номеру уровня. */
  best: Record<string, number>;
}

export async function loadProgress(storage: GameStorage): Promise<IskraProgress> {
  const fresh: IskraProgress = { level: 1, best: {} };
  try {
    const raw = await storage.load();
    if (!raw) return fresh;
    const data = JSON.parse(raw) as Partial<IskraProgress>;
    const level = typeof data.level === 'number' && Number.isInteger(data.level) && data.level >= 1 ? data.level : 1;
    const best = data.best && typeof data.best === 'object' ? data.best : {};
    return { level, best };
  } catch {
    return fresh;
  }
}

export function saveProgress(storage: GameStorage, progress: IskraProgress): Promise<void> {
  return storage.save(JSON.stringify(progress));
}
