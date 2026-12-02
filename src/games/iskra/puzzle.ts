import type { Rng } from '../../lib/rng';

/**
 * Поле — квадрат size×size из плиток. У каждой плитки есть «выходы» труб в стороны:
 * направление 0 — вверх, 1 — вправо, 2 — вниз, 3 — влево. Набор выходов хранится
 * битовой маской (1 << направление).
 *
 * Уровень строится так: сначала рисуем сеть труб, которая соединяет все клетки с ядрами
 * (это и есть решение), потом случайно поворачиваем плитки. Поэтому решение есть всегда.
 *
 * Механики глав:
 * - дырки (blocked): клеток нет, трубы в них вести нельзя — поле становится фигурным;
 * - несколько ядер (sources): у каждого своя сеть, гореть должны все лампы;
 * - без краёв (wrap): труба, ушедшая за край, выходит с противоположной стороны.
 */

export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

/** Форма поля — всё, что нужно, чтобы найти соседа клетки. */
export interface Geometry {
  size: number;
  wrap: boolean;
  blocked: boolean[];
}

export interface Puzzle extends Geometry {
  /** Клетки с ядрами (источниками энергии). */
  sources: number[];
  /** Маски плиток в решённом положении (у дырок — 0). */
  base: number[];
  /** Сколько раз каждую плитку повернули по часовой стрелке (текущее положение). */
  turns: number[];
  /** Положение плиток в начале уровня — для кнопки «Заново». */
  initialTurns: number[];
}

export interface PuzzleOptions {
  size: number;
  /** Сколько клеток вырезать из поля. */
  holes?: number;
  /** Сколько ядер. */
  sources?: number;
  wrap?: boolean;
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

/** Индекс соседа в направлении `dir` или -1 (край поля или дырка). */
export function neighbor(g: Geometry, index: number, dir: number): number {
  const { size } = g;
  let x = (index % size) + DX[dir];
  let y = Math.floor(index / size) + DY[dir];
  if (g.wrap) {
    x = (x + size) % size;
    y = (y + size) % size;
  } else if (x < 0 || y < 0 || x >= size || y >= size) {
    return -1;
  }
  const j = y * size + x;
  return g.blocked[j] ? -1 : j;
}

export const isFree = (g: Geometry, index: number) => !g.blocked[index];

export function maskAt(p: Puzzle, i: number): number {
  return rotateMask(p.base[i], p.turns[i]);
}

/**
 * Случайная сеть от ядер, покрывающая все свободные клетки. Старается не делать плиток с 4 выходами.
 * Если ядер несколько, на каждом шаге растёт самая маленькая из сетей, которой есть куда расти, —
 * так сети получаются соразмерными. (С одним ядром это ровно прежний алгоритм.)
 */
function buildForest(g: Geometry, sources: number[], rng: Rng): number[] {
  const total = g.size * g.size;
  const masks = new Array<number>(total).fill(0);
  const tree = new Array<number>(total).fill(-1);
  const treeSize = sources.map(() => 1);
  sources.forEach((s, k) => (tree[s] = k));
  const free = g.blocked.filter((b) => !b).length;

  for (let added = sources.length; added < free; added++) {
    const preferred: [number, number, number][][] = sources.map(() => []);
    const any: [number, number, number][][] = sources.map(() => []);
    for (let i = 0; i < total; i++) {
      const k = tree[i];
      if (k < 0) continue;
      for (let d = 0; d < 4; d++) {
        const j = neighbor(g, i, d);
        if (j < 0 || tree[j] >= 0) continue;
        any[k].push([i, d, j]);
        if (bitCount(masks[i]) < 3) preferred[k].push([i, d, j]);
      }
    }
    let grow = -1;
    for (let k = 0; k < sources.length; k++) {
      if (any[k].length && (grow < 0 || treeSize[k] < treeSize[grow])) grow = k;
    }
    const pool = preferred[grow].length > 0 ? preferred[grow] : any[grow];
    const [i, d, j] = pool[Math.floor(rng() * pool.length)];
    masks[i] |= 1 << d;
    masks[j] |= 1 << opposite(d);
    tree[j] = grow;
    treeSize[grow]++;
  }
  return masks;
}

/** Расстояние (в шагах по полю) от набора клеток до всех остальных. */
function distancesFrom(g: Geometry, starts: number[]): number[] {
  const dist = new Array<number>(g.size * g.size).fill(-1);
  const queue = [...starts];
  for (const s of starts) dist[s] = 0;
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    for (let d = 0; d < 4; d++) {
      const j = neighbor(g, i, d);
      if (j >= 0 && dist[j] < 0) {
        dist[j] = dist[i] + 1;
        queue.push(j);
      }
    }
  }
  return dist;
}

/** Вырезаем дырки по одной, следя, чтобы поле не распалось на части. */
function cutHoles(g: Geometry, count: number, keep: number, rng: Rng): void {
  const cells = shuffle(
    Array.from({ length: g.size * g.size }, (_, i) => i).filter((i) => i !== keep),
    rng,
  );
  let cut = 0;
  for (const i of cells) {
    if (cut >= count) break;
    g.blocked[i] = true;
    const reach = distancesFrom(g, [keep]).filter((d) => d >= 0).length;
    const free = g.blocked.filter((b) => !b).length;
    if (reach === free) cut++;
    else g.blocked[i] = false;
  }
}

/** Ядра расставляем подальше друг от друга, чтобы у каждого была своя заметная сеть. */
function placeSources(g: Geometry, count: number, first: number): number[] {
  const sources = [first];
  while (sources.length < count) {
    const dist = distancesFrom(g, sources);
    let best = -1;
    for (let i = 0; i < dist.length; i++) if (dist[i] > (best < 0 ? -1 : dist[best])) best = i;
    sources.push(best);
  }
  return sources;
}

export function generate(options: PuzzleOptions, rng: Rng): Puzzle {
  const { size } = options;
  const g: Geometry = { size, wrap: options.wrap ?? false, blocked: new Array<boolean>(size * size).fill(false) };
  const center = Math.floor(size / 2) * size + Math.floor(size / 2);
  if (options.holes) cutHoles(g, options.holes, center, rng);
  const sourceCount = options.sources ?? 1;
  // Второе и следующие ядра — подальше от первого; первое на «Без краёв» ставим случайно
  const first = g.wrap ? Math.floor(rng() * size * size) : center;
  const sources = sourceCount > 1 ? placeSources(g, sourceCount, first) : [first];

  const base = buildForest(g, sources, rng);
  const puzzle: Puzzle = { ...g, sources, base, turns: [], initialTurns: [] };
  const free = g.blocked.filter((b) => !b).length;
  const minScramble = Math.ceil(free * 0.4);

  for (let attempt = 0; attempt < 30; attempt++) {
    puzzle.turns = base.map((m) => (m ? Math.floor(rng() * 4) : 0));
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

/**
 * Какой сети принадлежит каждая клетка: номер ядра, от которого до неё дошла энергия,
 * или -1. Обход от каждого ядра по совпадающим выходам соседей.
 */
export function owners(p: Puzzle): number[] {
  const owner = new Array<number>(p.size * p.size).fill(-1);
  p.sources.forEach((source, k) => {
    if (owner[source] >= 0) return;
    owner[source] = k;
    const stack = [source];
    while (stack.length > 0) {
      const i = stack.pop()!;
      const mask = maskAt(p, i);
      for (let d = 0; d < 4; d++) {
        if (!(mask & (1 << d))) continue;
        const j = neighbor(p, i, d);
        if (j < 0 || owner[j] >= 0) continue;
        if (maskAt(p, j) & (1 << opposite(d))) {
          owner[j] = k;
          stack.push(j);
        }
      }
    }
  });
  return owner;
}

/** Какие клетки получают энергию (от любого ядра). */
export function poweredCells(p: Puzzle): boolean[] {
  return owners(p).map((o) => o >= 0);
}

/** Решено, если ни одна труба не торчит «в пустоту» и энергия дошла до всех клеток поля. */
export function isSolved(p: Puzzle): boolean {
  const total = p.size * p.size;
  for (let i = 0; i < total; i++) {
    if (p.blocked[i]) continue;
    const mask = maskAt(p, i);
    for (let d = 0; d < 4; d++) {
      if (!(mask & (1 << d))) continue;
      const j = neighbor(p, i, d);
      if (j < 0 || !(maskAt(p, j) & (1 << opposite(d)))) return false;
    }
  }
  const owner = owners(p);
  return owner.every((o, i) => o >= 0 || p.blocked[i]);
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

/** Звёзды за прохождение: 3 — уложился в цель, 2 — не больше чем в полтора раза, иначе 1. */
export function starsFor(moves: number, target: number): number {
  return moves <= target ? 3 : moves <= Math.ceil(target * 1.5) ? 2 : 1;
}

export function rotateTile(p: Puzzle, index: number): void {
  if (!p.blocked[index]) p.turns[index] += 1;
}

export function resetPuzzle(p: Puzzle): void {
  p.turns = p.initialTurns.slice();
}

/** Шаги от ядер по трубам решения — для «волны» света при победе. */
export function networkDistances(p: Puzzle): number[] {
  const dist = new Array<number>(p.size * p.size).fill(0);
  const seen = new Array<boolean>(p.size * p.size).fill(false);
  const queue = [...p.sources];
  for (const s of p.sources) seen[s] = true;
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    for (let d = 0; d < 4; d++) {
      if (!(p.base[i] & (1 << d))) continue;
      const j = neighbor(p, i, d);
      if (j < 0 || seen[j]) continue;
      seen[j] = true;
      dist[j] = dist[i] + 1;
      queue.push(j);
    }
  }
  return dist;
}

/**
 * Плитка для подсказки: повёрнутая неправильно и ближайшая к ядрам по трубам решения —
 * так подсказки ведут энергию от ядра наружу, как думает и сам игрок. -1 — подсказывать нечего.
 */
export function hintTile(p: Puzzle, skip: ReadonlySet<number> = new Set()): number {
  const dist = networkDistances(p);
  let best = -1;
  for (let i = 0; i < p.base.length; i++) {
    if (p.blocked[i] || skip.has(i) || turnsToSolve(p.base[i], p.turns[i]) === 0) continue;
    if (best < 0 || dist[i] < dist[best]) best = i;
  }
  return best;
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
