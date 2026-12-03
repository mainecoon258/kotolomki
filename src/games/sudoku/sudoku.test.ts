import { describe, expect, it } from 'vitest';
import {
  DIFFICULTIES,
  GENERATOR_VERSION,
  LEVEL_OF,
  alwaysHasChoices,
  countSolutions,
  generateSudoku,
} from './generator';
import { BOX_OF, CLASSIC, COL_OF, DIAGONAL, DIAGONALS, ROW_OF } from './grid';
import { findHint } from './hint';
import {
  averageTime,
  decodeNotes,
  decodeValues,
  encodeNotes,
  encodeValues,
  loadProgress,
  parseProgress,
  totalStats,
} from './progress';
import { TECHNIQUE_LEVEL, grade, solveSteps, type Technique } from './solver';
import {
  autoNotes,
  conflicts,
  createState,
  hasPlayerInput,
  isComplete,
  placeDigit,
  remaining,
  toggleNote,
} from './state';

function isValidSolution(grid: number[]): boolean {
  for (let unit = 0; unit < 9; unit++) {
    for (const of of [ROW_OF, COL_OF, BOX_OF]) {
      const digits = grid.filter((_, i) => of[i] === unit).sort();
      if (digits.join('') !== '123456789') return false;
    }
  }
  return true;
}

describe('генератор', () => {
  const cases = DIFFICULTIES.flatMap((d) => [1, 2, 3, 4].map((n) => [d, n] as const));

  it.each(cases)('%s №%i: одно решение и нужный уровень приёмов', (difficulty, number) => {
    const { puzzle, solution, level } = generateSudoku(difficulty, number);
    expect(isValidSolution(solution)).toBe(true);
    expect(puzzle.every((v, i) => v === 0 || v === solution[i])).toBe(true);
    expect(countSolutions(puzzle)).toBe(1);
    expect(level).toBe(LEVEL_OF[difficulty]);
    expect(grade(puzzle)).toBe(LEVEL_OF[difficulty]);
  });

  it('одна и та же задача одинакова у всех, разные номера — разные задачи', () => {
    expect(generateSudoku('medium', 7)).toEqual(generateSudoku('medium', 7));
    expect(generateSudoku('medium', 7)).not.toEqual(generateSudoku('medium', 8));
  });
});

/** Отпечаток классических задач версии генератора — чтобы задачи не поменялись незаметно. */
function fingerprint(version: number): { length: number; hash: string } {
  const parts: string[] = [];
  for (const d of DIFFICULTIES) {
    for (const n of [1, 2, 3, 7, 20]) {
      const p = generateSudoku(d, n, 'classic', version);
      parts.push(`${d}${n}:${p.level}:${p.puzzle.join('')}`);
    }
  }
  const text = parts.join('|');
  let hash = 0x811c9dc5;
  for (const ch of text) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return { length: text.length, hash: hash.toString(16) };
}

describe('классические задачи не изменились', () => {
  it('версия 2 — как до диагонального варианта (по ней доигрываются начатые партии)', () => {
    expect(fingerprint(2)).toEqual({ length: 2294, hash: '8788b7a3' });
  });

  it('версия 3 — облегчённые Новичок и Лёгкий', () => {
    expect(GENERATOR_VERSION).toBe(3);
    expect(fingerprint(3)).toEqual({ length: 2294, hash: 'ad24782c' });
  });

  it('в версии 3 Средний и выше — те же задачи, что во 2-й', () => {
    for (const d of ['medium', 'hard', 'expert'] as const) {
      for (const n of [1, 2, 9]) expect(generateSudoku(d, n, 'classic', 3)).toEqual(generateSudoku(d, n, 'classic', 2));
    }
  });
});

describe('простые уровни не застревают', () => {
  const cases = (['beginner', 'easy'] as const).flatMap((d) =>
    (['classic', 'diagonal'] as const).flatMap((v) => [1, 2, 3, 4, 5, 6].map((n) => [d, v, n] as const)),
  );

  it.each(cases)('%s (%s) №%i: всегда есть несколько очевидных ходов', (difficulty, variant, number) => {
    const { puzzle } = generateSudoku(difficulty, number, variant);
    const geo = variant === 'diagonal' ? DIAGONAL : CLASSIC;
    const clues = puzzle.filter(Boolean).length;
    if (difficulty === 'beginner') {
      expect(clues).toBeGreaterThanOrEqual(46);
      expect(alwaysHasChoices(puzzle, 1, 4, geo)).toBe(true);
    } else {
      expect(clues).toBeGreaterThanOrEqual(35);
      expect(alwaysHasChoices(puzzle, 2, 3, geo)).toBe(true);
    }
  });
});

describe('диагональное судоку', () => {
  const isValidDiagonal = (grid: number[]) =>
    isValidSolution(grid) && DIAGONALS.every((diag) => diag.map((i) => grid[i]).sort().join('') === '123456789');
  const cases = DIFFICULTIES.flatMap((d) => [1, 2].map((n) => [d, n] as const));

  it.each(cases)('%s №%i: диагонали без повторов, решение одно, уровень верный', (difficulty, number) => {
    const { puzzle, solution, level } = generateSudoku(difficulty, number, 'diagonal');
    expect(isValidDiagonal(solution)).toBe(true);
    expect(puzzle.every((v, i) => v === 0 || v === solution[i])).toBe(true);
    expect(countSolutions(puzzle, 2, DIAGONAL)).toBe(1);
    expect(level).toBe(LEVEL_OF[difficulty]);
    // Решатель не ошибается ни в одном шаге и учитывает диагонали
    const { steps, board } = solveSteps(puzzle, DIAGONAL);
    for (const step of steps) {
      if (step.place) expect(step.place.digit).toBe(solution[step.place.cell]);
      for (const e of step.eliminate) expect(e.digit).not.toBe(solution[e.cell]);
    }
    expect(board.values).toEqual(solution);
  });

  it('отличается от классики с тем же номером', () => {
    expect(generateSudoku('medium', 3, 'diagonal').puzzle).not.toEqual(generateSudoku('medium', 3).puzzle);
  });

  it('повтор на диагонали — это конфликт', () => {
    const values = new Array<number>(81).fill(0);
    values[0] = 5; // углы главной диагонали
    values[80] = 5;
    expect(conflicts(values, DIAGONAL)[0]).toBe(true);
    expect(conflicts(values)[0]).toBe(false); // в классике эти клетки друг друга не «видят»
  });
});

describe('решатель', () => {
  // Каждый шаг каждого приёма проверяем по известному решению: он не имеет права ошибиться
  const puzzles = DIFFICULTIES.flatMap((d) => [5, 6, 7].map((n) => generateSudoku(d, n)));
  const used = new Set<Technique>();

  it.each(puzzles.map((p, i) => [i, p] as const))('задача %i решается без единой неверной логики', (_, p) => {
    const { steps, board } = solveSteps(p.puzzle);
    for (const step of steps) {
      used.add(step.technique);
      if (step.place) expect(step.place.digit).toBe(p.solution[step.place.cell]);
      for (const e of step.eliminate) expect(e.digit).not.toBe(p.solution[e.cell]);
      expect(step.place !== null || step.eliminate.length > 0).toBe(true);
    }
    expect(board.values).toEqual(p.solution);
  });

  it('в задачах встречаются приёмы всех уровней', () => {
    const levels = new Set([...used].map((t) => TECHNIQUE_LEVEL[t]));
    expect([...levels].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('подсказки', () => {
  const { puzzle, solution } = generateSudoku('hard', 1);

  it('ведут к верной цифре и объясняют путь', () => {
    const s = createState(puzzle.slice(), solution);
    // Пройдём всю задачу одними подсказками
    for (let guard = 0; guard < 81; guard++) {
      const hint = findHint(s, -1);
      if (!hint) break;
      expect(hint.kind).toBe('logic');
      if (hint.kind !== 'logic') return;
      expect(hint.digit).toBe(solution[hint.cell]);
      placeDigit(s, hint.cell, hint.digit);
    }
    expect(isComplete(s)).toBe(true);
  });

  it('сначала показывают ошибку игрока', () => {
    const s = createState(puzzle.slice(), solution);
    const empty = puzzle.indexOf(0);
    s.values[empty] = (solution[empty] % 9) + 1;
    expect(findHint(s, -1)).toEqual({ kind: 'error', cell: empty });
  });
});

describe('правила', () => {
  const { puzzle, solution } = generateSudoku('easy', 1);
  const empty = puzzle.indexOf(0);

  it('открытые цифры менять нельзя', () => {
    const s = createState(puzzle.slice(), solution);
    const given = puzzle.findIndex(Boolean);
    placeDigit(s, given, (puzzle[given] % 9) + 1);
    expect(s.values[given]).toBe(puzzle[given]);
  });

  it('цифра стирает такие же заметки у соседей, повторное нажатие убирает её', () => {
    const s = createState(puzzle.slice(), solution);
    const d = solution[empty];
    const peerInRow = Array.from({ length: 81 }, (_, i) => i).find(
      (i) => i !== empty && ROW_OF[i] === ROW_OF[empty] && puzzle[i] === 0,
    )!;
    toggleNote(s, peerInRow, d);
    expect(s.notes[peerInRow]).toBe(1 << d);

    placeDigit(s, empty, d);
    expect(s.values[empty]).toBe(d);
    expect(s.notes[peerInRow]).toBe(0);

    placeDigit(s, empty, d);
    expect(s.values[empty]).toBe(0);
  });

  it('автозаметки содержат верную цифру каждой пустой клетки', () => {
    const s = createState(puzzle.slice(), solution);
    autoNotes(s);
    for (let i = 0; i < 81; i++) {
      if (puzzle[i]) expect(s.notes[i]).toBe(0);
      else expect(s.notes[i] & (1 << solution[i])).not.toBe(0);
    }
  });

  it('находит повторы и считает оставшиеся цифры', () => {
    const s = createState(puzzle.slice(), solution);
    const wrong = valueInSameRow(s.values, empty);
    placeDigit(s, empty, wrong);
    expect(conflicts(s.values)[empty]).toBe(true);
    expect(remaining(puzzle)[1]).toBe(9 - puzzle.filter((v) => v === 1).length);
  });
});

describe('статистика', () => {
  const storageWith = (data: unknown) => ({ load: async () => JSON.stringify(data), save: async () => {} });

  it('старое сохранение: решённые переносятся, «начато» не меньше итогов, старая партия отбрасывается', async () => {
    const progress = await loadProgress(
      storageWith({
        solved: { easy: 2, medium: 1 },
        current: { difficulty: 'medium', number: 1, values: '0'.repeat(81), notes: '0'.repeat(162), time: 5, hints: 0 },
      }),
    );
    expect(progress.stats.easy.solved).toBe(2);
    expect(progress.stats.easy.started).toBe(2);
    expect(progress.stats.medium.solved).toBe(1);
    expect(progress.current).toBeNull();
    expect(totalStats(progress).solved).toBe(3);
  });

  it('новая статистика читается целиком и складывается по уровням', async () => {
    const stats = {
      started: 5,
      solved: 3,
      lost: 1,
      abandoned: 1,
      solveTime: 900,
      playTime: 1200,
      mistakes: 4,
      hints: 2,
      clean: 2,
      cleanTime: 500,
    };
    const progress = await loadProgress(storageWith({ version: 2, stats: { hard: stats, easy: stats }, streak: { current: 2, best: 4 } }));
    expect(progress.stats.hard).toEqual(stats);
    expect(totalStats(progress).mistakes).toBe(8);
    expect(progress.streak).toEqual({ current: 2, best: 4 });
    expect(averageTime(progress.stats.hard)).toBe(250);
  });

  it('среднее время — без подсказок; старые сохранения пересчитываются', () => {
    const base = { started: 4, lost: 0, abandoned: 0, playTime: 2000, mistakes: 0, hints: 2 };
    const progress = parseProgress(
      JSON.stringify({
        version: 2,
        stats: {
          // Одна партия без подсказок (5:31) и одна с подсказками (3:15): среднее = рекорд
          beginner: { ...base, solved: 2, clean: 1, solveTime: 331 + 195 },
          // Все без подсказок — время известно точно
          easy: { ...base, solved: 2, clean: 2, solveTime: 700 },
          // Без подсказок не решено ни одной
          medium: { ...base, solved: 1, clean: 0, solveTime: 400 },
          // Точно не узнать: среднее по всем, но не быстрее рекорда
          hard: { ...base, solved: 3, clean: 2, solveTime: 900 },
        },
        bestTime: { beginner: 331, easy: 300, hard: 320 },
      }),
    );
    expect(averageTime(progress.stats.beginner)).toBe(331);
    expect(progress.stats.easy.cleanTime).toBe(700);
    expect(averageTime(progress.stats.medium)).toBeNull();
    expect(progress.stats.hard.cleanTime).toBe(640);
    for (const d of DIFFICULTIES) {
      const avg = averageTime(progress.stats[d]);
      const best = progress.bestTime[d];
      if (avg !== null && best !== undefined) expect(avg).toBeGreaterThanOrEqual(best);
    }
  });
});

describe('пустая партия', () => {
  it('ход игрока — это вписанная цифра или заметка, открытые цифры не в счёт', () => {
    const { puzzle, solution } = generateSudoku('beginner', 1);
    const s = createState(puzzle, solution);
    expect(hasPlayerInput(s)).toBe(false);
    const empty = puzzle.indexOf(0);
    toggleNote(s, empty, 5);
    expect(hasPlayerInput(s)).toBe(true);
    toggleNote(s, empty, 5);
    expect(hasPlayerInput(s)).toBe(false);
    placeDigit(s, empty, solution[empty]);
    expect(hasPlayerInput(s)).toBe(true);
  });
});

describe('сохранение партии', () => {
  it('поле и заметки переживают запись и чтение', () => {
    const values = Array.from({ length: 81 }, (_, i) => i % 10);
    const notes = Array.from({ length: 81 }, (_, i) => (i * 37) & 0b11_1111_1110);
    expect(decodeValues(encodeValues(values))).toEqual(values);
    expect(decodeNotes(encodeNotes(notes))).toEqual(notes);
    expect(decodeValues('123')).toBeNull();
  });

  it('партия, начатая до облегчения уровней, продолжается; совсем старая — нет', () => {
    const game = (gen: number) =>
      JSON.stringify({
        version: 2,
        current: {
          gen,
          difficulty: 'beginner',
          number: 3,
          values: '0'.repeat(81),
          notes: '0'.repeat(81 * 2),
          time: 120,
          hints: 0,
          mode: 'show',
          mistakes: 0,
        },
      });
    expect(parseProgress(game(2)).current?.gen).toBe(2);
    expect(parseProgress(game(3)).current?.gen).toBe(3);
    expect(parseProgress(game(1)).current).toBeNull();
  });
});

/** Цифра, которая уже стоит в той же строке, — гарантированный повтор. */
function valueInSameRow(values: number[], i: number): number {
  const row = ROW_OF[i];
  return values.find((v, j) => v !== 0 && ROW_OF[j] === row)!;
}
