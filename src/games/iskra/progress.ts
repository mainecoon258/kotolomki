import type { GameStorage } from '../types';
import { createLevel } from './levels';
import { par, starsFor } from './puzzle';

export interface IskraProgress {
  /** Максимальный открытый уровень (следующий непройденный). */
  level: number;
  /** Лучший результат (ходы) по номеру уровня. */
  best: Record<string, number>;
  /** Лучшее число звёзд по номеру уровня. */
  stars: Record<string, number>;
  /** Главы, объяснение которых игрок уже видел. */
  seen: string[];
}

export function freshProgress(): IskraProgress {
  return { level: 1, best: {}, stars: {}, seen: [] };
}

const isCount = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;

export async function loadProgress(storage: GameStorage): Promise<IskraProgress> {
  try {
    return parseProgress(await storage.load());
  } catch {
    return freshProgress();
  }
}

/** Разобрать сохранение (его же читают достижения сборника). */
export function parseProgress(raw: string | null): IskraProgress {
  const progress = freshProgress();
  try {
    if (!raw) return progress;
    const data = JSON.parse(raw) as Partial<IskraProgress>;
    if (isCount(data.level, 1)) progress.level = data.level;
    for (const [key, moves] of Object.entries(data.best ?? {})) if (isCount(moves, 0)) progress.best[key] = moves;
    for (const [key, stars] of Object.entries(data.stars ?? {})) {
      if (isCount(stars, 1) && stars <= 3) progress.stars[key] = stars;
    }
    if (Array.isArray(data.seen)) progress.seen = data.seen.filter((id) => typeof id === 'string');
    // До появления звёзд в сохранении были только ходы — досчитаем звёзды по ним
    for (const [key, moves] of Object.entries(progress.best)) {
      if (progress.stars[key] === undefined) progress.stars[key] = starsFor(moves, par(createLevel(Number(key))));
    }
  } catch {
    // повреждённое сохранение — начинаем с чистого листа
  }
  return progress;
}

export function saveProgress(storage: GameStorage, progress: IskraProgress): Promise<void> {
  return storage.save(JSON.stringify(progress));
}

export function totalStars(progress: IskraProgress): number {
  return Object.values(progress.stars).reduce((sum, s) => sum + s, 0);
}
