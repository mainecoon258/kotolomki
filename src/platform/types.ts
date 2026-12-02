/**
 * Всё, что зависит от того, ГДЕ запущена игра (обычный браузер, Telegram, позже — Яндекс Игры
 * или приложение в магазине), спрятано за этим интерфейсом. Сама игра знает только о нём.
 */

export type HapticKind = 'tap' | 'success' | 'error';

/** shared — открылось окно «поделиться», copied — ссылка скопирована, failed — не вышло или отменили. */
export type ShareResult = 'shared' | 'copied' | 'failed';

/** Ярлык игры на главном экране телефона (есть только в Telegram). */
export type HomeScreenStatus = 'unsupported' | 'available' | 'added';

export interface PlayerInfo {
  id: string;
  name: string;
  languageCode?: string;
}

export interface Platform {
  readonly kind: 'browser' | 'telegram';
  /** Игрок, если площадка его знает (в Telegram — да, в браузере — нет). */
  player(): PlayerInfo | null;
  load(key: string): Promise<string | null>;
  save(key: string, value: string): Promise<void>;
  /** Вибрация-отклик на действие. */
  haptic(kind: HapticKind): void;
  /** Высота видимой области в пикселях. */
  viewportHeight(): number;
  onViewportChange(handler: () => void): void;
  /** Есть ли у площадки своя кнопка «Назад» (в Telegram — в шапке окна). */
  readonly hasNativeBack: boolean;
  /** Показать свою кнопку «Назад» с этим действием или скрыть её (null). */
  setBackHandler(handler: (() => void) | null): void;
  /** Поделиться текстом и ссылкой (в Telegram — выбор чата, в браузере — системное окно или копирование). */
  share(text: string, url: string): Promise<ShareResult>;
  homeScreenStatus(): Promise<HomeScreenStatus>;
  addToHomeScreen(): void;
  /** Игра загрузилась и готова к показу. */
  ready(): void;
}
