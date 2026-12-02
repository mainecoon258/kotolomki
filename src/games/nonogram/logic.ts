/**
 * Нонограмма: поле size×size, у каждой строки и столбца — числа (длины закрашенных отрезков
 * по порядку). Клетки нумеруются построчно: индекс = строка * size + столбец.
 *
 * Значения клеток: -1 — неизвестно, 0 — пусто (крестик), 1 — закрашено.
 */

export type Cell = -1 | 0 | 1;

export interface Clues {
  rows: number[][];
  cols: number[][];
}

/** Длины закрашенных отрезков в линии. Пустая линия — пустой массив (на экране — «0»). */
export function lineClue(line: readonly boolean[]): number[] {
  const clue: number[] = [];
  let run = 0;
  for (const filled of line) {
    if (filled) run++;
    else if (run) {
      clue.push(run);
      run = 0;
    }
  }
  if (run) clue.push(run);
  return clue;
}

export function rowCells(size: number, row: number): number[] {
  return Array.from({ length: size }, (_, c) => row * size + c);
}

export function colCells(size: number, col: number): number[] {
  return Array.from({ length: size }, (_, r) => r * size + col);
}

export function cluesFor(solution: readonly boolean[], size: number): Clues {
  const pick = (cells: number[]) => lineClue(cells.map((i) => solution[i]));
  return {
    rows: Array.from({ length: size }, (_, r) => pick(rowCells(size, r))),
    cols: Array.from({ length: size }, (_, c) => pick(colCells(size, c))),
  };
}

/**
 * Решение одной линии: для каждой клетки выясняем, может ли она быть закрашенной и может ли
 * быть пустой хоть в одной расстановке отрезков, согласной с уже известными клетками.
 * Если вариант один — клетка определена. null — противоречие (расстановок нет).
 *
 * before[b][i] — первые b отрезков помещаются в клетки [0, i);
 * after[b][i]  — отрезки b… помещаются в клетки [i, n).
 */
export function solveLine(clue: readonly number[], line: readonly Cell[]): Cell[] | null {
  const n = line.length;
  const k = clue.length;
  const notFilled = (i: number) => line[i] !== 1;
  const notEmpty = (from: number, to: number) => {
    for (let i = from; i < to; i++) if (line[i] === 0) return false;
    return true;
  };

  const before = Array.from({ length: k + 1 }, () => new Array<boolean>(n + 1).fill(false));
  before[0][0] = true;
  for (let i = 1; i <= n; i++) before[0][i] = before[0][i - 1] && notFilled(i - 1);
  for (let b = 1; b <= k; b++) {
    const len = clue[b - 1];
    for (let i = 1; i <= n; i++) {
      let ok = before[b][i - 1] && notFilled(i - 1);
      const start = i - len;
      if (!ok && start >= 0 && notEmpty(start, i)) {
        ok = start === 0 ? b === 1 : notFilled(start - 1) && before[b - 1][start - 1];
      }
      before[b][i] = ok;
    }
  }

  const after = Array.from({ length: k + 1 }, () => new Array<boolean>(n + 2).fill(false));
  after[k][n] = true;
  after[k][n + 1] = true;
  for (let i = n - 1; i >= 0; i--) after[k][i] = after[k][i + 1] && notFilled(i);
  for (let b = k - 1; b >= 0; b--) {
    const len = clue[b];
    for (let i = n - 1; i >= 0; i--) {
      let ok = after[b][i + 1] && notFilled(i);
      const end = i + len;
      if (!ok && end <= n && notEmpty(i, end)) {
        ok = end === n ? b === k - 1 : notFilled(end) && after[b + 1][end + 1];
      }
      after[b][i] = ok;
    }
  }

  const canFill = new Array<boolean>(n).fill(false);
  const canEmpty = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    if (!notFilled(i)) continue;
    for (let b = 0; b <= k; b++) {
      if (before[b][i] && after[b][i + 1]) {
        canEmpty[i] = true;
        break;
      }
    }
  }
  for (let b = 0; b < k; b++) {
    const len = clue[b];
    for (let start = 0; start + len <= n; start++) {
      const end = start + len;
      if (!notEmpty(start, end)) continue;
      const leftOk = start === 0 ? b === 0 : notFilled(start - 1) && before[b][start - 1];
      if (!leftOk) continue;
      const rightOk = end === n ? b === k - 1 : notFilled(end) && after[b + 1][end + 1];
      if (!rightOk) continue;
      for (let i = start; i < end; i++) canFill[i] = true;
    }
  }

  const result: Cell[] = new Array(n);
  for (let i = 0; i < n; i++) {
    if (!canFill[i] && !canEmpty[i]) return null;
    result[i] = canFill[i] && canEmpty[i] ? -1 : canFill[i] ? 1 : 0;
  }
  return result;
}

export interface SolveResult {
  grid: Cell[];
  solved: boolean;
  contradiction: boolean;
}

/** Решаем линию за линией, пока что-то меняется. Угадывания нет — только логика. */
export function solveGrid(clues: Clues, size: number, known: readonly Cell[]): SolveResult {
  const grid = known.slice() as Cell[];
  const lines = [
    ...clues.rows.map((clue, r) => ({ clue, cells: rowCells(size, r) })),
    ...clues.cols.map((clue, c) => ({ clue, cells: colCells(size, c) })),
  ];
  const dirty = new Set(lines.map((_, i) => i));
  while (dirty.size) {
    const index = dirty.values().next().value as number;
    dirty.delete(index);
    const { clue, cells } = lines[index];
    const solved = solveLine(clue, cells.map((i) => grid[i]));
    if (!solved) return { grid, solved: false, contradiction: true };
    cells.forEach((cell, j) => {
      if (grid[cell] !== solved[j]) {
        grid[cell] = solved[j];
        // Клетка изменилась — перепроверим пересекающую линию
        const row = Math.floor(cell / size);
        const col = cell % size;
        dirty.add(index < size ? size + col : row);
      }
    });
  }
  return { grid, solved: !grid.includes(-1), contradiction: false };
}

/**
 * Какие клетки открыть заранее, чтобы картинка решалась одной логикой.
 * Для удачных картинок — ни одной. Иначе по одной открываем ту, что даёт больше всего выводов.
 */
export function chooseGivens(solution: readonly boolean[], size: number): number[] {
  const clues = cluesFor(solution, size);
  const known: Cell[] = new Array(size * size).fill(-1);
  const givens: number[] = [];
  for (;;) {
    const state = solveGrid(clues, size, known);
    if (state.solved) return givens;
    let best = -1;
    let bestKnown = -1;
    for (let i = 0; i < state.grid.length; i++) {
      if (state.grid[i] !== -1) continue;
      const trial = state.grid.slice();
      trial[i] = solution[i] ? 1 : 0;
      const result = solveGrid(clues, size, trial);
      const count = result.grid.filter((v) => v !== -1).length;
      if (count > bestKnown) {
        best = i;
        bestKnown = count;
      }
    }
    givens.push(best);
    known[best] = solution[best] ? 1 : 0;
  }
}

export type NonogramHint =
  | { kind: 'error'; cell: number }
  | { kind: 'deduce'; cell: number; value: 0 | 1; line: { type: 'row' | 'col'; index: number } };

/**
 * Подсказка: сначала ошибка игрока (закрашено лишнее или крестик на нужной клетке),
 * иначе — клетка, которую можно вывести из чисел одной линии и уже верно отмеченных клеток.
 * Закрашивание показываем охотнее, чем крестик.
 */
export function findHint(
  solution: readonly boolean[],
  size: number,
  clues: Clues,
  marks: readonly Cell[],
): NonogramHint | null {
  for (let i = 0; i < marks.length; i++) {
    if ((marks[i] === 1 && !solution[i]) || (marks[i] === 0 && solution[i])) return { kind: 'error', cell: i };
  }
  let fallback: NonogramHint | null = null;
  const tryLine = (type: 'row' | 'col', index: number, clue: number[], cells: number[]): NonogramHint | null => {
    const solved = solveLine(clue, cells.map((i) => marks[i]));
    if (!solved) return null;
    for (let j = 0; j < cells.length; j++) {
      if (marks[cells[j]] !== -1 || solved[j] === -1) continue;
      const hint: NonogramHint = { kind: 'deduce', cell: cells[j], value: solved[j] as 0 | 1, line: { type, index } };
      if (solved[j] === 1) return hint;
      fallback ??= hint;
    }
    return null;
  };
  for (let r = 0; r < size; r++) {
    const hint = tryLine('row', r, clues.rows[r], rowCells(size, r));
    if (hint) return hint;
  }
  for (let c = 0; c < size; c++) {
    const hint = tryLine('col', c, clues.cols[c], colCells(size, c));
    if (hint) return hint;
  }
  return fallback;
}
