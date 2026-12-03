import type { GameStorage } from '../types';
import { LEVELS, replay, winner, type Level, type Player } from './logic';

/** Соперник: кот одного из уровней или друг рядом (вдвоём на одном телефоне). */
export type Opponent = Level | 'friend';
export const OPPONENTS: Opponent[] = [...LEVELS, 'friend'];

/** Недоигранная партия. Игрок против кота — всегда голубой кот (игрок 0). */
export interface SavedGame {
  opponent: Opponent;
  starter: Player;
  /** Ходы в записи encodeMove. */
  moves: string[];
}

export interface LevelStats {
  won: number;
  lost: number;
  /** Начал новую партию, не доиграв эту. */
  abandoned: number;
  /** Победы, в которых игрок не поставил ни одного забора. */
  noFences: number;
}

/** Победы голубого и рыжего котов (в игре вдвоём или в текущей серии). */
export interface Score {
  blue: number;
  red: number;
}

export interface CatRunProgress {
  version: 1;
  opponent: Opponent;
  stats: Record<Level, LevelStats>;
  friend: Score;
  /** Счёт с тех пор, как выбран этот соперник. */
  series: Score;
  /** Кто начинает следующую партию — по очереди. */
  nextStarter: Player;
  /** Секунд в игре. */
  playTime: number;
  current: SavedGame | null;
}

const LEVEL_KEYS: (keyof LevelStats)[] = ['won', 'lost', 'abandoned', 'noFences'];
const SCORE_KEYS: (keyof Score)[] = ['blue', 'red'];
const emptyLevel = (): LevelStats => ({ won: 0, lost: 0, abandoned: 0, noFences: 0 });

export function freshProgress(): CatRunProgress {
  return {
    version: 1,
    opponent: 'kitten',
    stats: Object.fromEntries(LEVELS.map((l) => [l, emptyLevel()])) as CatRunProgress['stats'],
    friend: { blue: 0, red: 0 },
    series: { blue: 0, red: 0 },
    nextStarter: 0,
    playTime: 0,
    current: null,
  };
}

/** Все партии против котов вместе. */
export function totalStats(progress: CatRunProgress): LevelStats {
  const total = emptyLevel();
  for (const l of LEVELS) for (const k of LEVEL_KEYS) total[k] += progress.stats[l][k];
  return total;
}

export const friendGames = (progress: CatRunProgress) => progress.friend.blue + progress.friend.red;

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

export async function loadProgress(storage: GameStorage): Promise<CatRunProgress> {
  try {
    return parseProgress(await storage.load());
  } catch {
    return freshProgress();
  }
}

/** Разобрать сохранение (его же читают достижения сборника). */
export function parseProgress(raw: string | null): CatRunProgress {
  const progress = freshProgress();
  try {
    if (!raw) return progress;
    const data = JSON.parse(raw) as Partial<CatRunProgress>;
    for (const l of LEVELS) {
      const saved = data.stats?.[l];
      for (const k of LEVEL_KEYS) if (isCount(saved?.[k])) progress.stats[l][k] = saved[k];
    }
    for (const k of SCORE_KEYS) {
      if (isCount(data.friend?.[k])) progress.friend[k] = data.friend[k];
      if (isCount(data.series?.[k])) progress.series[k] = data.series[k];
    }
    if (OPPONENTS.includes(data.opponent as Opponent)) progress.opponent = data.opponent as Opponent;
    if (data.nextStarter === 0 || data.nextStarter === 1) progress.nextStarter = data.nextStarter;
    if (isCount(data.playTime)) progress.playTime = data.playTime;
    progress.current = validSavedGame(data.current);
  } catch {
    // повреждённое сохранение — начинаем с чистого листа
  }
  return progress;
}

export function saveProgress(storage: GameStorage, progress: CatRunProgress): Promise<void> {
  return storage.save(JSON.stringify(progress));
}

/** Партия годится, только если все её ходы допустимы и она ещё не закончена. */
function validSavedGame(game: unknown): SavedGame | null {
  if (!game || typeof game !== 'object') return null;
  const g = game as Partial<SavedGame>;
  if (!OPPONENTS.includes(g.opponent as Opponent) || (g.starter !== 0 && g.starter !== 1)) return null;
  if (!Array.isArray(g.moves) || !g.moves.every((m) => typeof m === 'string')) return null;
  const state = replay(g.starter, g.moves);
  if (!state || winner(state) !== null) return null;
  return { opponent: g.opponent as Opponent, starter: g.starter, moves: g.moves.slice() };
}
