import type { GameStorage } from '../types';
import { DIFFICULTIES, SUPPORTED_GENERATORS, type Difficulty } from './generator';
import { CELLS, VARIANTS, type Variant } from './grid';

/**
 * Способ ввода:
 * cell  — выбрал клетку, потом нажал цифру;
 * digit — выбрал цифру, потом касаешься клеток, и она встаёт в каждую.
 */
export const INPUT_MODES = ['cell', 'digit'] as const;
export type InputMode = (typeof INPUT_MODES)[number];

/**
 * Проверка ошибок:
 * off   — как на бумаге, подсвечиваются только повторы в строке/столбце/квадрате;
 * show  — неверная цифра сразу краснеет;
 * limit — неверная цифра краснеет, третья ошибка — проигрыш.
 */
export const MISTAKE_MODES = ['off', 'show', 'limit'] as const;
export type MistakeMode = (typeof MISTAKE_MODES)[number];

/** Незаконченная партия — чтобы продолжить с того же места. Задачу заново создаём по номеру. */
export interface SavedGame {
  /** Версия генератора: с другой версией по этому номеру получится другая задача. */
  gen: number;
  difficulty: Difficulty;
  number: number;
  /** 81 символ: цифры на поле, 0 — пусто. */
  values: string;
  /** 162 символа: заметки, по 2 символа (36-ричная запись маски) на клетку. */
  notes: string;
  time: number;
  hints: number;
  mode: MistakeMode;
  mistakes: number;
  /** Вариант поля; в старых сохранениях его нет — значит, классика. */
  variant?: Variant;
}

/** Статистика одной сложности. Время — в секундах. */
export interface DifficultyStats {
  /** Начато партий (включая повторные попытки после проигрыша). */
  started: number;
  solved: number;
  /** Проиграно в режиме «3 ошибки». */
  lost: number;
  /** Брошено: начал новую, не доиграв текущую (пустые партии без единого хода не в счёт). */
  abandoned: number;
  /** Суммарное время решённых партий — для среднего. */
  solveTime: number;
  /** Всё время за игрой, включая недоигранные партии. */
  playTime: number;
  mistakes: number;
  hints: number;
  /** Решено без единой подсказки. */
  clean: number;
  /** Суммарное время партий без подсказок — для среднего (как и рекорд, только без подсказок). */
  cleanTime: number;
}

const STAT_KEYS: (keyof DifficultyStats)[] = [
  'started',
  'solved',
  'lost',
  'abandoned',
  'solveTime',
  'playTime',
  'mistakes',
  'hints',
  'clean',
  'cleanTime',
];

/** Среднее время решения без подсказок или null, если таких партий нет. */
export function averageTime(s: DifficultyStats): number | null {
  return s.clean ? Math.round(s.cleanTime / s.clean) : null;
}

/**
 * Раньше время партий без подсказок отдельно не копилось. Восстанавливаем его:
 * точно — когда все партии без подсказок или такая партия одна (её время и есть рекорд),
 * иначе — по среднему за все партии, но не быстрее рекорда.
 */
function estimateCleanTime(s: DifficultyStats, best: number | undefined): number {
  if (!s.clean) return 0;
  if (s.clean === s.solved) return s.solveTime;
  if (s.clean === 1 && best !== undefined) return best;
  return Math.max(Math.round((s.solveTime / s.solved) * s.clean), (best ?? 0) * s.clean);
}

export interface SudokuProgress {
  version: 2;
  /** Номер следующей задачи для каждой сложности. */
  next: Record<Difficulty, number>;
  stats: Record<Difficulty, DifficultyStats>;
  /** Победы подряд (сбрасывается проигрышем или брошенной партией). */
  streak: { current: number; best: number };
  /** Лучшее время в секундах (только без подсказок). */
  bestTime: Partial<Record<Difficulty, number>>;
  current: SavedGame | null;
  settings: { mistakeMode: MistakeMode; variant: Variant; inputMode: InputMode };
}

export function emptyStats(): DifficultyStats {
  return Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as unknown as DifficultyStats;
}

/** Сумма по всем сложностям. */
export function totalStats(progress: SudokuProgress): DifficultyStats {
  const total = emptyStats();
  for (const d of DIFFICULTIES) for (const k of STAT_KEYS) total[k] += progress.stats[d][k];
  return total;
}

export function freshProgress(): SudokuProgress {
  return {
    version: 2,
    next: Object.fromEntries(DIFFICULTIES.map((d) => [d, 1])) as Record<Difficulty, number>,
    stats: Object.fromEntries(DIFFICULTIES.map((d) => [d, emptyStats()])) as Record<Difficulty, DifficultyStats>,
    streak: { current: 0, best: 0 },
    bestTime: {},
    current: null,
    settings: { mistakeMode: 'show', variant: 'classic', inputMode: 'cell' },
  };
}

const isCount = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;

export async function loadProgress(storage: GameStorage): Promise<SudokuProgress> {
  try {
    return parseProgress(await storage.load());
  } catch {
    return freshProgress();
  }
}

/** Разобрать сохранение (его же читают достижения сборника). */
export function parseProgress(raw: string | null): SudokuProgress {
  const progress = freshProgress();
  try {
    if (!raw) return progress;
    const data = JSON.parse(raw) as Partial<Omit<SudokuProgress, 'version'>> & {
      version?: number;
      /** Ранние версии хранили только число решённых. */
      solved?: Partial<Record<Difficulty, number>>;
    };
    for (const d of DIFFICULTIES) {
      if (isCount(data.next?.[d], 1)) progress.next[d] = data.next[d];
      const stats = progress.stats[d];
      const saved = data.stats?.[d];
      for (const k of STAT_KEYS) if (isCount(saved?.[k], 0)) stats[k] = saved[k];
      if (!saved && isCount(data.solved?.[d], 0)) stats.solved = data.solved[d];
      // До появления статистики начатые партии не считались — «начато» не может быть меньше итогов
      stats.started = Math.max(stats.started, stats.solved + stats.lost + stats.abandoned);
    }
    if (isCount(data.streak?.current, 0)) progress.streak.current = data.streak.current;
    if (isCount(data.streak?.best, 0)) progress.streak.best = Math.max(data.streak.best, progress.streak.current);
    // В первой версии сложность считалась по-другому — старые рекорды и партию не переносим
    if (data.version === 2) {
      for (const d of DIFFICULTIES) {
        const best = data.bestTime?.[d];
        if (isCount(best, 0)) progress.bestTime[d] = best;
      }
      progress.current = validSavedGame(data.current);
      const mode = data.settings?.mistakeMode;
      if (MISTAKE_MODES.includes(mode as MistakeMode)) progress.settings.mistakeMode = mode as MistakeMode;
      const variant = data.settings?.variant;
      if (VARIANTS.includes(variant as Variant)) progress.settings.variant = variant as Variant;
      const input = data.settings?.inputMode;
      if (INPUT_MODES.includes(input as InputMode)) progress.settings.inputMode = input as InputMode;
    }
    for (const d of DIFFICULTIES) {
      const stats = progress.stats[d];
      if (!isCount(data.stats?.[d]?.cleanTime, 0)) stats.cleanTime = estimateCleanTime(stats, progress.bestTime[d]);
    }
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
    SUPPORTED_GENERATORS.includes(g.gen as number) &&
    (g.variant === undefined || VARIANTS.includes(g.variant)) &&
    DIFFICULTIES.includes(g.difficulty as Difficulty) &&
    isCount(g.number, 1) &&
    isCount(g.time, 0) &&
    isCount(g.hints, 0) &&
    isCount(g.mistakes, 0) &&
    MISTAKE_MODES.includes(g.mode as MistakeMode) &&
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
