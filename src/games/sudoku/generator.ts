import { mulberry32, type Rng } from '../../lib/rng';
import { ALL_DIGITS, BOX_OF, CELLS, COL_OF, ROW_OF, bitCount } from './grid';

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/**
 * Сколько цифр оставить открытыми. Чем меньше — тем сложнее.
 * Для «сложного» это нижняя цель: генератор убирает цифры, пока решение остаётся единственным.
 */
export const CLUES: Record<Difficulty, number> = { easy: 40, medium: 32, hard: 25 };

const DIFFICULTY_SALT: Record<Difficulty, number> = { easy: 0x51ed270b, medium: 0x2f6b9a13, hard: 0x7c3e8d45 };

/** Зерно задачи: задача «Средний №7» одинакова у всех игроков. */
export function seedFor(difficulty: Difficulty, number: number): number {
  return Math.imul(number, 0x9e3779b1) ^ DIFFICULTY_SALT[difficulty];
}

export interface SudokuPuzzle {
  /** Открытые цифры, 0 — пустая клетка. */
  puzzle: number[];
  /** Полностью заполненное решение. */
  solution: number[];
}

export function generateSudoku(difficulty: Difficulty, number: number): SudokuPuzzle {
  const rng = mulberry32(seedFor(difficulty, number));
  const solution = randomSolvedGrid(rng);
  const puzzle = solution.slice();
  const target = CLUES[difficulty];

  // Убираем цифры в случайном порядке; если решение перестало быть единственным — возвращаем цифру
  let clues = CELLS;
  for (const i of shuffle(Array.from({ length: CELLS }, (_, k) => k), rng)) {
    if (clues <= target) break;
    const value = puzzle[i];
    puzzle[i] = 0;
    if (countSolutions(puzzle, 2) === 1) clues--;
    else puzzle[i] = value;
  }
  return { puzzle, solution };
}

/**
 * Считает решения (но не больше limit — нам важно лишь «одно» или «больше одного»).
 * Перебор с возвратом; каждый раз берём клетку с наименьшим числом вариантов.
 */
export function countSolutions(grid: readonly number[], limit = 2): number {
  const g = grid.slice();
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  for (let i = 0; i < CELLS; i++) {
    const v = g[i];
    if (!v) continue;
    const bit = 1 << v;
    if (rows[ROW_OF[i]] & bit || cols[COL_OF[i]] & bit || boxes[BOX_OF[i]] & bit) return 0;
    rows[ROW_OF[i]] |= bit;
    cols[COL_OF[i]] |= bit;
    boxes[BOX_OF[i]] |= bit;
  }

  let found = 0;
  const search = (): boolean => {
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let i = 0; i < CELLS; i++) {
      if (g[i]) continue;
      const mask = ALL_DIGITS & ~(rows[ROW_OF[i]] | cols[COL_OF[i]] | boxes[BOX_OF[i]]);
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
    const r = ROW_OF[best];
    const c = COL_OF[best];
    const b = BOX_OF[best];
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << d;
      if (!(bestMask & bit)) continue;
      g[best] = d;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      if (search()) return true;
      g[best] = 0;
      rows[r] &= ~bit;
      cols[c] &= ~bit;
      boxes[b] &= ~bit;
    }
    return false;
  };
  search();
  return found;
}

/** Случайная полностью заполненная правильная сетка. */
function randomSolvedGrid(rng: Rng): number[] {
  const g = new Array<number>(CELLS).fill(0);
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);

  const fill = (i: number): boolean => {
    if (i === CELLS) return true;
    const r = ROW_OF[i];
    const c = COL_OF[i];
    const b = BOX_OF[i];
    const free = ALL_DIGITS & ~(rows[r] | cols[c] | boxes[b]);
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => free & (1 << d)), rng);
    for (const d of digits) {
      const bit = 1 << d;
      g[i] = d;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      if (fill(i + 1)) return true;
      g[i] = 0;
      rows[r] &= ~bit;
      cols[c] &= ~bit;
      boxes[b] &= ~bit;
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
