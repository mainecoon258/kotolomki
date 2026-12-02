import { describe, expect, it } from 'vitest';
import { chooseGivens, cluesFor, findHint, lineClue, solveGrid, solveLine, type Cell } from './logic';
import { PICTURES, pictureColors, pictureSize, pictureSolution } from './pictures';
import { decodeBoard, encodeBoard } from './progress';

describe('линия', () => {
  it('числа строки', () => {
    expect(lineClue([true, true, false, true, false])).toEqual([2, 1]);
    expect(lineClue([false, false])).toEqual([]);
  });

  it('пересечение вариантов даёт закрашенные клетки', () => {
    // [3] в 5 клетках: середина закрашена при любом раскладе
    expect(solveLine([3], [-1, -1, -1, -1, -1])).toEqual([-1, -1, 1, -1, -1]);
    // [2,2] в 5 клетках: вариант ровно один
    expect(solveLine([2, 2], [-1, -1, -1, -1, -1])).toEqual([1, 1, 0, 1, 1]);
    // пустая линия
    expect(solveLine([], [-1, -1, -1])).toEqual([0, 0, 0]);
  });

  it('учитывает уже известные клетки и находит противоречие', () => {
    expect(solveLine([1], [-1, 1, -1, -1])).toEqual([0, 1, 0, 0]);
    expect(solveLine([3], [-1, 0, -1, -1, -1])).toEqual([0, 0, 1, 1, 1]);
    expect(solveLine([2], [1, 0, 1])).toBeNull();
  });
});

describe('картинки', () => {
  it('у каждой свой id, рисунок квадратный и все цвета известны', () => {
    expect(new Set(PICTURES.map((p) => p.id)).size).toBe(PICTURES.length);
    for (const p of PICTURES) {
      const size = pictureSize(p);
      expect(p.rows.every((row) => row.length === size), p.id).toBe(true);
      expect(pictureColors(p).every((c) => c !== '#ffffff'), `${p.id}: неизвестная буква цвета`).toBe(true);
    }
  });

  it.each(PICTURES.map((p) => [p.id, p] as const))('%s решается одной логикой, без угадывания', (_, p) => {
    const size = pictureSize(p);
    const solution = pictureSolution(p);
    const clues = cluesFor(solution, size);
    const result = solveGrid(clues, size, new Array<Cell>(size * size).fill(-1));
    const needs = result.solved ? 0 : chooseGivens(solution, size).length;
    expect(needs, `${p.id}: придётся открыть клеток заранее — ${needs}. Подправьте рисунок`).toBe(0);
    expect(result.grid.map((v) => v === 1)).toEqual(solution);
  });

  it.each(PICTURES.map((p) => [p.id, p] as const))('%s проходится одними подсказками', (_, p) => {
    const size = pictureSize(p);
    const solution = pictureSolution(p);
    const clues = cluesFor(solution, size);
    const marks: Cell[] = new Array(size * size).fill(-1);
    for (let guard = 0; guard < size * size; guard++) {
      if (marks.every((m, i) => (m === 1) === solution[i])) break;
      const hint = findHint(solution, size, clues, marks);
      expect(hint?.kind).toBe('deduce');
      if (hint?.kind !== 'deduce') return;
      expect(hint.value === 1).toBe(solution[hint.cell]);
      marks[hint.cell] = hint.value;
    }
    expect(marks.every((m, i) => (m === 1) === solution[i])).toBe(true);
  });

  it('подсказка сначала показывает ошибку', () => {
    const p = PICTURES[0];
    const size = pictureSize(p);
    const solution = pictureSolution(p);
    const marks: Cell[] = new Array(size * size).fill(-1);
    const empty = solution.indexOf(false);
    marks[empty] = 1;
    expect(findHint(solution, size, cluesFor(solution, size), marks)).toEqual({ kind: 'error', cell: empty });
  });
});

describe('сохранение', () => {
  it('поле переживает запись и чтение', () => {
    const marks: Cell[] = [-1, 0, 1, 1, 0, -1, -1, 1, 0];
    expect(decodeBoard(encodeBoard(marks), 9)).toEqual(marks);
    expect(decodeBoard('##', 9)).toBeNull();
  });
});
