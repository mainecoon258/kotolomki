import { mulberry32, type Rng } from '../../lib/rng';

/**
 * «Котосапёр»: под клетками спрятаны огурцы (коты их боятся). Цифра в открытой клетке —
 * сколько огурцов в восьми соседних клетках.
 *
 * Главное отличие от обычного сапёра — угадывать не нужно никогда. Поле создаётся после
 * первого касания (оно всегда безопасно), и генератор проверяет своим решателем, что от
 * первого хода до последнего каждую клетку можно вычислить логикой.
 */

export const DIFFICULTIES = ['beginner', 'easy', 'medium', 'hard', 'expert'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface FieldSize {
  /** Столбцов (под ширину телефона — не больше 10). */
  w: number;
  h: number;
  mines: number;
}

export const FIELD: Record<Difficulty, FieldSize> = {
  beginner: { w: 8, h: 10, mines: 10 },
  easy: { w: 9, h: 11, mines: 15 },
  medium: { w: 9, h: 12, mines: 20 },
  hard: { w: 10, h: 14, mines: 28 },
  expert: { w: 10, h: 15, mines: 34 },
};

/**
 * Приёмы решения от простого к сложному:
 * single — одна цифра: огурцы вокруг уже все найдены или закрытых клеток ровно столько, сколько нужно;
 * pair   — две соседние цифры с общими клетками;
 * search — перебор всех расстановок вокруг группы цифр;
 * count  — то же, но с учётом того, сколько огурцов осталось всего.
 */
export type Technique = 'single' | 'pair' | 'search' | 'count';

export const TECHNIQUE_LEVEL: Record<Technique, number> = { single: 1, pair: 2, search: 3, count: 3 };

/** Самый сложный приём, который может понадобиться на уровне. */
export const MAX_LEVEL_OF: Record<Difficulty, number> = { beginner: 1, easy: 2, medium: 2, hard: 3, expert: 3 };

/** Без какого приёма поле уровня не решить — чтобы уровни заметно отличались. */
export const MIN_LEVEL_OF: Record<Difficulty, number> = { beginner: 1, easy: 1, medium: 2, hard: 2, expert: 3 };

/**
 * Версия генератора: меняется, когда та же задача (уровень, номер, первое касание) начинает
 * давать другое поле. Сохранённая партия помнит свою версию.
 */
export const GENERATOR_VERSION = 1;

export interface Field {
  w: number;
  h: number;
  mines: boolean[];
  /** Сколько огурцов вокруг каждой клетки. */
  counts: number[];
  total: number;
}

const neighborCache = new Map<string, number[][]>();

/** Соседи каждой клетки (до восьми). */
export function neighborsOf(w: number, h: number): number[][] {
  const key = `${w}x${h}`;
  let list = neighborCache.get(key);
  if (!list) {
    list = [];
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      const y = Math.floor(i / w);
      const around: number[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) around.push(ny * w + nx);
        }
      }
      list.push(around);
    }
    neighborCache.set(key, list);
  }
  return list;
}

export function makeField(w: number, h: number, mines: boolean[]): Field {
  const nb = neighborsOf(w, h);
  const counts = mines.map((_, i) => nb[i].filter((n) => mines[n]).length);
  return { w, h, mines, counts, total: mines.filter(Boolean).length };
}

// ---------- Что известно о клетках ----------

/** Клетка закрыта и про неё ничего не известно. */
export const UNKNOWN = 0;
/** Открыта (огурца нет, видна цифра). */
export const OPEN = 1;
/** Точно огурец. */
export const MINE = 2;

export type Knowledge = Uint8Array;

/**
 * Открыть клетку; если вокруг неё огурцов нет (цифра 0) — открываются и все соседи, волной.
 * Возвращает открытые клетки. Огурец так не открыть — проверяет вызывающий.
 */
export function floodOpen(field: Field, know: Knowledge, start: number): number[] {
  const nb = neighborsOf(field.w, field.h);
  const opened: number[] = [];
  const stack = [start];
  while (stack.length) {
    const i = stack.pop()!;
    if (know[i] === OPEN || field.mines[i]) continue;
    know[i] = OPEN;
    opened.push(i);
    if (field.counts[i] === 0) for (const n of nb[i]) if (know[n] !== OPEN) stack.push(n);
  }
  return opened;
}

// ---------- Решатель ----------

export interface Deduction {
  technique: Technique;
  /** Клетки, где огурца точно нет. */
  safe: number[];
  /** Клетки, где огурец точно есть. */
  mines: number[];
  /** Открытые клетки-цифры, из которых это следует. */
  clues: number[];
}

interface Constraint {
  cell: number;
  cells: number[];
  need: number;
}

/** Условия от каждой открытой цифры: среди её закрытых соседей ровно need огурцов. */
function constraintsOf(field: Field, know: Knowledge): Constraint[] {
  const nb = neighborsOf(field.w, field.h);
  const list: Constraint[] = [];
  for (let c = 0; c < know.length; c++) {
    if (know[c] !== OPEN || field.counts[c] === 0) continue;
    const cells: number[] = [];
    let known = 0;
    for (const n of nb[c]) {
      if (know[n] === UNKNOWN) cells.push(n);
      else if (know[n] === MINE) known++;
    }
    if (cells.length) list.push({ cell: c, cells, need: field.counts[c] - known });
  }
  return list;
}

/**
 * Найти следующий логический вывод не сложнее maxLevel (самый простой из возможных).
 * Смотрит только на открытые цифры, известные огурцы и общее число огурцов — подглядывать
 * в расстановку нельзя.
 */
export function findDeduction(field: Field, know: Knowledge, maxLevel = 3): Deduction | null {
  const constraints = constraintsOf(field, know);
  return single(constraints) ?? (maxLevel >= 2 ? pair(constraints) : null) ?? (maxLevel >= 3 ? search(field, know, constraints) : null);
}

function single(constraints: Constraint[]): Deduction | null {
  // Сначала ищем безопасные клетки — открывать приятнее, чем только отмечать
  let mineStep: Deduction | null = null;
  for (const { cell, cells, need } of constraints) {
    if (need === 0) return { technique: 'single', safe: cells, mines: [], clues: [cell] };
    if (need === cells.length && !mineStep) mineStep = { technique: 'single', safe: [], mines: cells, clues: [cell] };
  }
  return mineStep;
}

function pair(constraints: Constraint[]): Deduction | null {
  const byCell = new Map<number, Constraint[]>();
  for (const c of constraints) {
    for (const cell of c.cells) {
      const list = byCell.get(cell);
      if (list) list.push(c);
      else byCell.set(cell, [c]);
    }
  }
  let mineStep: Deduction | null = null;
  for (const a of constraints) {
    const seen = new Set<Constraint>();
    for (const cell of a.cells) {
      for (const b of byCell.get(cell) ?? []) {
        if (b === a || seen.has(b)) continue;
        seen.add(b);
        const inB = new Set(b.cells);
        const inA = new Set(a.cells);
        const onlyA = a.cells.filter((x) => !inB.has(x));
        const onlyB = b.cells.filter((x) => !inA.has(x));
        // В общих клетках огурцов не больше, чем нужно b; если остальным огурцам a ровно хватает
        // её собственных клеток — там огурцы, а у b вне общих клеток огурцов нет.
        if (a.need - b.need !== onlyA.length || (!onlyA.length && !onlyB.length)) continue;
        const step: Deduction = { technique: 'pair', safe: onlyB, mines: onlyA, clues: [a.cell, b.cell] };
        if (onlyB.length) return step;
        mineStep ??= step;
      }
    }
  }
  return mineStep;
}

/** Не перебираем группы больше этого (на поле телефона такие почти не встречаются). */
const MAX_GROUP = 28;
const MAX_NODES = 200_000;

interface Group {
  cells: number[];
  constraints: Constraint[];
  /** По числу огурцов в группе: может ли клетка быть огурцом / быть пустой хоть в одной расстановке. */
  byCount: Map<number, { canMine: boolean[]; canSafe: boolean[] }>;
  /** Перебор не удался (слишком большая группа) — о клетках ничего не известно. */
  unknown: boolean;
}

function search(field: Field, know: Knowledge, constraints: Constraint[]): Deduction | null {
  const groups = splitGroups(constraints);
  for (const g of groups) enumerate(g);

  // Без учёта общего числа огурцов: клетка одинакова во всех расстановках своей группы
  for (const g of groups) {
    if (g.unknown) continue;
    const step = fixedCells(g, [...g.byCount.keys()], 'search');
    if (step) return step;
  }

  // С учётом общего счётчика: какие количества огурцов в группах вообще возможны вместе
  let knownMines = 0;
  let unknownCells = 0;
  for (let i = 0; i < know.length; i++) {
    if (know[i] === MINE) knownMines++;
    else if (know[i] === UNKNOWN) unknownCells++;
  }
  const left = field.total - knownMines;
  const inGroups = new Set(groups.flatMap((g) => g.cells));
  const interior: number[] = [];
  for (let i = 0; i < know.length; i++) if (know[i] === UNKNOWN && !inGroups.has(i)) interior.push(i);
  if (unknownCells === 0) return null;

  const options = groups.map((g) =>
    g.unknown ? Array.from({ length: g.cells.length + 1 }, (_, k) => k) : [...g.byCount.keys()],
  );
  const fits = (total: number) => left - total >= 0 && left - total <= interior.length;
  // Суммы, достижимые всеми группами, кроме одной (или всеми — при skip = -1)
  const sumsWithout = (skip: number) => {
    let sums = new Set([0]);
    options.forEach((opts, gi) => {
      if (gi === skip) return;
      const next = new Set<number>();
      for (const s of sums) for (const k of opts) if (s + k <= left) next.add(s + k);
      sums = next;
    });
    return sums;
  };

  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    if (g.unknown) continue;
    const others = sumsWithout(gi);
    const feasible = options[gi].filter((k) => [...others].some((s) => fits(s + k)));
    if (feasible.length === options[gi].length) continue;
    const step = fixedCells(g, feasible, 'count');
    if (step) return step;
  }

  if (interior.length) {
    const totals = [...sumsWithout(-1)].filter(fits).map((t) => left - t);
    const clues = constraints.map((c) => c.cell);
    if (totals.length && totals.every((x) => x === 0)) return { technique: 'count', safe: interior, mines: [], clues };
    if (totals.length && totals.every((x) => x === interior.length)) return { technique: 'count', safe: [], mines: interior, clues };
  }
  return null;
}

/** Клетки группы, одинаковые во всех расстановках с допустимым числом огурцов. */
function fixedCells(g: Group, counts: number[], technique: Technique): Deduction | null {
  const safe: number[] = [];
  const mines: number[] = [];
  g.cells.forEach((cell, j) => {
    let canMine = false;
    let canSafe = false;
    for (const k of counts) {
      const info = g.byCount.get(k);
      if (!info) continue;
      canMine ||= info.canMine[j];
      canSafe ||= info.canSafe[j];
    }
    if (!canMine && canSafe) safe.push(cell);
    else if (canMine && !canSafe) mines.push(cell);
  });
  if (!safe.length && !mines.length) return null;
  const involved = new Set([...safe, ...mines]);
  const clues = g.constraints.filter((c) => c.cells.some((x) => involved.has(x))).map((c) => c.cell);
  return { technique, safe, mines, clues };
}

/** Делим закрытые клетки у цифр на независимые группы (связанные общими цифрами). */
function splitGroups(constraints: Constraint[]): Group[] {
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(x, root);
    return root;
  };
  for (const c of constraints) {
    for (const x of c.cells) if (!parent.has(x)) parent.set(x, x);
    for (const x of c.cells.slice(1)) parent.set(find(x), find(c.cells[0]));
  }
  const groups = new Map<number, Group>();
  for (const x of parent.keys()) {
    const root = find(x);
    let g = groups.get(root);
    if (!g) groups.set(root, (g = { cells: [], constraints: [], byCount: new Map(), unknown: false }));
    g.cells.push(x);
  }
  for (const c of constraints) groups.get(find(c.cells[0]))!.constraints.push(c);
  return [...groups.values()];
}

/** Перебор всех расстановок огурцов в группе, которые подходят ко всем её цифрам. */
function enumerate(g: Group): void {
  const n = g.cells.length;
  if (n > MAX_GROUP) {
    g.unknown = true;
    return;
  }
  const index = new Map(g.cells.map((c, j) => [c, j]));
  // Порядок клеток: вдоль цифр, чтобы условия проверялись как можно раньше
  const order: number[] = [];
  const placed = new Set<number>();
  for (const c of g.constraints) {
    for (const x of c.cells) {
      const j = index.get(x)!;
      if (!placed.has(j)) {
        placed.add(j);
        order.push(j);
      }
    }
  }
  const cons = g.constraints.map((c) => ({ cells: c.cells.map((x) => index.get(x)!), need: c.need }));
  const consOf: number[][] = Array.from({ length: n }, () => []);
  cons.forEach((c, ci) => c.cells.forEach((j) => consOf[j].push(ci)));
  const mines = new Array<number>(cons.length).fill(0);
  const open = cons.map((c) => c.cells.length);
  const value = new Array<number>(n).fill(0);
  let nodes = 0;

  const record = () => {
    const k = value.reduce((a, v) => a + v, 0);
    let info = g.byCount.get(k);
    if (!info) g.byCount.set(k, (info = { canMine: new Array(n).fill(false), canSafe: new Array(n).fill(false) }));
    for (let j = 0; j < n; j++) {
      if (value[j]) info.canMine[j] = true;
      else info.canSafe[j] = true;
    }
  };

  const step = (pos: number): boolean => {
    if (++nodes > MAX_NODES) return false;
    if (pos === order.length) {
      record();
      return true;
    }
    const j = order[pos];
    for (const v of [0, 1]) {
      let ok = true;
      for (const ci of consOf[j]) {
        mines[ci] += v;
        open[ci]--;
        if (mines[ci] > cons[ci].need || mines[ci] + open[ci] < cons[ci].need) ok = false;
      }
      value[j] = v;
      if (ok && !step(pos + 1) && nodes > MAX_NODES) return false;
      for (const ci of consOf[j]) {
        mines[ci] -= v;
        open[ci]++;
      }
      value[j] = 0;
    }
    return true;
  };
  if (!step(0) || nodes > MAX_NODES) {
    g.unknown = true;
    g.byCount.clear();
  }
}

export interface SolveResult {
  /** Удалось открыть все безопасные клетки без угадывания. */
  solved: boolean;
  /** Самый сложный понадобившийся приём (уровень 1–3). */
  level: number;
}

/** Решить поле логикой, начиная с первого касания. */
export function solveFrom(field: Field, first: number, maxLevel = 3): SolveResult {
  const know: Knowledge = new Uint8Array(field.w * field.h);
  floodOpen(field, know, first);
  const safeTotal = field.w * field.h - field.total;
  let opened = know.reduce((a, v) => a + (v === OPEN ? 1 : 0), 0);
  let level = 1;
  while (opened < safeTotal) {
    const step = findDeduction(field, know, maxLevel);
    if (!step) return { solved: false, level };
    level = Math.max(level, TECHNIQUE_LEVEL[step.technique]);
    for (const m of step.mines) know[m] = MINE;
    for (const s of step.safe) opened += floodOpen(field, know, s).length;
  }
  return { solved: true, level };
}

// ---------- Генератор ----------

const DIFFICULTY_SALT: Record<Difficulty, number> = {
  beginner: 0x1b873593,
  easy: 0x6c8e9cf5,
  medium: 0x2e6b9d41,
  hard: 0x7f4a7c15,
  expert: 0x4cf5ad43,
};

/** Сколько раз пробуем новую расстановку, прежде чем взять лучшую из неудачных. */
const MAX_ATTEMPTS = 3000;

export function seedFor(difficulty: Difficulty, number: number, first: number): number {
  return (Math.imul(number, 0x9e3779b1) ^ DIFFICULTY_SALT[difficulty] ^ Math.imul(first + 1, 0x85ebca6b)) | 0;
}

export interface Generated {
  field: Field;
  /** Решается без угадывания (в редчайшем случае неудачи — false). */
  solved: boolean;
  level: number;
  attempts: number;
}

/**
 * Поле для задачи «уровень, номер», когда первое касание — в клетку first.
 * Первая клетка и её соседи всегда без огурцов: первое касание открывает кусок поля.
 */
export function generateField(
  difficulty: Difficulty,
  number: number,
  first: number,
  version: number = GENERATOR_VERSION,
): Generated {
  void version; // пока версия одна; старые рецепты будут жить здесь, как в судоку
  const { w, h, mines } = FIELD[difficulty];
  const maxLevel = MAX_LEVEL_OF[difficulty];
  const rng = mulberry32(seedFor(difficulty, number, first));
  const nb = neighborsOf(w, h);
  const minLevel = MIN_LEVEL_OF[difficulty];
  const keepClear = new Set([first, ...nb[first]]);
  const spots = Array.from({ length: w * h }, (_, i) => i).filter((i) => !keepClear.has(i));
  let unsolved: Field | null = null;
  let best: Generated | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const layout = new Array<boolean>(w * h).fill(false);
    for (const i of pick(spots, mines, rng)) layout[i] = true;
    const field = makeField(w, h, layout);
    const result = solveFrom(field, first, maxLevel);
    if (!result.solved) {
      unsolved ??= field;
      continue;
    }
    const found = { field, solved: true, level: result.level, attempts: attempt };
    if (result.level >= minLevel) return found;
    if (!best || found.level > best.level) best = found;
  }
  // Сюда почти не попадаем: берём решаемое поле попроще, а без него — какое есть
  return best ?? { field: unsolved!, solved: false, level: 3, attempts: MAX_ATTEMPTS };
}

/** count случайных элементов списка (частичное перемешивание). */
function pick<T>(items: readonly T[], count: number, rng: Rng): T[] {
  const a = items.slice();
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rng() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, count);
}
