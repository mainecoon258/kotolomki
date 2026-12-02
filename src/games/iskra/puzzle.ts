import type { Rng } from '../../lib/rng';

/**
 * Поле — квадрат size×size из плиток. У каждой плитки есть «выходы» труб в стороны:
 * направление 0 — вверх, 1 — вправо, 2 — вниз, 3 — влево. Набор выходов хранится
 * битовой маской (1 << направление).
 *
 * Уровень строится так: сначала рисуем дерево труб, которое соединяет все клетки с ядром
 * (это и есть решение), потом случайно поворачиваем плитки. Поэтому решение есть всегда.
 */

export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

export interface Puzzle {
  size: number;
  /** Индекс клетки с ядром (источником энергии). */
  source: number;
  /** Маски плиток в решённом положении. */
  base: number[];
  /** Сколько раз каждую плитку повернули по часовой стрелке (текущее положение). */
  turns: number[];
  /** Положение плиток в начале уровня — для кнопки «Заново». */
  initialTurns: number[];
}

const opposite = (dir: number) => (dir + 2) % 4;

/** Поворачивает маску на `turns` четвертей по часовой стрелке. */
export function rotateMask(mask: number, turns: number): number {
  const r = ((turns % 4) + 4) % 4;
  return ((mask << r) | (mask >> (4 - r))) & 15;
}

export function bitCount(mask: number): number {
  let count = 0;
  for (let m = mask; m; m &= m - 1) count++;
  return count;
}

/** Индекс соседа в направлении `dir` или -1, если это край поля. */
export function neighbor(size: number, index: number, dir: number): number {
  const x = (index % size) + DX[dir];
  const y = Math.floor(index / size) + DY[dir];
  return x < 0 || y < 0 || x >= size || y >= size ? -1 : y * size + x;
}

export function maskAt(p: Puzzle, index: number): number {
  return rotateMask(p.base[index], p.turns[index]);
}

/** Случайное остовное дерево от ядра. Старается не делать плиток с 4 выходами — они скучные. */
function buildTree(size: number, source: number, rng: Rng): number[] {
  const total = size * size;
  const masks = new Array<number>(total).fill(0);
  const inTree = new Array<boolean>(total).fill(false);
  inTree[source] = true;

  for (let added = 1; added < total; added++) {
    const preferred: [number, number, number][] = [];
    const any: [number, number, number][] = [];
    for (let i = 0; i < total; i++) {
      if (!inTree[i]) continue;
      for (let d = 0; d < 4; d++) {
        const j = neighbor(size, i, d);
        if (j < 0 || inTree[j]) continue;
        any.push([i, d, j]);
        if (bitCount(masks[i]) < 3) preferred.push([i, d, j]);
      }
    }
    const pool = preferred.length > 0 ? preferred : any;
    const [i, d, j] = pool[Math.floor(rng() * pool.length)];
    masks[i] |= 1 << d;
    masks[j] |= 1 << opposite(d);
    inTree[j] = true;
  }
  return masks;
}

export function generate(size: number, rng: Rng): Puzzle {
  const center = Math.floor(size / 2);
  const source = center * size + center;
  const base = buildTree(size, source, rng);
  const puzzle: Puzzle = { size, source, base, turns: [], initialTurns: [] };
  const minScramble = Math.ceil(base.length * 0.4);

  for (let attempt = 0; attempt < 30; attempt++) {
    puzzle.turns = base.map(() => Math.floor(rng() * 4));
    if (!isSolved(puzzle) && minMoves(base, puzzle.turns) >= minScramble) break;
  }
  // На крошечных полях перемешивание теоретически может совпасть с решением — сбиваем одну плитку
  if (isSolved(puzzle)) {
    const i = base.findIndex((m) => rotateMask(m, 1) !== m);
    puzzle.turns[i] += 1;
  }
  puzzle.initialTurns = puzzle.turns.slice();
  return puzzle;
}

/** Какие клетки получают энергию: обход от ядра по совпадающим выходам соседей. */
export function poweredCells(p: Puzzle): boolean[] {
  const on = new Array<boolean>(p.size * p.size).fill(false);
  const stack = [p.source];
  on[p.source] = true;
  while (stack.length > 0) {
    const i = stack.pop()!;
    const mask = maskAt(p, i);
    for (let d = 0; d < 4; d++) {
      if (!(mask & (1 << d))) continue;
      const j = neighbor(p.size, i, d);
      if (j < 0 || on[j]) continue;
      if (maskAt(p, j) & (1 << opposite(d))) {
        on[j] = true;
        stack.push(j);
      }
    }
  }
  return on;
}

/** Решено, если ни одна труба не торчит «в пустоту» и энергия дошла до всех клеток. */
export function isSolved(p: Puzzle): boolean {
  const total = p.size * p.size;
  for (let i = 0; i < total; i++) {
    const mask = maskAt(p, i);
    for (let d = 0; d < 4; d++) {
      if (!(mask & (1 << d))) continue;
      const j = neighbor(p.size, i, d);
      if (j < 0 || !(maskAt(p, j) & (1 << opposite(d)))) return false;
    }
  }
  return poweredCells(p).every(Boolean);
}

/** Сколько поворотов по часовой нужно плитке, чтобы встать в решённое положение. */
export function turnsToSolve(base: number, turns: number): number {
  for (let t = 0; t < 4; t++) {
    if (rotateMask(base, turns + t) === base) return t;
  }
  return 0;
}

export function minMoves(base: number[], turns: number[]): number {
  return base.reduce((sum, mask, i) => sum + turnsToSolve(mask, turns[i]), 0);
}

/** «Цель» уровня — минимум ходов для решения из начального положения. */
export function par(p: Puzzle): number {
  return minMoves(p.base, p.initialTurns);
}

export function rotateTile(p: Puzzle, index: number): void {
  p.turns[index] += 1;
}

export function resetPuzzle(p: Puzzle): void {
  p.turns = p.initialTurns.slice();
}
