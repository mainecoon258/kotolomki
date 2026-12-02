import { CELLS } from './grid';
import { applyStep, boardFrom, findStep, type Step } from './solver';
import { hintTarget, isGiven, type SudokuState } from './state';

/**
 * Подсказка для текущего положения:
 * - error  — на поле стоит неверная цифра (сначала исправляем её, иначе логика ведёт не туда);
 * - logic  — цепочка ходов: несколько вычёркиваний и в конце постановка цифры;
 * - reveal — простыми приёмами дальше не пройти, просто показываем цифру.
 */
export type Hint =
  | { kind: 'error'; cell: number }
  | { kind: 'logic'; steps: Step[]; cell: number; digit: number }
  | { kind: 'reveal'; cell: number; digit: number };

/** Длиннее цепочки не объясняем — проще показать цифру. */
const MAX_CHAIN = 12;

export function findHint(s: SudokuState, selected: number): Hint | null {
  const isWrong = (i: number) => !isGiven(s, i) && s.values[i] !== 0 && s.values[i] !== s.solution[i];
  if (selected >= 0 && isWrong(selected)) return { kind: 'error', cell: selected };
  for (let i = 0; i < CELLS; i++) if (isWrong(i)) return { kind: 'error', cell: i };

  const board = boardFrom(s.values, s.geo);
  if (board.left === 0) return null;
  const steps: Step[] = [];
  while (steps.length < MAX_CHAIN) {
    const step = findStep(board);
    if (!step) break;
    steps.push(step);
    if (step.place) return { kind: 'logic', steps, cell: step.place.cell, digit: step.place.digit };
    applyStep(board, step);
  }

  const cell = hintTarget(s, selected);
  return cell < 0 ? null : { kind: 'reveal', cell, digit: s.solution[cell] };
}
