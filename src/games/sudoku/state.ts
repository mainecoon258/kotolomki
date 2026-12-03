import { ALL_DIGITS, CELLS, CLASSIC, type Geometry } from './grid';

/** Текущая партия. Все массивы — по 81 элементу. */
export interface SudokuState {
  /** Вариант поля: какие группы клеток не должны содержать повторов. */
  geo: Geometry;
  /** Открытые цифры задачи (их менять нельзя), 0 — пусто. */
  puzzle: number[];
  solution: number[];
  /** Что сейчас стоит на поле (вместе с открытыми цифрами). */
  values: number[];
  /** Заметки-«карандаш»: маска цифр (1 << цифра) для каждой клетки. */
  notes: number[];
}

export function createState(puzzle: number[], solution: number[], geo: Geometry = CLASSIC): SudokuState {
  return { geo, puzzle, solution, values: puzzle.slice(), notes: new Array<number>(CELLS).fill(0) };
}

export const isGiven = (s: SudokuState, i: number) => s.puzzle[i] !== 0;

/**
 * Поставить цифру. Повторное нажатие той же цифры убирает её.
 * Заодно стирает эту цифру из заметок во всех группах клетки — как делают на бумаге.
 */
export function placeDigit(s: SudokuState, i: number, digit: number): void {
  if (isGiven(s, i)) return;
  if (s.values[i] === digit) {
    s.values[i] = 0;
    return;
  }
  s.values[i] = digit;
  s.notes[i] = 0;
  const bit = 1 << digit;
  for (const p of s.geo.peers[i]) s.notes[p] &= ~bit;
}

export function toggleNote(s: SudokuState, i: number, digit: number): void {
  if (isGiven(s, i)) return;
  s.values[i] = 0;
  s.notes[i] ^= 1 << digit;
}

/** Автозаметки: в каждую пустую клетку — все цифры, которых ещё нет в её группах. */
export function autoNotes(s: SudokuState): void {
  for (let i = 0; i < CELLS; i++) {
    if (s.values[i]) continue;
    let used = 0;
    for (const p of s.geo.peers[i]) if (s.values[p]) used |= 1 << s.values[p];
    s.notes[i] = ALL_DIGITS & ~used;
  }
}

export function erase(s: SudokuState, i: number): void {
  if (isGiven(s, i)) return;
  s.values[i] = 0;
  s.notes[i] = 0;
}

/** Клетки, где цифра повторяется в одной из своих групп. */
export function conflicts(values: readonly number[], geo: Geometry = CLASSIC): boolean[] {
  return values.map((v, i) => v !== 0 && geo.peers[i].some((p) => values[p] === v));
}

/** Сколько раз каждую цифру ещё нужно поставить (индекс = цифра). */
export function remaining(values: readonly number[]): number[] {
  const left = new Array<number>(10).fill(9);
  for (const v of values) if (v) left[v]--;
  return left;
}

/** Игрок уже что-то вписал: цифру или заметку. */
export function hasPlayerInput(s: SudokuState): boolean {
  return s.values.some((v, i) => v !== 0 && s.puzzle[i] === 0) || s.notes.some((mask) => mask !== 0);
}

export function isComplete(s: SudokuState): boolean {
  return s.values.every((v, i) => v === s.solution[i]);
}

/** Клетка для подсказки: выбранная (если она пустая или неверная), иначе первая такая. */
export function hintTarget(s: SudokuState, selected: number): number {
  const needsHelp = (i: number) => !isGiven(s, i) && s.values[i] !== s.solution[i];
  if (selected >= 0 && needsHelp(selected)) return selected;
  for (let i = 0; i < CELLS; i++) if (needsHelp(i)) return i;
  return -1;
}
