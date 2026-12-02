// Типы для той части Telegram Mini Apps API, которую использует игра.
// Полная документация: https://core.telegram.org/bots/webapps

export {};

declare global {
  interface TelegramWebAppUser {
    id: number;
    first_name: string;
    last_name?: string;
    username?: string;
    language_code?: string;
    photo_url?: string;
  }

  interface TelegramCloudStorage {
    getItem(key: string, callback: (error: string | null, value?: string) => void): void;
    setItem(key: string, value: string, callback?: (error: string | null, stored?: boolean) => void): void;
  }

  interface TelegramHapticFeedback {
    impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
    notificationOccurred(type: 'error' | 'success' | 'warning'): void;
    selectionChanged(): void;
  }

  interface TelegramBackButton {
    isVisible: boolean;
    show(): void;
    hide(): void;
    onClick(callback: () => void): void;
    offClick(callback: () => void): void;
  }

  interface TelegramWebApp {
    initData: string;
    initDataUnsafe: { user?: TelegramWebAppUser; start_param?: string };
    version: string;
    platform: string;
    colorScheme: 'light' | 'dark';
    viewportHeight: number;
    viewportStableHeight: number;
    isExpanded: boolean;
    CloudStorage: TelegramCloudStorage;
    HapticFeedback: TelegramHapticFeedback;
    BackButton: TelegramBackButton;
    isVersionAtLeast(version: string): boolean;
    ready(): void;
    expand(): void;
    close(): void;
    disableVerticalSwipes(): void;
    setHeaderColor(color: string): void;
    setBackgroundColor(color: string): void;
    setBottomBarColor(color: string): void;
    openTelegramLink(url: string): void;
    addToHomeScreen(): void;
    checkHomeScreenStatus(callback: (status: 'unsupported' | 'unknown' | 'added' | 'missed') => void): void;
    onEvent(event: 'viewportChanged', handler: () => void): void;
    offEvent(event: 'viewportChanged', handler: () => void): void;
  }

  interface Window {
    Telegram?: { WebApp: TelegramWebApp };
  }
}
