import { copyText } from './clipboard';
import { localGet, localSet } from './local-storage';
import type { HapticKind, HomeScreenStatus, Platform, PlayerInfo, ShareResult } from './types';

const BG_COLOR = '#0b1020';
const CLOUD_TIMEOUT_MS = 3000;

/**
 * Игра открыта внутри Telegram как Mini App.
 * Даёт: имя игрока, облачные сохранения (видны на всех устройствах игрока), вибрацию.
 */
export class TelegramPlatform implements Platform {
  readonly kind = 'telegram';
  readonly hasNativeBack: boolean;
  private readonly wa: TelegramWebApp;
  private readonly hasCloud: boolean;
  private backHandler: (() => void) | null = null;

  constructor(wa: TelegramWebApp) {
    this.wa = wa;
    this.hasCloud = wa.isVersionAtLeast('6.9');
    this.hasNativeBack = wa.isVersionAtLeast('6.1');

    wa.expand();
    // Иначе свайп вниз по полю закрывает игру
    if (wa.isVersionAtLeast('7.7')) wa.disableVerticalSwipes();
    if (wa.isVersionAtLeast('6.1')) wa.setBackgroundColor(BG_COLOR);
    if (wa.isVersionAtLeast('6.9')) wa.setHeaderColor(BG_COLOR);
    if (wa.isVersionAtLeast('7.10')) wa.setBottomBarColor(BG_COLOR);
  }

  // ВАЖНО: эти данные можно подделать. Для рейтингов и покупок их нужно проверять
  // на своём сервере по подписи initData (см. README).
  player(): PlayerInfo | null {
    const user = this.wa.initDataUnsafe?.user;
    if (!user) return null;
    return { id: String(user.id), name: user.first_name, languageCode: user.language_code };
  }

  load(key: string): Promise<string | null> {
    const local = localGet(key);
    if (!this.hasCloud) return Promise.resolve(local);

    return new Promise((resolve) => {
      let settled = false;
      const finish = (value: string | null) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      // Не ждём облако бесконечно — при плохой сети берём локальную копию
      setTimeout(() => finish(local), CLOUD_TIMEOUT_MS);
      try {
        this.wa.CloudStorage.getItem(key, (error, value) => finish(!error && value ? value : local));
      } catch {
        finish(local);
      }
    });
  }

  save(key: string, value: string): Promise<void> {
    localSet(key, value);
    if (!this.hasCloud) return Promise.resolve();

    return new Promise((resolve) => {
      setTimeout(resolve, CLOUD_TIMEOUT_MS);
      try {
        this.wa.CloudStorage.setItem(key, value, () => resolve());
      } catch {
        resolve();
      }
    });
  }

  haptic(kind: HapticKind): void {
    if (!this.wa.isVersionAtLeast('6.1')) return;
    if (kind === 'tap') this.wa.HapticFeedback.impactOccurred('light');
    else this.wa.HapticFeedback.notificationOccurred(kind);
  }

  viewportHeight(): number {
    return this.wa.viewportStableHeight || window.innerHeight;
  }

  onViewportChange(handler: () => void): void {
    this.wa.onEvent('viewportChanged', handler);
  }

  setBackHandler(handler: (() => void) | null): void {
    if (!this.hasNativeBack) return;
    const button = this.wa.BackButton;
    if (this.backHandler) button.offClick(this.backHandler);
    this.backHandler = handler;
    if (handler) {
      button.onClick(handler);
      button.show();
    } else {
      button.hide();
    }
  }

  async share(text: string, url: string): Promise<ShareResult> {
    // Окно Telegram «Переслать»: игрок выбирает чат, текст и ссылка уже подставлены
    if (this.wa.isVersionAtLeast('6.1')) {
      this.wa.openTelegramLink(
        `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
      );
      return 'shared';
    }
    return copyText(`${text}\n${url}`);
  }

  homeScreenStatus(): Promise<HomeScreenStatus> {
    if (!this.wa.isVersionAtLeast('8.0')) return Promise.resolve('unsupported');
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve('unsupported'), 2000);
      try {
        this.wa.checkHomeScreenStatus((status) => {
          clearTimeout(timer);
          resolve(status === 'added' ? 'added' : status === 'unsupported' ? 'unsupported' : 'available');
        });
      } catch {
        clearTimeout(timer);
        resolve('unsupported');
      }
    });
  }

  addToHomeScreen(): void {
    if (this.wa.isVersionAtLeast('8.0')) this.wa.addToHomeScreen();
  }

  ready(): void {
    this.wa.ready();
  }
}
