import { describe, expect, it } from 'vitest';
import { mulberry32, type Rng } from '../../lib/rng';
import {
  BOARD,
  O,
  X,
  chooseMove,
  emptyBoard,
  other,
  outcome,
  replay,
  turnOf,
  windowsOf,
  winningCells,
  type Cell,
  type Level,
  type Mark,
  type Size,
} from './logic';
import { freshProgress, parseProgress, totalStats } from './progress';

/** Поле из строк: «x», «o», «.» */
function parse(rows: string[]): Cell[] {
  return rows.join('').split('').map((ch) => (ch === 'x' ? X : ch === 'o' ? O : 0));
}

type Player = (board: Cell[], me: Mark) => number;
const catPlayer =
  (size: Size, level: Level, rng: Rng): Player =>
  (board, me) =>
    chooseMove(board, size, me, level, rng);
const randomPlayer =
  (rng: Rng): Player =>
  (board) => {
    const free = board.flatMap((c, i) => (c === 0 ? [i] : []));
    return free[Math.floor(rng() * free.length)];
  };

/** Сыграть партию до конца: возвращает победителя (0 — ничья). */
function play(size: Size, xPlayer: Player, oPlayer: Player, starter: Mark = X): Mark | 0 {
  const board = emptyBoard(size);
  for (;;) {
    const me = turnOf(board, starter);
    const move = (me === X ? xPlayer : oPlayer)(board, me);
    expect(board[move]).toBe(0);
    board[move] = me;
    const result = outcome(board, size);
    if (result) return result.winner;
  }
}

describe('правила', () => {
  it('отрезки: 8 линий на 3×3 и все пятёрки на 10×10', () => {
    expect(windowsOf('small').windows).toHaveLength(8);
    // по 6 в каждой из 10 строк и 10 столбцов, по 36 на каждую диагональ
    expect(windowsOf('big').windows).toHaveLength(6 * 10 * 2 + 36 * 2);
  });

  it('находит победителя, его линию и ничью', () => {
    const won = outcome(parse(['xo.', 'xo.', 'x..']), 'small');
    expect(won).toEqual({ winner: X, cells: [0, 3, 6] });
    expect(outcome(parse(['xox', 'xoo', 'oxx']), 'small')).toEqual({ winner: 0, cells: [] });
    expect(outcome(parse(['xo.', '...', '...']), 'small')).toBeNull();
    // Шесть в ряд на большом поле — тоже победа, светятся все шесть
    const big = emptyBoard('big');
    for (let x = 2; x < 8; x++) big[30 + x] = O;
    expect(outcome(big, 'big')).toEqual({ winner: O, cells: [32, 33, 34, 35, 36, 37] });
    // Диагональ
    const diag = emptyBoard('big');
    for (let k = 0; k < 5; k++) diag[(1 + k) * 10 + (8 - k)] = X;
    expect(outcome(diag, 'big')?.winner).toBe(X);
  });

  it('повтор ходов: очередь, занятые клетки и ходы после конца', () => {
    expect(replay('small', O, [4, 0])).toEqual(parse(['x..', '.o.', '...']));
    expect(replay('small', X, [4, 4])).toBeNull();
    expect(replay('small', X, [0, 3, 1, 4, 2, 5])).toBeNull(); // крестики уже собрали линию
    expect(turnOf(parse(['x..', '...', '...']), X)).toBe(O);
    expect(turnOf(parse(['x..', '...', '...']), O)).toBe(X);
  });

  it('клетки, которые сразу дают победу', () => {
    expect(winningCells(parse(['xx.', 'oo.', '...']), 'small', X)).toEqual([2]);
    expect(winningCells(parse(['xx.', 'oo.', '...']), 'small', O)).toEqual([5]);
  });
});

describe('кот на поле 3×3', () => {
  it('мудрый кот не проигрывает никогда — ни первым, ни вторым', () => {
    const rng = mulberry32(7);
    for (let game = 0; game < 300; game++) {
      const starter: Mark = game % 2 ? X : O;
      const winner = play('small', randomPlayer(rng), catPlayer('small', 'wise', rng), starter);
      expect(winner).not.toBe(X);
    }
  });

  it('два мудрых кота всегда играют вничью', () => {
    const rng = mulberry32(3);
    for (let game = 0; game < 30; game++) {
      expect(play('small', catPlayer('small', 'wise', rng), catPlayer('small', 'wise', rng))).toBe(0);
    }
  });

  it('кот всегда забирает победу и закрывает чужую', () => {
    const rng = mulberry32(11);
    for (let k = 0; k < 50; k++) {
      expect(chooseMove(parse(['oo.', 'xx.', 'x..']), 'small', O, 'cat', rng)).toBe(2);
      expect(chooseMove(parse(['xx.', 'o..', '...']), 'small', O, 'cat', rng)).toBe(2);
    }
  });

  it('уровни отличаются: котёнок слабее кота, кот слабее мудрого', () => {
    const rng = mulberry32(5);
    const losses = (level: Level) => {
      let lost = 0;
      for (let game = 0; game < 400; game++) {
        if (play('small', randomPlayer(rng), catPlayer('small', level, rng), game % 2 ? X : O) === X) lost++;
      }
      return lost;
    };
    const kitten = losses('kitten');
    const cat = losses('cat');
    expect(kitten).toBeGreaterThan(cat);
    expect(cat).toBeGreaterThan(0);
    expect(losses('wise')).toBe(0);
  });
});

describe('кот на поле 10×10', () => {
  it('на пустом поле ходит в центр', () => {
    const move = chooseMove(emptyBoard('big'), 'big', O, 'wise', mulberry32(1));
    expect([44, 45, 54, 55]).toContain(move);
  });

  it('кот и мудрый кот всегда забирают победу и закрывают четвёрку', () => {
    const rng = mulberry32(9);
    for (const level of ['cat', 'wise'] as const) {
      // У ноликов четыре в ряд (левый конец закрыт) — ставят пятый, хотя у крестиков открытая тройка
      const win = emptyBoard('big');
      for (let x = 3; x < 7; x++) win[50 + x] = O;
      win[52] = X;
      win[73] = X;
      win[74] = X;
      win[75] = X;
      expect(chooseMove(win, 'big', O, level, rng)).toBe(57);
      // У крестиков четыре в столбце — нолики перекрывают (с любого конца)
      const block = emptyBoard('big');
      for (let y = 2; y < 6; y++) block[y * 10 + 3] = X;
      block[25] = O;
      block[35] = O;
      block[45] = O;
      expect([13, 63]).toContain(chooseMove(block, 'big', O, level, rng));
    }
  });

  it('мудрый кот закрывает открытую тройку', () => {
    const board = emptyBoard('big');
    for (let x = 3; x < 6; x++) board[50 + x] = X; // . . . x x x . . . .
    board[11] = O;
    board[88] = O;
    const move = chooseMove(board, 'big', O, 'wise', mulberry32(2));
    // Закрыть можно с любого конца (в том числе через клетку)
    expect([51, 52, 56, 57]).toContain(move);
  });

  it('мудрый кот сильнее кота, кот сильнее котёнка', () => {
    const rng = mulberry32(21);
    const score = (a: Level, b: Level, games: number) => {
      let winsA = 0;
      let winsB = 0;
      for (let game = 0; game < games; game++) {
        const aIsX = game % 2 === 0;
        const xp = catPlayer('big', aIsX ? a : b, rng);
        const op = catPlayer('big', aIsX ? b : a, rng);
        const winner = play('big', xp, op, X);
        if (winner === 0) continue;
        if ((winner === X) === aIsX) winsA++;
        else winsB++;
      }
      return { winsA, winsB };
    };
    const wiseVsCat = score('wise', 'cat', 30);
    expect(wiseVsCat.winsA).toBeGreaterThan(wiseVsCat.winsB);
    const catVsKitten = score('cat', 'kitten', 30);
    expect(catVsKitten.winsA).toBeGreaterThan(catVsKitten.winsB * 3);
  });

  it('ход мудрого кота считается быстро', () => {
    const rng = mulberry32(4);
    const board = emptyBoard('big');
    let me: Mark = X;
    let slowest = 0;
    for (let k = 0; k < 40 && !outcome(board, 'big'); k++) {
      const start = performance.now();
      board[chooseMove(board, 'big', me, 'wise', rng)] = me;
      slowest = Math.max(slowest, performance.now() - start);
      me = other(me);
    }
    expect(slowest).toBeLessThan(150);
  });
});

describe('сохранения', () => {
  it('разбирает партию и статистику, отбрасывает испорченное', () => {
    const progress = freshProgress();
    progress.size = 'big';
    progress.opponent = 'wise';
    progress.stats.big.wise.won = 2;
    progress.stats.small.kitten.lost = 1;
    progress.series = { x: 2, o: 1, drawn: 0 };
    progress.nextStarter = O;
    progress.current = { size: 'big', opponent: 'wise', starter: O, moves: [44, 45, 55] };
    const parsed = parseProgress(JSON.stringify(progress));
    expect(parsed).toEqual(progress);
    expect(totalStats(parsed)).toEqual({ won: 2, drawn: 0, lost: 1, abandoned: 0 });

    const broken = { ...progress, current: { size: 'small', opponent: 'cat', starter: X, moves: [0, 0] } };
    expect(parseProgress(JSON.stringify(broken)).current).toBeNull();
    const finished = { ...progress, current: { size: 'small', opponent: 'cat', starter: X, moves: [0, 3, 1, 4, 2] } };
    expect(parseProgress(JSON.stringify(finished)).current).toBeNull();
    expect(parseProgress('{не json')).toEqual(freshProgress());
    expect(parseProgress(JSON.stringify({ size: 'huge', opponent: 'dog', nextStarter: 5 }))).toEqual(freshProgress());
  });

  it('поле 10×10 — сто клеток', () => {
    expect(emptyBoard('big')).toHaveLength(BOARD.big.n ** 2);
  });
});
