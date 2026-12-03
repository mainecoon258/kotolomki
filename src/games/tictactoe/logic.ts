import type { Rng } from '../../lib/rng';

/**
 * Крестики-нолики: правила и кот-соперник.
 * Поле — массив клеток по строкам: 0 — пусто, 1 — крестик, 2 — нолик.
 */

export type Size = 'small' | 'big';
export const SIZES: Size[] = ['small', 'big'];
/** n — сторона поля, line — сколько знаков подряд нужно собрать (на большом поле можно и больше). */
export const BOARD: Record<Size, { n: number; line: number }> = {
  small: { n: 3, line: 3 },
  big: { n: 10, line: 5 },
};

export const X = 1;
export const O = 2;
export type Mark = typeof X | typeof O;
export type Cell = 0 | Mark;
export const other = (m: Mark): Mark => (m === X ? O : X);

/** Уровни кота-соперника. */
export type Level = 'kitten' | 'cat' | 'wise';
export const LEVELS: Level[] = ['kitten', 'cat', 'wise'];

export type Outcome = { winner: Mark; cells: number[] } | { winner: 0; cells: [] } | null;

// ---------- Линии ----------

const windowCache = new Map<Size, { windows: number[][]; byCell: number[][] }>();

/** Все отрезки длины line (по горизонтали, вертикали и двум диагоналям) и какие из них проходят через каждую клетку. */
export function windowsOf(size: Size): { windows: number[][]; byCell: number[][] } {
  const cached = windowCache.get(size);
  if (cached) return cached;
  const { n, line } = BOARD[size];
  const windows: number[][] = [];
  const byCell: number[][] = Array.from({ length: n * n }, () => []);
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ]) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const endX = x + dx * (line - 1);
        const endY = y + dy * (line - 1);
        if (endX < 0 || endX >= n || endY < 0 || endY >= n) continue;
        const cells = Array.from({ length: line }, (_, k) => (y + dy * k) * n + x + dx * k);
        for (const c of cells) byCell[c].push(windows.length);
        windows.push(cells);
      }
    }
  }
  const result = { windows, byCell };
  windowCache.set(size, result);
  return result;
}

export const emptyBoard = (size: Size): Cell[] => new Array<Cell>(BOARD[size].n ** 2).fill(0);

/** Чей ход: первым ходит starter, дальше по очереди. */
export function turnOf(board: readonly Cell[], starter: Mark): Mark {
  const placed = board.filter((c) => c !== 0).length;
  return placed % 2 === 0 ? starter : other(starter);
}

/** Итог партии: победитель и клетки его линий, ничья (поле заполнено) или null — игра идёт. */
export function outcome(board: readonly Cell[], size: Size): Outcome {
  const { windows } = windowsOf(size);
  const won = new Set<number>();
  let winner: Mark | 0 = 0;
  for (const w of windows) {
    const first = board[w[0]];
    if (first !== 0 && w.every((c) => board[c] === first)) {
      winner = first;
      for (const c of w) won.add(c);
    }
  }
  if (winner) return { winner, cells: [...won].sort((a, b) => a - b) };
  if (board.every((c) => c !== 0)) return { winner: 0, cells: [] };
  return null;
}

/** Партия по списку ходов. null — если в списке есть занятая клетка или ход после конца партии. */
export function replay(size: Size, starter: Mark, moves: readonly number[]): Cell[] | null {
  const board = emptyBoard(size);
  let mark = starter;
  for (const m of moves) {
    if (!Number.isInteger(m) || m < 0 || m >= board.length || board[m] !== 0 || outcome(board, size)) return null;
    board[m] = mark;
    mark = other(mark);
  }
  return board;
}

const empties = (board: readonly Cell[]) => board.flatMap((c, i) => (c === 0 ? [i] : []));
const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)];

/** Клетки, поставив в которые, mark сразу собирает линию. */
export function winningCells(board: readonly Cell[], size: Size, mark: Mark): number[] {
  const { windows } = windowsOf(size);
  const result = new Set<number>();
  for (const w of windows) {
    let own = 0;
    let gap = -1;
    for (const c of w) {
      if (board[c] === mark) own++;
      else if (board[c] === 0) gap = c;
      else {
        gap = -2;
        break;
      }
    }
    if (gap >= 0 && own === w.length - 1) result.add(gap);
  }
  return [...result];
}

// ---------- Маленькое поле: полный перебор ----------

const smallMemo = new Map<string, number>();

/** Оценка позиции для того, кто ходит: +10…, если он выиграет при лучшей игре, 0 — ничья, минус — проигрыш. */
function smallValue(board: Cell[], toMove: Mark): number {
  const key = board.join('') + toMove;
  const cached = smallMemo.get(key);
  if (cached !== undefined) return cached;
  let best = -Infinity;
  const free = empties(board);
  for (const i of free) {
    board[i] = toMove;
    const result = outcome(board, 'small');
    // Чем быстрее победа (больше свободных клеток осталось), тем она ценнее
    const value = result ? (result.winner ? free.length : 0) : -smallValue(board, other(toMove));
    board[i] = 0;
    if (value > best) best = value;
  }
  smallMemo.set(key, best);
  return best;
}

/** Оценка каждого свободного хода на поле 3×3 для того, кто ходит. */
export function smallMoveValues(board: readonly Cell[], me: Mark): Map<number, number> {
  const work = board.slice();
  const values = new Map<number, number>();
  const free = empties(work);
  for (const i of free) {
    work[i] = me;
    const result = outcome(work, 'small');
    values.set(i, result ? (result.winner ? free.length : 0) : -smallValue(work, other(me)));
    work[i] = 0;
  }
  return values;
}

/** Углы и центр ставят больше ловушек, чем края, — при равной оценке мудрый кот выбирает их. */
const SMALL_PREFERENCE = [2, 1, 2, 1, 3, 1, 2, 1, 2];

function smallMove(board: readonly Cell[], me: Mark, level: Level, rng: Rng): number {
  const values = smallMoveValues(board, me);
  const free = [...values.keys()];
  const top = Math.max(...values.values());
  const best = free.filter((i) => values.get(i) === top);
  if (level === 'wise') {
    const pref = Math.max(...best.map((i) => SMALL_PREFERENCE[i]));
    return pick(
      best.filter((i) => SMALL_PREFERENCE[i] === pref),
      rng,
    );
  }
  if (level === 'cat') {
    // Кот всегда видит свою победу в один ход и закрывает чужую, а в остальном иногда ошибается
    const win = winningCells(board, 'small', me);
    if (win.length) return pick(win, rng);
    const block = winningCells(board, 'small', other(me));
    if (block.length) return pick(block, rng);
    return rng() < 0.6 ? pick(best, rng) : pick(free, rng);
  }
  // Котёнок: чаще ходит куда попало
  return rng() < 0.3 ? pick(best, rng) : pick(free, rng);
}

// ---------- Большое поле: оценка по отрезкам из пяти клеток ----------

/** Сколько стоит поставить знак в отрезок, где уже k своих (и нет чужих). */
const ATTACK = [2, 20, 250, 5000, 1_000_000];
/** Сколько стоит перекрыть отрезок, где уже k чужих (и нет своих). */
const DEFENSE = [0, 10, 120, 1500, 200_000];

/** Ценность хода в клетку i для mark: свои отрезки растут, чужие перекрываются. */
export function moveScore(board: readonly Cell[], size: Size, i: number, mark: Mark, defense = 1): number {
  const { windows, byCell } = windowsOf(size);
  let score = 0;
  for (const wi of byCell[i]) {
    let own = 0;
    let theirs = 0;
    for (const c of windows[wi]) {
      if (board[c] === mark) own++;
      else if (board[c] !== 0) theirs++;
    }
    if (theirs === 0) score += ATTACK[own];
    else if (own === 0) score += DEFENSE[theirs] * defense;
  }
  return score;
}

/** Свободные клетки рядом с уже стоящими знаками (не дальше двух клеток), на пустом поле — центр. */
export function candidates(board: readonly Cell[], size: Size, reach = 2): number[] {
  const { n } = BOARD[size];
  const near = new Set<number>();
  board.forEach((c, i) => {
    if (c === 0) return;
    const x = i % n;
    const y = Math.floor(i / n);
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < n && ny >= 0 && ny < n && board[ny * n + nx] === 0) near.add(ny * n + nx);
      }
    }
  });
  if (near.size) return [...near];
  const mid = Math.floor((n - 1) / 2);
  return [mid * n + mid, mid * n + mid + 1, (mid + 1) * n + mid, (mid + 1) * n + mid + 1].filter((i) => board[i] === 0);
}

function ranked(board: readonly Cell[], size: Size, mark: Mark, defense = 1): { i: number; score: number }[] {
  return candidates(board, size)
    .map((i) => ({ i, score: moveScore(board, size, i, mark, defense) }))
    .sort((a, b) => b.score - a.score);
}

/** Оценка позиции для mark, когда ход его: свои отрезки — плюс, чужие — минус. */
function evaluate(board: readonly Cell[], size: Size, mark: Mark): number {
  const { windows } = windowsOf(size);
  let total = 0;
  for (const w of windows) {
    let own = 0;
    let theirs = 0;
    for (const c of w) {
      if (board[c] === mark) own++;
      else if (board[c] !== 0) theirs++;
    }
    if (own && !theirs) total += own === 4 ? 1_000_000 : ATTACK[own];
    else if (theirs && !own) total -= theirs === 4 ? 50_000 : ATTACK[theirs] * 0.8;
  }
  return total;
}

/** Ход среди почти лучших — чтобы кот не играл каждую партию одинаково. */
function nearBest(list: { i: number; score: number }[], rng: Rng, ratio: number): number {
  const top = list[0].score;
  return pick(
    list.filter((m) => m.score >= top * ratio),
    rng,
  ).i;
}

function bigMove(board: readonly Cell[], me: Mark, level: Level, rng: Rng): number {
  const size: Size = 'big';
  if (level === 'kitten') {
    // Котёнок плохо смотрит на чужие линии и часто ставит просто рядом
    const list = ranked(board, size, me, 0.35);
    if (rng() < 0.45) return nearBest(list, rng, 0.8);
    const close = candidates(board, size, 1);
    return pick(close.length ? close : list.map((m) => m.i), rng);
  }
  const list = ranked(board, size, me);
  if (level === 'cat') return nearBest(list, rng, 0.9);

  // Мудрый кот: своя победа, чужая победа, а дальше — на ход вперёд за обоих
  const win = winningCells(board, size, me);
  if (win.length) return pick(win, rng);
  const threat = winningCells(board, size, other(me));
  if (threat.length) return pick(threat, rng);
  const work = board.slice();
  let bestValue = -Infinity;
  let bestMoves: number[] = [];
  for (const { i } of list.slice(0, 10)) {
    work[i] = me;
    let worst = Infinity;
    if (winningCells(work, size, me).length >= 2) worst = 900_000; // две угрозы сразу — не закрыть обе
    else {
      for (const { i: j } of ranked(work, size, other(me)).slice(0, 8)) {
        work[j] = other(me);
        const value = winningCells(work, size, other(me)).length >= 2 ? -900_000 : evaluate(work, size, me);
        work[j] = 0;
        worst = Math.min(worst, value);
      }
    }
    work[i] = 0;
    if (worst > bestValue + 1e-9) {
      bestValue = worst;
      bestMoves = [i];
    } else if (Math.abs(worst - bestValue) <= 1e-9) bestMoves.push(i);
  }
  return pick(bestMoves, rng);
}

/** Ход кота. Поле не меняет. */
export function chooseMove(board: readonly Cell[], size: Size, me: Mark, level: Level, rng: Rng = Math.random): number {
  return size === 'small' ? smallMove(board, me, level, rng) : bigMove(board, me, level, rng);
}
