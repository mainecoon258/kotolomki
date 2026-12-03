import type { GameStorage } from '../types';
import { LEVELS, O, SIZES, X, outcome, replay, type Level, type Mark, type Size } from './logic';

/** Соперник: кот одного из уровней или друг рядом (вдвоём на одном телефоне). */
export type Opponent = Level | 'friend';
export const OPPONENTS: Opponent[] = [...LEVELS, 'friend'];

/** Недоигранная партия. Игрок против кота — всегда крестики; первым ходит starter. */
export interface SavedGame {
  size: Size;
  opponent: Opponent;
  starter: Mark;
  /** Клетки в порядке ходов. */
  moves: number[];
}

/** Итоги против кота одного уровня на одном поле. */
export interface LevelStats {
  won: number;
  drawn: number;
  lost: number;
  /** Начал новую партию, не доиграв эту. */
  abandoned: number;
}

/** Партии вдвоём: победы крестиков, ноликов и ничьи. */
export interface FriendStats {
  x: number;
  o: number;
  drawn: number;
}

export interface TicTacToeProgress {
  version: 1;
  /** Последний выбор — с него начинаем в следующий раз. */
  size: Size;
  opponent: Opponent;
  stats: Record<Size, Record<Level, LevelStats>>;
  friend: Record<Size, FriendStats>;
  /** Счёт с тех пор, как выбран этот соперник и поле. */
  series: FriendStats;
  /** Кто начинает следующую партию — по очереди. */
  nextStarter: Mark;
  /** Секунд в игре. */
  playTime: number;
  current: SavedGame | null;
}

const LEVEL_KEYS: (keyof LevelStats)[] = ['won', 'drawn', 'lost', 'abandoned'];
const FRIEND_KEYS: (keyof FriendStats)[] = ['x', 'o', 'drawn'];

const emptyLevel = (): LevelStats => ({ won: 0, drawn: 0, lost: 0, abandoned: 0 });
const emptyFriend = (): FriendStats => ({ x: 0, o: 0, drawn: 0 });

export function freshProgress(): TicTacToeProgress {
  return {
    version: 1,
    size: 'small',
    opponent: 'kitten',
    stats: Object.fromEntries(
      SIZES.map((s) => [s, Object.fromEntries(LEVELS.map((l) => [l, emptyLevel()]))]),
    ) as TicTacToeProgress['stats'],
    friend: Object.fromEntries(SIZES.map((s) => [s, emptyFriend()])) as TicTacToeProgress['friend'],
    series: emptyFriend(),
    nextStarter: X,
    playTime: 0,
    current: null,
  };
}

/** Все партии против котов вместе. */
export function totalStats(progress: TicTacToeProgress): LevelStats {
  const total = emptyLevel();
  for (const s of SIZES) for (const l of LEVELS) for (const k of LEVEL_KEYS) total[k] += progress.stats[s][l][k];
  return total;
}

export const wonOn = (progress: TicTacToeProgress, size: Size) =>
  LEVELS.reduce((sum, l) => sum + progress.stats[size][l].won, 0);

export const friendGames = (progress: TicTacToeProgress) =>
  SIZES.reduce((sum, s) => sum + progress.friend[s].x + progress.friend[s].o + progress.friend[s].drawn, 0);

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isMark = (v: unknown): v is Mark => v === X || v === O;

export async function loadProgress(storage: GameStorage): Promise<TicTacToeProgress> {
  try {
    return parseProgress(await storage.load());
  } catch {
    return freshProgress();
  }
}

/** Разобрать сохранение (его же читают достижения сборника). */
export function parseProgress(raw: string | null): TicTacToeProgress {
  const progress = freshProgress();
  try {
    if (!raw) return progress;
    const data = JSON.parse(raw) as Partial<TicTacToeProgress>;
    for (const s of SIZES) {
      for (const l of LEVELS) {
        const saved = data.stats?.[s]?.[l];
        for (const k of LEVEL_KEYS) if (isCount(saved?.[k])) progress.stats[s][l][k] = saved[k];
      }
      const friend = data.friend?.[s];
      for (const k of FRIEND_KEYS) if (isCount(friend?.[k])) progress.friend[s][k] = friend[k];
    }
    for (const k of FRIEND_KEYS) if (isCount(data.series?.[k])) progress.series[k] = data.series[k];
    if (SIZES.includes(data.size as Size)) progress.size = data.size as Size;
    if (OPPONENTS.includes(data.opponent as Opponent)) progress.opponent = data.opponent as Opponent;
    if (isMark(data.nextStarter)) progress.nextStarter = data.nextStarter;
    if (isCount(data.playTime)) progress.playTime = data.playTime;
    progress.current = validSavedGame(data.current);
  } catch {
    // повреждённое сохранение — начинаем с чистого листа
  }
  return progress;
}

export function saveProgress(storage: GameStorage, progress: TicTacToeProgress): Promise<void> {
  return storage.save(JSON.stringify(progress));
}

/** Партия годится, только если её ходы можно повторить и она ещё не закончена. */
function validSavedGame(game: unknown): SavedGame | null {
  if (!game || typeof game !== 'object') return null;
  const g = game as Partial<SavedGame>;
  if (!SIZES.includes(g.size as Size) || !OPPONENTS.includes(g.opponent as Opponent) || !isMark(g.starter)) return null;
  if (!Array.isArray(g.moves)) return null;
  const board = replay(g.size as Size, g.starter, g.moves);
  if (!board || outcome(board, g.size as Size)) return null;
  return { size: g.size as Size, opponent: g.opponent as Opponent, starter: g.starter, moves: g.moves.slice() };
}
