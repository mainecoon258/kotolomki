import type { HapticKind, HomeScreenStatus, Platform, PlayerInfo, ShareResult } from '../platform/types';
import type { Settings } from './settings';
import { playSound } from './sound';

/**
 * Обёртка над площадкой: игры, как и раньше, сообщают «касание / успех / ошибка» через haptic(),
 * а здесь по настройкам решается, вибрировать ли и звучать ли. Сами игры о настройках не знают.
 */
export class FeedbackPlatform implements Platform {
  readonly kind: Platform['kind'];
  readonly hasNativeBack: boolean;
  private readonly inner: Platform;
  private readonly settings: () => Settings;

  constructor(inner: Platform, settings: () => Settings) {
    this.inner = inner;
    this.settings = settings;
    this.kind = inner.kind;
    this.hasNativeBack = inner.hasNativeBack;
  }

  haptic(kind: HapticKind): void {
    const { vibration, sound } = this.settings();
    if (vibration) this.inner.haptic(kind);
    if (sound) playSound(kind);
  }

  player(): PlayerInfo | null {
    return this.inner.player();
  }
  load(key: string): Promise<string | null> {
    return this.inner.load(key);
  }
  save(key: string, value: string): Promise<void> {
    return this.inner.save(key, value);
  }
  viewportHeight(): number {
    return this.inner.viewportHeight();
  }
  onViewportChange(handler: () => void): void {
    this.inner.onViewportChange(handler);
  }
  setBackHandler(handler: (() => void) | null): void {
    this.inner.setBackHandler(handler);
  }
  share(text: string, url: string): Promise<ShareResult> {
    return this.inner.share(text, url);
  }
  homeScreenStatus(): Promise<HomeScreenStatus> {
    return this.inner.homeScreenStatus();
  }
  addToHomeScreen(): void {
    this.inner.addToHomeScreen();
  }
  ready(): void {
    this.inner.ready();
  }
}
