import { describe, expect, it } from 'vitest';
import { CLUES, DIFFICULTIES, countSolutions, generateSudoku } from './generator';
import { BOX_OF, COL_OF, ROW_OF } from './grid';
import { decodeNotes, decodeValues, encodeNotes, encodeValues } from './progress';
import { conflicts, createState, hintTarget, isComplete, placeDigit, remaining, toggleNote } from './state';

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
  const cases = DIFFICULTIES.flatMap((d) => [1, 2, 3, 10, 50].map((n) => [d, n] as const));

  it.each(cases)('%s №%i: правильное решение и ровно одно', (difficulty, number) => {
    const { puzzle, solution } = generateSudoku(difficulty, number);
    expect(isValidSolution(solution)).toBe(true);
    expect(puzzle.every((v, i) => v === 0 || v === solution[i])).toBe(true);
    expect(countSolutions(puzzle)).toBe(1);

    const clues = puzzle.filter(Boolean).length;
    if (difficulty === 'hard') expect(clues).toBeLessThanOrEqual(30);
    else expect(clues).toBe(CLUES[difficulty]);
  });

  it('одна и та же задача одинакова у всех, разные номера — разные задачи', () => {
    expect(generateSudoku('medium', 7)).toEqual(generateSudoku('medium', 7));
    expect(generateSudoku('medium', 7)).not.toEqual(generateSudoku('medium', 8));
    expect(generateSudoku('easy', 7)).not.toEqual(generateSudoku('hard', 7));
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

  it('находит повторы и считает оставшиеся цифры', () => {
    const s = createState(puzzle.slice(), solution);
    const wrong = valueInSameRow(s.values, empty);
    placeDigit(s, empty, wrong);
    expect(conflicts(s.values)[empty]).toBe(true);
    expect(remaining(puzzle)[1]).toBe(9 - puzzle.filter((v) => v === 1).length);
  });

  it('решённая партия засчитывается, подсказка указывает на пустую клетку', () => {
    const s = createState(puzzle.slice(), solution);
    expect(hintTarget(s, -1)).toBe(empty);
    s.values = solution.slice();
    expect(isComplete(s)).toBe(true);
    expect(hintTarget(s, -1)).toBe(-1);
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

/** Цифра, которая уже стоит у соседа клетки, — гарантированный повтор. */
function valueInSameRow(values: number[], i: number): number {
  const row = ROW_OF[i];
  return values.find((v, j) => v !== 0 && ROW_OF[j] === row)!;
}
