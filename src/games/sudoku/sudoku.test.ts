import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, LEVEL_OF, countSolutions, generateSudoku } from './generator';
import { BOX_OF, COL_OF, ROW_OF } from './grid';
import { findHint } from './hint';
import { decodeNotes, decodeValues, encodeNotes, encodeValues } from './progress';
import { TECHNIQUE_LEVEL, grade, solveSteps, type Technique } from './solver';
import { autoNotes, conflicts, createState, isComplete, placeDigit, remaining, toggleNote } from './state';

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

describe('сохранение партии', () => {
  it('поле и заметки переживают запись и чтение', () => {
    const values = Array.from({ length: 81 }, (_, i) => i % 10);
    const notes = Array.from({ length: 81 }, (_, i) => (i * 37) & 0b11_1111_1110);
    expect(decodeValues(encodeValues(values))).toEqual(values);
    expect(decodeNotes(encodeNotes(notes))).toEqual(notes);
    expect(decodeValues('123')).toBeNull();
  });
});

/** Цифра, которая уже стоит в той же строке, — гарантированный повтор. */
function valueInSameRow(values: number[], i: number): number {
  const row = ROW_OF[i];
  return values.find((v, j) => v !== 0 && ROW_OF[j] === row)!;
}
