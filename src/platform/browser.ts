import { copyText } from './clipboard';
import { localGet, localSet } from './local-storage';
import type { HapticKind, HomeScreenStatus, Platform, PlayerInfo, ShareResult } from './types';

/** Обычный браузер: прогресс хранится в самом браузере, аккаунта нет. */
export class BrowserPlatform implements Platform {
  readonly kind = 'browser';
  readonly hasNativeBack = false;

  player(): PlayerInfo | null {
    return null;
  }

  async load(key: string): Promise<string | null> {
    return localGet(key);
  }

  async save(key: string, value: string): Promise<void> {
    localSet(key, value);
  }

  haptic(kind: HapticKind): void {
    // Работает на Android; iPhone вибрацию из браузера не поддерживает
    if (typeof navigator.vibrate !== 'function') return;
    // До первого касания экрана браузер всё равно запрещает вибрацию
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try {
      navigator.vibrate(kind === 'tap' ? 8 : kind === 'success' ? [15, 60, 25] : 40);
    } catch {
      // некоторые браузеры бросают ошибку, если вибрация запрещена
    }
  }

  viewportHeight(): number {
    return window.innerHeight;
  }

  onViewportChange(handler: () => void): void {
    window.addEventListener('resize', handler);
  }

  setBackHandler(_handler: (() => void) | null): void {
    // В браузере кнопка «Назад» нарисована в самой игре
  }

  async share(text: string, url: string): Promise<ShareResult> {
    // На телефоне — системное окно «Поделиться», на компьютере обычно его нет — копируем
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text, url });
        return 'shared';
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return 'failed';
      }
    }
    return copyText(`${text}\n${url}`);
  }

  async homeScreenStatus(): Promise<HomeScreenStatus> {
    return 'unsupported';
  }

  addToHomeScreen(): void {}

  ready(): void {}
}
