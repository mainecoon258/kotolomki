import {
  ALL_DIGITS,
  BOX_OF,
  CELLS,
  CLASSIC,
  COL_OF,
  ROW_OF,
  bitCount,
  digitsOf,
  firstDigit,
  type Geometry,
} from './grid';

/**
 * Решатель «как человек»: на каждом шаге ищет самый простой приём, который двигает решение.
 * Уровень задачи — самый трудный приём, без которого её не решить.
 *
 * 1 — последняя цифра в группе, единственное место для цифры в квадрате
 * 2 — единственное место в строке/столбце/диагонали, единственная цифра для клетки
 * 3 — указывающая пара, строка/столбец и квадрат, открытая пара
 * 4 — скрытая пара, открытая и скрытая тройки
 * 5 — X-крыло, XY-крыло
 *
 * Работает с любой «геометрией»: классикой и диагональным судоку (там к группам добавлены диагонали).
 */

export type Technique =
  | 'lastDigit'
  | 'hiddenSingleBox'
  | 'hiddenSingleLine'
  | 'nakedSingle'
  | 'pointing'
  | 'claiming'
  | 'nakedPair'
  | 'hiddenPair'
  | 'nakedTriple'
  | 'hiddenTriple'
  | 'xWing'
  | 'xyWing';

export const TECHNIQUE_LEVEL: Record<Technique, number> = {
  lastDigit: 1,
  hiddenSingleBox: 1,
  hiddenSingleLine: 2,
  nakedSingle: 2,
  pointing: 3,
  claiming: 3,
  nakedPair: 3,
  hiddenPair: 4,
  nakedTriple: 4,
  hiddenTriple: 4,
  xWing: 5,
  xyWing: 5,
};

export const MAX_LEVEL = 5;
/** Задачу не решить нашими приёмами (или она сложнее заданного предела). */
export const TOO_HARD = 6;

export interface Placement {
  cell: number;
  digit: number;
}

export interface Step {
  technique: Technique;
  /** Цифра, которую можно поставить (для «одиночек»). */
  place: Placement | null;
  /** Кандидаты, которые можно вычеркнуть. */
  eliminate: Placement[];
  /** Клетки, на которых держится вывод: пара, тройка, углы X-крыла… */
  pattern: number[];
  /** Группы (индексы в geo.units), о которых идёт речь. */
  units: number[];
  digits: number[];
}

/** Поле решателя: цифры и кандидаты (маски) для каждой пустой клетки. */
export interface Board {
  geo: Geometry;
  values: number[];
  cand: number[];
  /** Сколько клеток ещё пусто. */
  left: number;
}

export function boardFrom(values: readonly number[], geo: Geometry = CLASSIC): Board {
  const v = values.slice();
  const cand = new Array<number>(CELLS).fill(0);
  let left = 0;
  for (let i = 0; i < CELLS; i++) {
    if (v[i]) continue;
    left++;
    let used = 0;
    for (const p of geo.peers[i]) if (v[p]) used |= 1 << v[p];
    cand[i] = ALL_DIGITS & ~used;
  }
  return { geo, values: v, cand, left };
}

export function applyStep(b: Board, step: Step): void {
  if (step.place) {
    const { cell, digit } = step.place;
    b.values[cell] = digit;
    b.cand[cell] = 0;
    b.left--;
    const bit = 1 << digit;
    for (const p of b.geo.peers[cell]) b.cand[p] &= ~bit;
  }
  for (const { cell, digit } of step.eliminate) b.cand[cell] &= ~(1 << digit);
}

const make = (
  technique: Technique,
  place: Placement | null,
  eliminate: Placement[],
  pattern: number[],
  units: number[],
  digits: number[],
): Step => ({ technique, place, eliminate, pattern, units, digits });

/** Квадраты 3×3 — группы 18…26. */
const BOX_UNITS = Array.from({ length: 9 }, (_, k) => 18 + k);
/** Строки, столбцы и (если есть) диагонали. */
const lineUnits = (geo: Geometry) =>
  Array.from({ length: geo.units.length }, (_, u) => u).filter((u) => u < 18 || u >= 27);

// ---------- Приёмы ----------

/** В группе осталась одна пустая клетка. */
function lastDigit(b: Board): Step | null {
  for (let u = 0; u < b.geo.units.length; u++) {
    let used = 0;
    let empty = -1;
    let count = 0;
    for (const c of b.geo.units[u]) {
      if (b.values[c]) used |= 1 << b.values[c];
      else {
        count++;
        empty = c;
      }
    }
    if (count !== 1) continue;
    const d = firstDigit(ALL_DIGITS & ~used);
    if (b.cand[empty] & (1 << d)) return make('lastDigit', { cell: empty, digit: d }, [], [], [u], [d]);
  }
  return null;
}

/** Цифре в группе осталось одно место. */
function hiddenSingle(b: Board, units: readonly number[], technique: Technique): Step | null {
  for (const u of units) {
    let placed = 0;
    for (const c of b.geo.units[u]) if (b.values[c]) placed |= 1 << b.values[c];
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << d;
      if (placed & bit) continue;
      let at = -1;
      let count = 0;
      for (const c of b.geo.units[u]) {
        if (b.cand[c] & bit) {
          count++;
          at = c;
          if (count > 1) break;
        }
      }
      if (count === 1) return make(technique, { cell: at, digit: d }, [], [], [u], [d]);
    }
  }
  return null;
}

/** В клетку подходит одна цифра. */
function nakedSingle(b: Board): Step | null {
  for (let c = 0; c < CELLS; c++) {
    const m = b.cand[c];
    if (b.values[c] || !m || m & (m - 1)) continue;
    const d = firstDigit(m);
    return make('nakedSingle', { cell: c, digit: d }, [], [], [...b.geo.unitsOf[c]], [d]);
  }
  return null;
}

/** В квадрате цифра может стоять только на одной линии → убираем её с этой линии вне квадрата. */
function pointing(b: Board): Step | null {
  for (let u = 18; u < 27; u++) {
    const box = u - 18;
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << d;
      const cells = b.geo.units[u].filter((c) => b.cand[c] & bit);
      if (cells.length < 2) continue;
      let line: number;
      if (cells.every((c) => ROW_OF[c] === ROW_OF[cells[0]])) line = ROW_OF[cells[0]];
      else if (cells.every((c) => COL_OF[c] === COL_OF[cells[0]])) line = 9 + COL_OF[cells[0]];
      else continue;
      const eliminate = b.geo.units[line]
        .filter((c) => BOX_OF[c] !== box && b.cand[c] & bit)
        .map((cell) => ({ cell, digit: d }));
      if (eliminate.length) return make('pointing', null, eliminate, cells, [u, line], [d]);
    }
  }
  return null;
}

/** На линии цифра может стоять только внутри одного квадрата → убираем её из остального квадрата. */
function claiming(b: Board): Step | null {
  for (let u = 0; u < 18; u++) {
    const onLine = (c: number) => (u < 9 ? ROW_OF[c] === u : COL_OF[c] === u - 9);
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << d;
      const cells = b.geo.units[u].filter((c) => b.cand[c] & bit);
      if (cells.length < 2) continue;
      const box = BOX_OF[cells[0]];
      if (!cells.every((c) => BOX_OF[c] === box)) continue;
      const eliminate = b.geo.units[18 + box]
        .filter((c) => !onLine(c) && b.cand[c] & bit)
        .map((cell) => ({ cell, digit: d }));
      if (eliminate.length) return make('claiming', null, eliminate, cells, [u, 18 + box], [d]);
    }
  }
  return null;
}

/** N клеток группы вместе могут содержать только N цифр → эти цифры не встретятся в других клетках группы. */
function nakedSubset(b: Board, size: number, technique: Technique): Step | null {
  for (let u = 0; u < b.geo.units.length; u++) {
    const unit = b.geo.units[u];
    const cells = unit.filter((c) => !b.values[c] && bitCount(b.cand[c]) <= size);
    for (const combo of combinations(cells, size)) {
      const union = combo.reduce((m, c) => m | b.cand[c], 0);
      if (bitCount(union) !== size) continue;
      const eliminate: Placement[] = [];
      for (const c of unit) {
        if (b.values[c] || combo.includes(c)) continue;
        for (const d of digitsOf(b.cand[c] & union)) eliminate.push({ cell: c, digit: d });
      }
      if (eliminate.length) return make(technique, null, eliminate, combo, [u], digitsOf(union));
    }
  }
  return null;
}

/** N цифр группы помещаются только в N клеток → других цифр в этих клетках быть не может. */
function hiddenSubset(b: Board, size: number, technique: Technique): Step | null {
  for (let u = 0; u < b.geo.units.length; u++) {
    const unit = b.geo.units[u];
    const positions = new Array<number>(10).fill(0);
    for (let k = 0; k < 9; k++) {
      for (const d of digitsOf(b.cand[unit[k]])) positions[d] |= 1 << k;
    }
    const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => {
      const n = bitCount(positions[d]);
      return n >= 2 && n <= size;
    });
    for (const combo of combinations(digits, size)) {
      const where = combo.reduce((m, d) => m | positions[d], 0);
      if (bitCount(where) !== size) continue;
      const keep = combo.reduce((m, d) => m | (1 << d), 0);
      const cells = unit.filter((_, k) => where & (1 << k));
      const eliminate: Placement[] = [];
      for (const c of cells) for (const d of digitsOf(b.cand[c] & ~keep)) eliminate.push({ cell: c, digit: d });
      if (eliminate.length) return make(technique, null, eliminate, cells, [u], combo);
    }
  }
  return null;
}

/** В двух строках цифра стоит только в двух одинаковых столбцах (или наоборот). */
function xWing(b: Board): Step | null {
  for (let d = 1; d <= 9; d++) {
    const bit = 1 << d;
    for (const byRow of [true, false]) {
      const lines: { line: number; mask: number }[] = [];
      for (let k = 0; k < 9; k++) {
        const unit = b.geo.units[byRow ? k : 9 + k];
        let mask = 0;
        for (let j = 0; j < 9; j++) if (b.cand[unit[j]] & bit) mask |= 1 << j;
        if (bitCount(mask) === 2) lines.push({ line: byRow ? k : 9 + k, mask });
      }
      for (let i = 0; i < lines.length; i++) {
        for (let j = i + 1; j < lines.length; j++) {
          if (lines[i].mask !== lines[j].mask) continue;
          const spots = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((p) => lines[i].mask & (1 << p));
          const base = [lines[i].line, lines[j].line];
          const cross = spots.map((p) => (byRow ? 9 + p : p));
          const pattern = base.flatMap((u) => spots.map((p) => b.geo.units[u][p]));
          const eliminate = cross.flatMap((u) =>
            b.geo.units[u]
              .filter((c) => !pattern.includes(c) && b.cand[c] & bit)
              .map((cell) => ({ cell, digit: d })),
          );
          if (eliminate.length) return make('xWing', null, eliminate, pattern, [...base, ...cross], [d]);
        }
      }
    }
  }
  return null;
}

/**
 * Центр {a,b} и две «клешни» {a,c} и {b,c}, которые видит центр.
 * В одной из клешней обязательно окажется c → c нет в клетках, которые видят обе клешни.
 */
function xyWing(b: Board): Step | null {
  const sees = b.geo.isPeer;
  const pairs: number[] = [];
  for (let c = 0; c < CELLS; c++) if (!b.values[c] && bitCount(b.cand[c]) === 2) pairs.push(c);

  for (const pivot of pairs) {
    const pm = b.cand[pivot];
    for (const x of pairs) {
      if (x === pivot || !sees(pivot, x)) continue;
      const shared = b.cand[x] & pm;
      if (bitCount(shared) !== 1) continue;
      const cBit = b.cand[x] & ~pm;
      const yMask = (pm & ~shared) | cBit;
      for (const y of pairs) {
        if (y === pivot || y === x || b.cand[y] !== yMask || !sees(pivot, y)) continue;
        const eliminate: Placement[] = [];
        for (let z = 0; z < CELLS; z++) {
          if (z === pivot || z === x || z === y || !(b.cand[z] & cBit)) continue;
          if (sees(z, x) && sees(z, y)) eliminate.push({ cell: z, digit: firstDigit(cBit) });
        }
        if (eliminate.length) {
          const digits = [firstDigit(shared), firstDigit(pm & ~shared), firstDigit(cBit)];
          return make('xyWing', null, eliminate, [pivot, x, y], [], digits);
        }
      }
    }
  }
  return null;
}

function* combinations<T>(items: readonly T[], size: number, start = 0, picked: T[] = []): Generator<T[]> {
  if (picked.length === size) {
    yield picked.slice();
    return;
  }
  for (let i = start; i <= items.length - (size - picked.length); i++) {
    picked.push(items[i]);
    yield* combinations(items, size, i + 1, picked);
    picked.pop();
  }
}

/** Приёмы от простых к сложным — решатель всегда берёт первый сработавший. */
const FINDERS: { level: number; find: (b: Board) => Step | null }[] = [
  { level: 1, find: lastDigit },
  { level: 1, find: (b) => hiddenSingle(b, BOX_UNITS, 'hiddenSingleBox') },
  { level: 2, find: (b) => hiddenSingle(b, lineUnits(b.geo), 'hiddenSingleLine') },
  { level: 2, find: nakedSingle },
  { level: 3, find: pointing },
  { level: 3, find: claiming },
  { level: 3, find: (b) => nakedSubset(b, 2, 'nakedPair') },
  { level: 4, find: (b) => hiddenSubset(b, 2, 'hiddenPair') },
  { level: 4, find: (b) => nakedSubset(b, 3, 'nakedTriple') },
  { level: 4, find: (b) => hiddenSubset(b, 3, 'hiddenTriple') },
  { level: 5, find: xWing },
  { level: 5, find: xyWing },
];

/** Самый простой ход из доступных (не сложнее maxLevel). */
export function findStep(b: Board, maxLevel = MAX_LEVEL): Step | null {
  for (const finder of FINDERS) {
    if (finder.level > maxLevel) break;
    const step = finder.find(b);
    if (step) return step;
  }
  return null;
}

/**
 * Уровень задачи 1–5 или TOO_HARD. cap — не пробовать приёмы сложнее (быстрее, когда
 * нужно лишь узнать «не сложнее ли cap»). Задача, решённая до конца, гарантированно имеет
 * единственное решение: приёмы ничего не угадывают.
 */
export function grade(values: readonly number[], cap = MAX_LEVEL, geo: Geometry = CLASSIC): number {
  const b = boardFrom(values, geo);
  let level = 1;
  while (b.left > 0) {
    const step = findStep(b, cap);
    if (!step) return TOO_HARD;
    level = Math.max(level, TECHNIQUE_LEVEL[step.technique]);
    applyStep(b, step);
  }
  return level;
}

/** Все шаги решения по порядку (для проверок). */
export function solveSteps(values: readonly number[], geo: Geometry = CLASSIC): { steps: Step[]; board: Board } {
  const board = boardFrom(values, geo);
  const steps: Step[] = [];
  while (board.left > 0) {
    const step = findStep(board);
    if (!step) break;
    steps.push(step);
    applyStep(board, step);
  }
  return { steps, board };
}
