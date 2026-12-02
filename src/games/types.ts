import type { Platform } from '../platform';

/**
 * Как подключить к сборнику новую головоломку (например, судоку):
 * 1. Создать папку src/games/<id>/ и в ней index.ts, который экспортирует объект GameInfo.
 * 2. Добавить его в список в src/games/registry.ts.
 * Меню, сохранения, кнопка «Назад» и запуск в Telegram заработают сами.
 */

/** Сохранения одной игры — у каждой своя ячейка, игры друг другу не мешают. */
export interface GameStorage {
  load(): Promise<string | null>;
  save(value: string): Promise<void>;
}

export interface GameContext {
  platform: Platform;
  storage: GameStorage;
  /** Вернуться в меню сборника. */
  exit(): void;
  /** Поделиться результатом: ссылку на сборник оболочка добавит сама. */
  share(text: string): void;
  /** Видел ли игрок обучение этой игры (показываем его автоматически только один раз). */
  tutorialSeen(): Promise<boolean>;
  markTutorialSeen(): void;
}

export interface GameInstance {
  /** Убрать игру с экрана и остановить её анимации. */
  destroy(): void;
}

export interface GameInfo {
  /** Латиница, цифры, «_» и «-»: используется в ключе сохранений. */
  id: string;
  title: string;
  /** Одна строка о сути игры для карточки в меню. */
  tagline: string;
  icon: string;
  /** Короткая подпись о прогрессе для карточки в меню, например «Уровень 5». */
  progressLabel(storage: GameStorage): Promise<string | null>;
  /** Нарисовать игру внутри root. */
  mount(root: HTMLElement, ctx: GameContext): GameInstance;
}
