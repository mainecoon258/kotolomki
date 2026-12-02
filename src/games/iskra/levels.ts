import { generate, type Puzzle } from './puzzle';
import { mulberry32 } from '../../lib/rng';

/** Размер поля растёт с номером уровня. 7×7 — предел, чтобы плитки оставались удобными для пальца. */
export function sizeForLevel(level: number): number {
  if (level <= 2) return 3;
  if (level <= 5) return 4;
  if (level <= 10) return 5;
  if (level <= 18) return 6;
  return 7;
}

export function createLevel(level: number): Puzzle {
  const seed = Math.imul(level, 0x9e3779b1) ^ 0x2545f491;
  return generate(sizeForLevel(level), mulberry32(seed));
}
