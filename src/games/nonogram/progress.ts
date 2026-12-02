import type { GameStorage } from '../types';
import type { Cell } from './logic';

export interface NonogramProgress {
  /** id разгаданных картинок. */
  solved: string[];
  /** Начатые картинки: id → поле (см. encodeBoard). */
  boards: Record<string, string>;
  /** Сколько подсказок взято на каждой картинке. */
  hints: Record<string, number>;
}

export function freshProgress(): NonogramProgress {
  return { solved: [], boards: {}, hints: {} };
}

export async function loadProgress(storage: GameStorage): Promise<NonogramProgress> {
  try {
    return parseProgress(await storage.load());
  } catch {
    return freshProgress();
  }
}

/** Разобрать сохранение (его же читают достижения сборника). */
export function parseProgress(raw: string | null): NonogramProgress {
  const progress = freshProgress();
  try {
    if (!raw) return progress;
    const data = JSON.parse(raw) as Partial<NonogramProgress>;
    if (Array.isArray(data.solved)) progress.solved = data.solved.filter((id) => typeof id === 'string');
    for (const [id, board] of Object.entries(data.boards ?? {})) if (typeof board === 'string') progress.boards[id] = board;
    for (const [id, n] of Object.entries(data.hints ?? {})) if (Number.isInteger(n) && n >= 0) progress.hints[id] = n;
  } catch {
    // повреждённое сохранение — начинаем заново
  }
  return progress;
}

export function saveProgress(storage: GameStorage, progress: NonogramProgress): Promise<void> {
  return storage.save(JSON.stringify(progress));
}

const CHARS: Record<Cell, string> = { [-1]: '.', 0: 'x', 1: '#' };

/** Поле одной строкой: «.» — не тронуто, «#» — закрашено, «x» — крестик. */
export const encodeBoard = (marks: readonly Cell[]) => marks.map((m) => CHARS[m]).join('');

export function decodeBoard(text: string, cells: number): Cell[] | null {
  if (text.length !== cells || !/^[.#x]*$/.test(text)) return null;
  return Array.from(text, (ch) => (ch === '#' ? 1 : ch === 'x' ? 0 : -1));
}
