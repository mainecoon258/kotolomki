import { mulberry32, type Rng } from '../../lib/rng';
import { ALL_DIGITS, CELLS, CLASSIC, bitCount, geometryFor, type Geometry, type Variant } from './grid';
import { grade } from './solver';

/**
 * Версия генератора. Меняется, когда те же номер и сложность начинают давать другую задачу, —
 * тогда сохранённые партии старой версии продолжить нельзя.
 */
export const GENERATOR_VERSION = 2;

export const DIFFICULTIES = ['beginner', 'easy', 'medium', 'hard', 'expert'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Уровень приёмов, которые понадобятся (см. solver.ts). */
export const LEVEL_OF: Record<Difficulty, number> = { beginner: 1, easy: 2, medium: 3, hard: 4, expert: 5 };

/** Меньше этого числа открытых цифр не опускаемся — простым уровням не нужна «пустыня». */
const CLUE_FLOOR: Record<Difficulty, number> = { beginner: 38, easy: 31, medium: 17, hard: 17, expert: 17 };

/** Сколько раз пробуем получить задачу ровно нужного уровня. */
const MAX_ATTEMPTS = 60;

const DIFFICULTY_SALT: Record<Difficulty, number> = {
  beginner: 0x3a5c1e77,
  easy: 0x51ed270b,
  medium: 0x2f6b9a13,
  hard: 0x7c3e8d45,
  expert: 0x16f0a9cb,
};

/** У диагонального судоку свои задачи — зерно сдвинуто (у классики — как было). */
const VARIANT_SALT: Record<Variant, number> = { classic: 0, diagonal: 0x5bd1e995 };

/** Зерно задачи: задача «Средний №7» одинакова у всех игроков. */
export function seedFor(difficulty: Difficulty, number: number, variant: Variant = 'classic'): number {
  return (Math.imul(number, 0x9e3779b1) ^ DIFFICULTY_SALT[difficulty] ^ VARIANT_SALT[variant]) | 0;
}

export interface SudokuPuzzle {
  /** Открытые цифры, 0 — пустая клетка. */
  puzzle: number[];
  /** Полностью заполненное решение. */
  solution: number[];
  /** Настоящий уровень задачи по приёмам (обычно равен уровню сложности). */
  level: number;
}

/**
 * Берём случайную решённую сетку и убираем цифры, пока задача остаётся решаемой приёмами
 * не сложнее нужного уровня. Если в итоге она вышла проще — пробуем снова с новой сеткой.
 */
export function generateSudoku(difficulty: Difficulty, number: number, variant: Variant = 'classic'): SudokuPuzzle {
  const geo = geometryFor(variant);
  const rng = mulberry32(seedFor(difficulty, number, variant));
  const target = LEVEL_OF[difficulty];
  let best: SudokuPuzzle | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const candidate = carve(rng, target, CLUE_FLOOR[difficulty], geo);
    if (candidate.level === target) return candidate;
    if (!best || candidate.level > best.level) best = candidate;
  }
  return best!;
}

function carve(rng: Rng, maxLevel: number, minClues: number, geo: Geometry): SudokuPuzzle {
  const solution = randomSolvedGrid(rng, geo);
  const puzzle = solution.slice();
  let clues = CELLS;
  for (const i of shuffle(Array.from({ length: CELLS }, (_, k) => k), rng)) {
    if (clues <= minClues) break;
    const value = puzzle[i];
    puzzle[i] = 0;
    // grade решает задачу без угадывания — если решил, решение единственное
    if (grade(puzzle, maxLevel, geo) <= maxLevel) clues--;
    else puzzle[i] = value;
  }
  return { puzzle, solution, level: grade(puzzle, undefined, geo) };
}

/** Маски цифр, уже стоящих в каждой группе, — для быстрого перебора. */
function unitMasks(grid: readonly number[], geo: Geometry): number[] | null {
  const masks = new Array<number>(geo.units.length).fill(0);
  for (let i = 0; i < CELLS; i++) {
    const v = grid[i];
    if (!v) continue;
    const bit = 1 << v;
    for (const u of geo.unitsOf[i]) {
      if (masks[u] & bit) return null;
      masks[u] |= bit;
    }
  }
  return masks;
}

const usedAt = (masks: number[], geo: Geometry, i: number) => {
  let used = 0;
  for (const u of geo.unitsOf[i]) used |= masks[u];
  return used;
};

/**
 * Считает решения (но не больше limit — нам важно лишь «одно» или «больше одного»).
 * Перебор с возвратом; каждый раз берём клетку с наименьшим числом вариантов.
 */
export function countSolutions(grid: readonly number[], limit = 2, geo: Geometry = CLASSIC): number {
  const g = grid.slice();
  const masks = unitMasks(g, geo);
  if (!masks) return 0;

  let found = 0;
  const search = (): boolean => {
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let i = 0; i < CELLS; i++) {
      if (g[i]) continue;
      const mask = ALL_DIGITS & ~usedAt(masks, geo, i);
      const count = bitCount(mask);
      if (count === 0) return false;
      if (count < bestCount) {
        best = i;
        bestMask = mask;
        bestCount = count;
        if (count === 1) break;
      }
    }
    if (best < 0) {
      found++;
      return found >= limit;
    }
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << d;
      if (!(bestMask & bit)) continue;
      g[best] = d;
      for (const u of geo.unitsOf[best]) masks[u] |= bit;
      if (search()) return true;
      g[best] = 0;
      for (const u of geo.unitsOf[best]) masks[u] &= ~bit;
    }
    return false;
  };
  search();
  return found;
}

/** Случайная полностью заполненная правильная сетка. */
function randomSolvedGrid(rng: Rng, geo: Geometry): number[] {
  const g = new Array<number>(CELLS).fill(0);
  const masks = new Array<number>(geo.units.length).fill(0);

  const fill = (i: number): boolean => {
    if (i === CELLS) return true;
    const free = ALL_DIGITS & ~usedAt(masks, geo, i);
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => free & (1 << d)), rng);
    for (const d of digits) {
      const bit = 1 << d;
      g[i] = d;
      for (const u of geo.unitsOf[i]) masks[u] |= bit;
      if (fill(i + 1)) return true;
      g[i] = 0;
      for (const u of geo.unitsOf[i]) masks[u] &= ~bit;
    }
    return false;
  };
  fill(0);
  return g;
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
