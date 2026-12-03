import type { GameStorage } from '../types';
import { DIFFICULTIES, FIELD, GENERATOR_VERSION, type Difficulty } from './logic';

/** Недоигранное поле. Само поле не храним — оно заново получается из уровня, номера и первого касания. */
export interface SavedGame {
  gen: number;
  difficulty: Difficulty;
  number: number;
  /** Клетка первого касания. */
  first: number;
  /** По символу на клетку: «.» — закрыта, «o» — открыта, «f» — лапка. */
  cells: string;
  time: number;
  hints: number;
  /** Сколько раз наступил на огурец и вернул ход. */
  mistakes: number;
}

/** Статистика одной сложности. Время — в секундах. */
export interface DifficultyStats {
  /** Начато полей (поле начинается с первого касания). */
  started: number;
  solved: number;
  /** Наступил на огурец и начал новое поле. */
  lost: number;
  /** Ушёл к новому полю, не доиграв начатое. */
  abandoned: number;
  playTime: number;
  hints: number;
  mistakes: number;
  /** Расчищено без подсказок и без ошибок. */
  clean: number;
  /** Суммарное время чистых побед — для среднего. */
  cleanTime: number;
}

const STAT_KEYS: (keyof DifficultyStats)[] = [
  'started',
  'solved',
  'lost',
  'abandoned',
  'playTime',
  'hints',
  'mistakes',
  'clean',
  'cleanTime',
];

export interface SweeperProgress {
  version: 1;
  /** Номер следующего поля для каждой сложности. */
  next: Record<Difficulty, number>;
  stats: Record<Difficulty, DifficultyStats>;
  /** Победы подряд (сбрасывается проигрышем или брошенным полем). */
  streak: { current: number; best: number };
  /** Лучшее время (только чистые победы). */
  bestTime: Partial<Record<Difficulty, number>>;
  current: SavedGame | null;
  /** Последняя выбранная сложность — с неё начинаем в следующий раз. */
  difficulty: Difficulty;
}

export function emptyStats(): DifficultyStats {
  return Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as unknown as DifficultyStats;
}

export function totalStats(progress: SweeperProgress): DifficultyStats {
  const total = emptyStats();
  for (const d of DIFFICULTIES) for (const k of STAT_KEYS) total[k] += progress.stats[d][k];
  return total;
}

/** Среднее время чистой победы или null. */
export function averageTime(s: DifficultyStats): number | null {
  return s.clean ? Math.round(s.cleanTime / s.clean) : null;
}

export function freshProgress(): SweeperProgress {
  return {
    version: 1,
    next: Object.fromEntries(DIFFICULTIES.map((d) => [d, 1])) as Record<Difficulty, number>,
    stats: Object.fromEntries(DIFFICULTIES.map((d) => [d, emptyStats()])) as Record<Difficulty, DifficultyStats>,
    streak: { current: 0, best: 0 },
    bestTime: {},
    current: null,
    difficulty: 'beginner',
  };
}

const isCount = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;

export async function loadProgress(storage: GameStorage): Promise<SweeperProgress> {
  try {
    return parseProgress(await storage.load());
  } catch {
    return freshProgress();
  }
}

/** Разобрать сохранение (его же читают достижения сборника). */
export function parseProgress(raw: string | null): SweeperProgress {
  const progress = freshProgress();
  try {
    if (!raw) return progress;
    const data = JSON.parse(raw) as Partial<SweeperProgress>;
    for (const d of DIFFICULTIES) {
      if (isCount(data.next?.[d], 1)) progress.next[d] = data.next[d];
      const saved = data.stats?.[d];
      const stats = progress.stats[d];
      for (const k of STAT_KEYS) if (isCount(saved?.[k], 0)) stats[k] = saved[k];
      stats.started = Math.max(stats.started, stats.solved + stats.lost + stats.abandoned);
      const best = data.bestTime?.[d];
      if (isCount(best, 0)) progress.bestTime[d] = best;
    }
    if (isCount(data.streak?.current, 0)) progress.streak.current = data.streak.current;
    if (isCount(data.streak?.best, 0)) progress.streak.best = Math.max(data.streak.best, progress.streak.current);
    if (DIFFICULTIES.includes(data.difficulty as Difficulty)) progress.difficulty = data.difficulty as Difficulty;
    progress.current = validSavedGame(data.current);
  } catch {
    // повреждённое сохранение — начинаем с чистого листа
  }
  return progress;
}

export function saveProgress(storage: GameStorage, progress: SweeperProgress): Promise<void> {
  return storage.save(JSON.stringify(progress));
}

function validSavedGame(game: unknown): SavedGame | null {
  if (!game || typeof game !== 'object') return null;
  const g = game as Partial<SavedGame>;
  if (g.gen !== GENERATOR_VERSION || !DIFFICULTIES.includes(g.difficulty as Difficulty)) return null;
  const { w, h } = FIELD[g.difficulty as Difficulty];
  const ok =
    isCount(g.number, 1) &&
    isCount(g.first, 0) &&
    g.first < w * h &&
    isCount(g.time, 0) &&
    isCount(g.hints, 0) &&
    isCount(g.mistakes, 0) &&
    typeof g.cells === 'string' &&
    decodeCells(g.cells, w * h) !== null;
  return ok ? (g as SavedGame) : null;
}

export function encodeCells(opened: readonly boolean[], flags: readonly boolean[]): string {
  return opened.map((o, i) => (o ? 'o' : flags[i] ? 'f' : '.')).join('');
}

export function decodeCells(text: string, size: number): { opened: boolean[]; flags: boolean[] } | null {
  if (text.length !== size || !/^[.of]*$/.test(text)) return null;
  return { opened: Array.from(text, (ch) => ch === 'o'), flags: Array.from(text, (ch) => ch === 'f') };
}
