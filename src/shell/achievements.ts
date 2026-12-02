import { ACHIEVEMENTS, readGameData, type Achievement } from '../achievements';
import type { Platform } from '../platform';
import { storageKey } from './storage';

const KEY = 'achievements_v1';

export interface AchievementView {
  def: Achievement;
  /** Сколько сделано (не больше цели). */
  current: number;
  unlocked: boolean;
}

/**
 * Следит за сохранениями игр и открывает достижения. Что уже открыто, хранится отдельно:
 * достижение остаётся открытым, даже если прогресс игры потом сбросится.
 */
export class AchievementTracker {
  private readonly platform: Platform;
  private readonly onUnlock: (achievement: Achievement) => void;
  private readonly raws: Record<string, string | null> = {};
  private readonly unlocked: Record<string, number> = {};
  private readonly ready: Promise<void>;

  constructor(platform: Platform, gameIds: string[], onUnlock: (achievement: Achievement) => void) {
    this.platform = platform;
    this.onUnlock = onUnlock;
    this.ready = this.init(gameIds);
  }

  private async init(gameIds: string[]): Promise<void> {
    try {
      const raw = await this.platform.load(KEY);
      const data: unknown = raw ? JSON.parse(raw) : {};
      if (data && typeof data === 'object') {
        for (const [id, time] of Object.entries(data)) if (typeof time === 'number') this.unlocked[id] = time;
      }
    } catch {
      // повреждённый список — заполнится заново по прогрессу игр
    }
    await Promise.all(
      gameIds.map(async (id) => {
        this.raws[id] = await this.platform.load(storageKey(id)).catch(() => null);
      }),
    );
    // То, что уже заработано раньше, открываем тихо — без баннеров при запуске
    this.evaluate(false);
  }

  /** Игра сохранила прогресс — проверить, не открылось ли что-то новое. */
  async update(gameId: string, raw: string): Promise<void> {
    await this.ready;
    this.raws[gameId] = raw;
    this.evaluate(true);
  }

  async views(): Promise<AchievementView[]> {
    await this.ready;
    const data = readGameData(this.raws);
    return ACHIEVEMENTS.map((def) => ({
      def,
      current: Math.min(def.current(data), def.target),
      unlocked: def.id in this.unlocked,
    }));
  }

  private evaluate(notify: boolean): void {
    const data = readGameData(this.raws);
    const fresh = ACHIEVEMENTS.filter((def) => !(def.id in this.unlocked) && def.current(data) >= def.target);
    if (!fresh.length) return;
    for (const def of fresh) this.unlocked[def.id] = Date.now();
    void this.platform.save(KEY, JSON.stringify(this.unlocked)).catch(() => {});
    if (notify) fresh.forEach((def) => this.onUnlock(def));
  }
}
