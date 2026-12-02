import { BrowserPlatform } from './browser';
import { TelegramPlatform } from './telegram';
import type { Platform } from './types';

export type { Platform } from './types';

const TELEGRAM_SCRIPT = 'https://telegram.org/js/telegram-web-app.js';
const SCRIPT_TIMEOUT_MS = 5000;

/**
 * Определяет, где запущена игра, и возвращает нужную площадку.
 * Скрипт Telegram грузим только внутри Telegram — в обычном браузере игра от него не зависит.
 */
export async function createPlatform(): Promise<Platform> {
  if (launchedFromTelegram()) {
    try {
      await loadScript(TELEGRAM_SCRIPT, SCRIPT_TIMEOUT_MS);
      const wa = window.Telegram?.WebApp;
      if (wa && wa.platform !== 'unknown') return new TelegramPlatform(wa);
    } catch (err) {
      console.warn('Не удалось подключить Telegram, запускаемся как обычная браузерная игра', err);
    }
  }
  return new BrowserPlatform();
}

/** Telegram передаёт параметры запуска в адресе (#tgWebAppData=...) и запоминает их на время сессии. */
function launchedFromTelegram(): boolean {
  if (/tgWebApp(Data|Platform|Version)=/.test(location.hash + location.search)) return true;
  try {
    return sessionStorage.getItem('__telegram__initParams') !== null;
  } catch {
    return false;
  }
}

function loadScript(src: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    const timer = setTimeout(() => reject(new Error(`Таймаут загрузки ${src}`)), timeoutMs);
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      clearTimeout(timer);
      reject(new Error(`Ошибка загрузки ${src}`));
    };
    document.head.appendChild(script);
  });
}
