import type { GameStorage } from '../types';
import { DIFFICULTIES, type Difficulty } from './generator';
import { CELLS } from './grid';

/** Незаконченная партия — чтобы продолжить с того же места. Задачу заново создаём по номеру. */
export interface SavedGame {
  difficulty: Difficulty;
  number: number;
  /** 81 символ: цифры на поле, 0 — пусто. */
  values: string;
  /** 162 символа: заметки, по 2 символа (36-ричная запись маски) на клетку. */
  notes: string;
  time: number;
  hints: number;
}

export interface SudokuProgress {
  /** Номер следующей задачи для каждой сложности. */
  next: Record<Difficulty, number>;
  solved: Record<Difficulty, number>;
  /** Лучшее время в секундах. */
  bestTime: Partial<Record<Difficulty, number>>;
  current: SavedGame | null;
}

const perDifficulty = (value: number) => ({ easy: value, medium: value, hard: value });

export function freshProgress(): SudokuProgress {
  return { next: perDifficulty(1), solved: perDifficulty(0), bestTime: {}, current: null };
}

const isCount = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;

export async function loadProgress(storage: GameStorage): Promise<SudokuProgress> {
  const progress = freshProgress();
  try {
    const raw = await storage.load();
    if (!raw) return progress;
    const data = JSON.parse(raw) as Partial<SudokuProgress>;
    for (const d of DIFFICULTIES) {
      if (isCount(data.next?.[d], 1)) progress.next[d] = data.next[d];
      if (isCount(data.solved?.[d], 0)) progress.solved[d] = data.solved[d];
      const best = data.bestTime?.[d];
      if (isCount(best, 1)) progress.bestTime[d] = best;
    }
    progress.current = validSavedGame(data.current);
  } catch {
    // повреждённое сохранение — начинаем с чистого листа
  }
  return progress;
}

export function saveProgress(storage: GameStorage, progress: SudokuProgress): Promise<void> {
  return storage.save(JSON.stringify(progress));
}

function validSavedGame(game: unknown): SavedGame | null {
  if (!game || typeof game !== 'object') return null;
  const g = game as Partial<SavedGame>;
  const ok =
    DIFFICULTIES.includes(g.difficulty as Difficulty) &&
    isCount(g.number, 1) &&
    isCount(g.time, 0) &&
    isCount(g.hints, 0) &&
    typeof g.values === 'string' &&
    decodeValues(g.values) !== null &&
    typeof g.notes === 'string' &&
    decodeNotes(g.notes) !== null;
  return ok ? (g as SavedGame) : null;
}

export const encodeValues = (values: readonly number[]) => values.join('');

export function decodeValues(text: string): number[] | null {
  return /^[0-9]{81}$/.test(text) ? Array.from(text, Number) : null;
}

export const encodeNotes = (notes: readonly number[]) => notes.map((n) => n.toString(36).padStart(2, '0')).join('');

export function decodeNotes(text: string): number[] | null {
  if (!/^[0-9a-z]{162}$/.test(text)) return null;
  return Array.from({ length: CELLS }, (_, i) => parseInt(text.slice(i * 2, i * 2 + 2), 36) & 0b11_1111_1110);
}
