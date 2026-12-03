import type { Rng } from '../../lib/rng';

/**
 * «Котобег»: два кота наперегонки бегут к противоположным краям поля.
 * За ход можно шагнуть котом или поставить забор длиной в две клетки. Совсем запереть кота нельзя.
 *
 * Клетки — по строкам, i = y * N + x. Голубой кот (игрок 0) начинает внизу и бежит к верхнему краю,
 * рыжий (игрок 1) — сверху вниз. Забор стоит в «перекрёстке» между четырьмя клетками:
 * anchor = ay * (N - 1) + ax; горизонтальный перекрывает проход между строками ay и ay+1
 * в столбцах ax и ax+1, вертикальный — между столбцами ax и ax+1 в строках ay и ay+1.
 */

export const N = 7;
export const FENCES = 6;
const A = N - 1;

export type Player = 0 | 1;
export const other = (p: Player): Player => (p === 0 ? 1 : 0);
export type Dir = 'h' | 'v';

export interface State {
  pos: [number, number];
  fences: [number, number];
  h: Uint8Array;
  v: Uint8Array;
  turn: Player;
}

export type Move = { kind: 'step'; to: number } | { kind: 'fence'; dir: Dir; at: number } | { kind: 'pass' };

export type Level = 'kitten' | 'cat' | 'wise';
export const LEVELS: Level[] = ['kitten', 'cat', 'wise'];

export const START: [number, number] = [(N - 1) * N + (N >> 1), N >> 1];
export const goalRow = (p: Player) => (p === 0 ? 0 : N - 1);

export function initialState(starter: Player): State {
  return {
    pos: [START[0], START[1]],
    fences: [FENCES, FENCES],
    h: new Uint8Array(A * A),
    v: new Uint8Array(A * A),
    turn: starter,
  };
}

const clone = (s: State): State => ({
  pos: [s.pos[0], s.pos[1]],
  fences: [s.fences[0], s.fences[1]],
  h: s.h.slice(),
  v: s.v.slice(),
  turn: s.turn,
});

const fenceAt = (list: Uint8Array, ax: number, ay: number) =>
  ax >= 0 && ax < A && ay >= 0 && ay < A ? list[ay * A + ax] === 1 : false;

const DIRS = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
] as const;

/** Соседняя клетка в направлении d (индекс в DIRS) или -1, если там край поля или забор. */
function neighbor(s: State, cell: number, d: number): number {
  const x = cell % N;
  const y = (cell - x) / N;
  const [dx, dy] = DIRS[d];
  const nx = x + dx;
  const ny = y + dy;
  if (nx < 0 || nx >= N || ny < 0 || ny >= N) return -1;
  if (dy !== 0) {
    const ay = Math.min(y, ny);
    if (fenceAt(s.h, x - 1, ay) || fenceAt(s.h, x, ay)) return -1;
  } else {
    const ax = Math.min(x, nx);
    if (fenceAt(s.v, ax, y - 1) || fenceAt(s.v, ax, y)) return -1;
  }
  return ny * N + nx;
}

/** Куда может шагнуть кот p: соседние клетки; в соперника можно упереться и перепрыгнуть его,
 *  а если за ним забор или край — шагнуть от него вбок. */
export function stepTargets(s: State, p: Player): number[] {
  const me = s.pos[p];
  const them = s.pos[other(p)];
  const result: number[] = [];
  for (let d = 0; d < 4; d++) {
    const n = neighbor(s, me, d);
    if (n < 0) continue;
    if (n !== them) {
      result.push(n);
      continue;
    }
    const jump = neighbor(s, n, d);
    if (jump >= 0) {
      result.push(jump);
      continue;
    }
    for (const side of d < 2 ? [2, 3] : [0, 1]) {
      const diag = neighbor(s, n, side);
      if (diag >= 0 && diag !== me && !result.includes(diag)) result.push(diag);
    }
  }
  return result;
}

/** Кратчайший путь кота p до своего края (без учёта другого кота): клетки от следующей до цели. null — пути нет. */
export function shortestPath(s: State, p: Player): number[] | null {
  const start = s.pos[p];
  const goal = goalRow(p);
  if (Math.floor(start / N) === goal) return [];
  const parent = new Int16Array(N * N).fill(-1);
  parent[start] = start;
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const cell = queue[q];
    for (let d = 0; d < 4; d++) {
      const n = neighbor(s, cell, d);
      if (n < 0 || parent[n] !== -1) continue;
      parent[n] = cell;
      if (Math.floor(n / N) === goal) {
        const path = [n];
        for (let c = cell; c !== start; c = parent[c]) path.push(c);
        return path.reverse();
      }
      queue.push(n);
    }
  }
  return null;
}

/** Сколько шагов коту p до своего края (Infinity — пути нет). */
export function distance(s: State, p: Player): number {
  const path = shortestPath(s, p);
  return path ? path.length : Infinity;
}

export const winner = (s: State): Player | null =>
  Math.floor(s.pos[0] / N) === goalRow(0) ? 0 : Math.floor(s.pos[1] / N) === goalRow(1) ? 1 : null;

export type FenceProblem = 'none-left' | 'taken' | 'blocks';

/** Почему забор поставить нельзя (null — можно). */
export function fenceProblem(s: State, dir: Dir, at: number): FenceProblem | null {
  if (s.fences[s.turn] <= 0) return 'none-left';
  if (at < 0 || at >= A * A) return 'taken';
  const ax = at % A;
  const ay = (at - ax) / A;
  // На одном перекрёстке — только один забор (иначе они пересекаются); соседние в линию — накладываются
  if (s.h[at] || s.v[at]) return 'taken';
  if (dir === 'h' && (fenceAt(s.h, ax - 1, ay) || fenceAt(s.h, ax + 1, ay))) return 'taken';
  if (dir === 'v' && (fenceAt(s.v, ax, ay - 1) || fenceAt(s.v, ax, ay + 1))) return 'taken';
  const trial = clone(s);
  (dir === 'h' ? trial.h : trial.v)[at] = 1;
  if (!shortestPath(trial, 0) || !shortestPath(trial, 1)) return 'blocks';
  return null;
}

export function isLegal(s: State, move: Move): boolean {
  if (winner(s) !== null) return false;
  if (move.kind === 'step') return stepTargets(s, s.turn).includes(move.to);
  if (move.kind === 'fence') return fenceProblem(s, move.dir, move.at) === null;
  return stepTargets(s, s.turn).length === 0 && legalFences(s).length === 0;
}

/** Сделать ход (без проверки — для проверки есть isLegal). */
export function applyMove(s: State, move: Move): State {
  const next = clone(s);
  if (move.kind === 'step') next.pos[s.turn] = move.to;
  else if (move.kind === 'fence') {
    (move.dir === 'h' ? next.h : next.v)[move.at] = 1;
    next.fences[s.turn]--;
  }
  next.turn = other(s.turn);
  return next;
}

export function legalFences(s: State, anchors?: Iterable<number>): Move[] {
  if (s.fences[s.turn] <= 0) return [];
  const result: Move[] = [];
  for (const at of anchors ?? Array.from({ length: A * A }, (_, i) => i)) {
    for (const dir of ['h', 'v'] as const) {
      if (fenceProblem(s, dir, at) === null) result.push({ kind: 'fence', dir, at });
    }
  }
  return result;
}

// ---------- Запись ходов ----------

/** s12 — шаг на клетку 12, h7 / v7 — забор на перекрёстке 7, p — пропуск хода. */
export function encodeMove(m: Move): string {
  return m.kind === 'step' ? `s${m.to}` : m.kind === 'fence' ? `${m.dir}${m.at}` : 'p';
}

export function decodeMove(text: string): Move | null {
  if (text === 'p') return { kind: 'pass' };
  const match = /^([shv])(\d{1,2})$/.exec(text);
  if (!match) return null;
  const n = Number(match[2]);
  if (match[1] === 's') return { kind: 'step', to: n };
  return { kind: 'fence', dir: match[1] as Dir, at: n };
}

/** Партия по записи ходов. null — если какой-то ход недопустим. */
export function replay(starter: Player, moves: readonly string[]): State | null {
  let s = initialState(starter);
  for (const text of moves) {
    const move = decodeMove(text);
    if (!move || !isLegal(s, move)) return null;
    s = applyMove(s, move);
  }
  return s;
}

// ---------- Кот-соперник ----------

/** Перекрёстки, заборы на которых перекрывают кратчайший путь кота p, и перекрёстки вокруг него. */
function fenceAnchorsAgainst(s: State, p: Player): Set<number> {
  const anchors = new Set<number>();
  const add = (ax: number, ay: number) => {
    if (ax >= 0 && ax < A && ay >= 0 && ay < A) anchors.add(ay * A + ax);
  };
  const path = shortestPath(s, p) ?? [];
  let prev = s.pos[p];
  for (const cell of path) {
    const x1 = prev % N;
    const y1 = (prev - x1) / N;
    const x2 = cell % N;
    const y2 = (cell - x2) / N;
    if (x1 === x2) {
      add(x1 - 1, Math.min(y1, y2));
      add(x1, Math.min(y1, y2));
    } else {
      add(Math.min(x1, x2), y1 - 1);
      add(Math.min(x1, x2), y1);
    }
    prev = cell;
  }
  const x = s.pos[p] % N;
  const y = (s.pos[p] - x) / N;
  for (let dy = -2; dy <= 1; dy++) for (let dx = -2; dx <= 1; dx++) add(x + dx, y + dy);
  return anchors;
}

/** Ходы, которые стоит рассматривать: все шаги и заборы на пути соперника. */
function candidateMoves(s: State): Move[] {
  const steps: Move[] = stepTargets(s, s.turn).map((to) => ({ kind: 'step', to }));
  const fences = legalFences(s, fenceAnchorsAgainst(s, other(s.turn)));
  const moves = [...steps, ...fences];
  if (!moves.length) {
    const any = legalFences(s);
    return any.length ? any : [{ kind: 'pass' }];
  }
  return moves;
}

/** Оценка позиции для кота p: чем короче его путь и длиннее путь соперника, тем лучше. */
export function evaluate(s: State, p: Player): number {
  const w = winner(s);
  if (w !== null) return w === p ? 10_000 : -10_000;
  const mine = distance(s, p);
  const theirs = distance(s, other(p));
  let score = (theirs - mine) * 10 + (s.fences[p] - s.fences[other(p)]) * 6;
  // Чей ход — тот на полшага впереди
  score += s.turn === p ? 5 : -5;
  return score;
}

const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)];

/** Шаг по одному из кратчайших путей. */
function runningStep(s: State, rng: Rng): Move | null {
  const targets = stepTargets(s, s.turn);
  if (!targets.length) return null;
  const scored = targets.map((to) => {
    const t = clone(s);
    t.pos[s.turn] = to;
    return { to, d: distance(t, s.turn) };
  });
  const best = Math.min(...scored.map((m) => m.d));
  return { kind: 'step', to: pick(scored.filter((m) => m.d === best), rng).to };
}

function bestBy(moves: Move[], score: (m: Move) => number, rng: Rng): Move {
  let top = -Infinity;
  let best: Move[] = [];
  for (const m of moves) {
    const value = score(m);
    if (value > top + 1e-9) {
      top = value;
      best = [m];
    } else if (Math.abs(value - top) <= 1e-9) best.push(m);
  }
  return pick(best, rng);
}

/** Ход кота за того, чья сейчас очередь. */
export function chooseMove(s: State, level: Level, rng: Rng = Math.random): Move {
  const me = s.turn;
  // Победа в один шаг — её видит любой кот
  const finish = stepTargets(s, me).find((to) => Math.floor(to / N) === goalRow(me));
  if (finish !== undefined) return { kind: 'step', to: finish };

  if (level === 'kitten') {
    const r = rng();
    if (r < 0.15 && s.fences[me] > 0) {
      const fences = legalFences(s, rng() < 0.5 ? fenceAnchorsAgainst(s, other(me)) : undefined);
      if (fences.length) return pick(fences, rng);
    }
    if (r < 0.35) {
      const steps = stepTargets(s, me);
      if (steps.length) return { kind: 'step', to: pick(steps, rng) };
    }
    return runningStep(s, rng) ?? pick(candidateMoves(s), rng);
  }

  if (level === 'cat') {
    // Кот бежит, а если соперник выигрывает гонку — ставит забор, который сильнее всего его задержит
    const mine = distance(s, me);
    const theirs = distance(s, other(me));
    if (s.fences[me] > 0 && mine > theirs) {
      const gain = (m: Move) => {
        const t = applyMove(s, m);
        return distance(t, other(me)) - theirs - (distance(t, me) - mine);
      };
      const fences = legalFences(s, fenceAnchorsAgainst(s, other(me)));
      if (fences.length) {
        const best = bestBy(fences, (m) => gain(m) + rng() * 0.5, rng);
        if (gain(best) >= 1) return best;
      }
    }
    return runningStep(s, rng) ?? pick(candidateMoves(s), rng);
  }

  const moves = candidateMoves(s);

  // Мудрый кот: на ход вперёд — свой ход и лучший ответ соперника
  return bestBy(
    moves,
    (m) => {
      const s1 = applyMove(s, m);
      if (winner(s1) === me) return 10_000;
      let worst = Infinity;
      for (const reply of candidateMoves(s1)) {
        const value = evaluate(applyMove(s1, reply), me);
        if (value < worst) worst = value;
      }
      return worst + rng() * 0.5;
    },
    rng,
  );
}
