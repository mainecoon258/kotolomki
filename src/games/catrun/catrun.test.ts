import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../lib/rng';
import {
  FENCES,
  N,
  START,
  applyMove,
  chooseMove,
  decodeMove,
  distance,
  encodeMove,
  fenceProblem,
  initialState,
  isLegal,
  legalFences,
  replay,
  stepTargets,
  winner,
  type Level,
  type Move,
  type Player,
  type State,
} from './logic';
import { freshProgress, parseProgress, totalStats } from './progress';

const A = N - 1;
const cell = (x: number, y: number) => y * N + x;
const anchor = (ax: number, ay: number) => ay * A + ax;
const fence = (dir: 'h' | 'v', ax: number, ay: number): Move => ({ kind: 'fence', dir, at: anchor(ax, ay) });

/** Позиция с котами на заданных клетках (ход голубого). */
function withPawns(blue: number, red: number): State {
  const s = initialState(0);
  s.pos = [blue, red];
  return s;
}

/** Сыграть партию котами заданных уровней; возвращает победителя. */
function playGame(blue: Level, red: Level, starter: Player, seed: number): { winner: Player | null; plies: number } {
  const rng = mulberry32(seed);
  let s = initialState(starter);
  let plies = 0;
  for (; plies < 300 && winner(s) === null; plies++) {
    const move = chooseMove(s, s.turn === 0 ? blue : red, rng);
    expect(isLegal(s, move)).toBe(true);
    s = applyMove(s, move);
  }
  return { winner: winner(s), plies };
}

describe('правила', () => {
  it('начало: коты по центру своих краёв, у каждого по шесть заборов', () => {
    const s = initialState(1);
    expect(s.pos).toEqual([cell(3, 6), cell(3, 0)]);
    expect(s.pos).toEqual(START);
    expect(s.fences).toEqual([FENCES, FENCES]);
    expect(s.turn).toBe(1);
    expect(distance(s, 0)).toBe(6);
    expect(distance(s, 1)).toBe(6);
    expect(stepTargets(s, 0).sort((a, b) => a - b)).toEqual([cell(3, 5), cell(2, 6), cell(4, 6)].sort((a, b) => a - b));
  });

  it('забор перекрывает шаг и удлиняет путь', () => {
    let s = initialState(0);
    // Горизонтальный забор прямо над голубым котом: между строками 5 и 6, столбцы 3 и 4
    s = applyMove(s, fence('h', 3, 5));
    expect(s.fences).toEqual([FENCES - 1, FENCES]);
    expect(s.turn).toBe(1);
    expect(stepTargets(s, 0)).not.toContain(cell(3, 5));
    expect(distance(s, 0)).toBe(7);
  });

  it('прыжок через соперника, а если за ним забор — вбок', () => {
    const s = withPawns(cell(3, 4), cell(3, 3));
    expect(stepTargets(s, 0)).toContain(cell(3, 2));
    expect(stepTargets(s, 0)).not.toContain(cell(3, 3));
    s.h[anchor(3, 2)] = 1; // забор за рыжим котом
    const targets = stepTargets(s, 0);
    expect(targets).not.toContain(cell(3, 2));
    expect(targets).toContain(cell(2, 3));
    expect(targets).toContain(cell(4, 3));
  });

  it('заборы не накладываются, не пересекаются и не запирают кота', () => {
    let s = initialState(0);
    s = applyMove(s, fence('h', 2, 2));
    expect(fenceProblem(s, 'h', anchor(2, 2))).toBe('taken');
    expect(fenceProblem(s, 'v', anchor(2, 2))).toBe('taken'); // крест-накрест
    expect(fenceProblem(s, 'h', anchor(3, 2))).toBe('taken'); // налезает на половину
    expect(fenceProblem(s, 'h', anchor(4, 2))).toBeNull(); // встык — можно
    // Запереть голубого кота в углу: забор над ним и сбоку
    const corner = withPawns(cell(0, 6), cell(6, 0));
    corner.h[anchor(0, 5)] = 1; // над клетками (0,6) и (1,6)
    expect(fenceProblem(corner, 'v', anchor(1, 5))).toBe('blocks'); // справа от (1,5)-(1,6) — путь закрыт
  });

  it('заборы кончаются', () => {
    const s = initialState(0);
    s.fences = [0, 3];
    expect(fenceProblem(s, 'h', 0)).toBe('none-left');
    expect(legalFences(s)).toEqual([]);
  });

  it('победа — на своём краю', () => {
    expect(winner(withPawns(cell(2, 0), cell(3, 3)))).toBe(0);
    expect(winner(withPawns(cell(2, 3), cell(5, 6)))).toBe(1);
    expect(winner(initialState(0))).toBeNull();
  });

  it('запись ходов и повтор партии', () => {
    for (const m of [{ kind: 'step', to: 24 }, fence('h', 5, 5), fence('v', 0, 0), { kind: 'pass' }] as Move[]) {
      expect(decodeMove(encodeMove(m))).toEqual(m);
    }
    expect(decodeMove('x1')).toBeNull();
    const moves = ['s38', 'h33', 's31'];
    const s = replay(0, moves)!;
    expect(s.pos).toEqual([31, 3]); // рыжий ещё не ходил — он поставил забор
    expect(s.turn).toBe(1);
    expect(replay(0, ['s10'])).toBeNull(); // так далеко не шагнуть
    expect(replay(0, ['p'])).toBeNull(); // пропускать можно, только если ходить некуда
  });
});

describe('кот-соперник', () => {
  it('всегда делает допустимый ход, и партия заканчивается', () => {
    const levels: Level[] = ['kitten', 'cat', 'wise'];
    let seed = 1;
    for (const blue of levels) {
      for (const red of levels) {
        for (const starter of [0, 1] as const) {
          expect(playGame(blue, red, starter, seed++).winner).not.toBeNull();
        }
      }
    }
  });

  it('шагает к победе, если до края один шаг', () => {
    const s = withPawns(cell(3, 1), cell(0, 4));
    for (const level of ['kitten', 'cat', 'wise'] as const) {
      expect(chooseMove(s, level, mulberry32(3))).toEqual({ kind: 'step', to: cell(3, 0) });
    }
  });

  it('мудрый кот перекрывает соперника, который вот-вот добежит', () => {
    // Рыжему (ход его) до края 5 шагов, голубому — 1: бежать бесполезно, нужен забор
    const s = withPawns(cell(3, 1), cell(3, 2));
    s.turn = 1;
    s.pos[1] = cell(6, 1);
    const move = chooseMove(s, 'wise', mulberry32(5));
    expect(move.kind).toBe('fence');
    expect(distance(applyMove(s, move), 0)).toBeGreaterThan(1);
  });

  it('уровни отличаются: мудрый сильнее кота, кот сильнее котёнка', () => {
    const score = (a: Level, b: Level, games: number) => {
      let winsA = 0;
      for (let g = 0; g < games; g++) {
        const aIsBlue = g % 2 === 0;
        const starter = ((g >> 1) % 2) as Player;
        const result = playGame(aIsBlue ? a : b, aIsBlue ? b : a, starter, 100 + g);
        if (result.winner === (aIsBlue ? 0 : 1)) winsA++;
      }
      return winsA;
    };
    expect(score('wise', 'cat', 20)).toBeGreaterThanOrEqual(13);
    expect(score('cat', 'kitten', 20)).toBeGreaterThanOrEqual(16);
  });

  it('ход мудрого кота считается быстро', () => {
    const rng = mulberry32(8);
    let s = initialState(0);
    let slowest = 0;
    for (let k = 0; k < 30 && winner(s) === null; k++) {
      const start = performance.now();
      const move = chooseMove(s, 'wise', rng);
      slowest = Math.max(slowest, performance.now() - start);
      s = applyMove(s, move);
    }
    expect(slowest).toBeLessThan(150);
  });
});

describe('сохранения', () => {
  it('разбирает партию и статистику, отбрасывает испорченное', () => {
    const progress = freshProgress();
    progress.opponent = 'wise';
    progress.stats.wise.won = 2;
    progress.stats.kitten.lost = 1;
    progress.stats.cat.noFences = 1;
    progress.series = { blue: 2, red: 1 };
    progress.nextStarter = 1;
    progress.current = { opponent: 'wise', starter: 1, moves: ['s10', 'h33'] };
    const parsed = parseProgress(JSON.stringify(progress));
    expect(parsed).toEqual(progress);
    expect(totalStats(parsed)).toEqual({ won: 2, lost: 1, abandoned: 0, noFences: 1 });

    const broken = { ...progress, current: { opponent: 'cat', starter: 0, moves: ['s3'] } };
    expect(parseProgress(JSON.stringify(broken)).current).toBeNull();
    expect(parseProgress('{не json')).toEqual(freshProgress());
    expect(parseProgress(JSON.stringify({ opponent: 'dog', nextStarter: 5 }))).toEqual(freshProgress());
  });
});
