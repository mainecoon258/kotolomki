import './style.css';
import { TELEGRAM_APP_LINK } from './config';
import { GAMES } from './games/registry';
import type { GameInfo, GameInstance } from './games/types';
import { createPlatform } from './platform';
import { AchievementTracker } from './shell/achievements';
import { announceAchievement } from './shell/banner';
import { FeedbackPlatform } from './shell/feedback';
import { renderMenu } from './shell/menu';
import { loadSettings, saveSettings, type Settings } from './shell/settings';
import { gameStorage } from './shell/storage';
import { showToast } from './shell/toast';

async function main(): Promise<void> {
  const base = await createPlatform();
  // Настройки грузим параллельно — меню не ждёт облака Telegram
  let settings: Settings = { sound: true, vibration: true };
  void loadSettings(base).then((loaded) => (settings = loaded));
  const platform = new FeedbackPlatform(base, () => settings);

  // Высоту экрана берём у площадки: в Telegram она меньше окна браузера
  const applyHeight = () =>
    document.documentElement.style.setProperty('--app-height', `${platform.viewportHeight()}px`);
  applyHeight();
  platform.onViewportChange(applyHeight);

  const found = document.getElementById('app');
  if (!found) throw new Error('Нет элемента #app');
  const root: HTMLElement = found;

  // Делимся ссылкой на бота, а если её ещё нет — адресом сайта (без параметров запуска Telegram)
  const shareUrl = TELEGRAM_APP_LINK || `${location.origin}${location.pathname}`;
  async function share(text: string): Promise<void> {
    const result = await platform.share(text, shareUrl);
    if (result === 'copied') showToast('Текст и ссылка скопированы — вставь их в чат');
  }

  // Какие обучения игрок уже прошёл — общий список на весь сборник
  const TUTORIALS_KEY = 'tutorials_v1';
  const tutorials: Promise<Set<string>> = base
    .load(TUTORIALS_KEY)
    .then((raw) => {
      const ids: unknown = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []);
    })
    .catch(() => new Set<string>());

  // Достижения пересчитываются после каждого сохранения прогресса любой игры
  const achievements = new AchievementTracker(
    base,
    GAMES.map((g) => g.id),
    (achievement) => announceAchievement(achievement),
  );

  let current: GameInstance | null = null;

  function closeCurrent(): void {
    current?.destroy();
    current = null;
  }

  function showMenu(): void {
    closeCurrent();
    platform.setBackHandler(null);
    renderMenu(root, {
      games: GAMES,
      player: platform.player(),
      storageFor: (id) => gameStorage(platform, id),
      onOpen: openGame,
      settings: () => settings,
      onSettingsChange: (next) => {
        settings = next;
        void saveSettings(base, next);
      },
      homeScreen: { status: () => platform.homeScreenStatus(), add: () => platform.addToHomeScreen() },
      achievements: () => achievements.views(),
    });
  }

  function openGame(game: GameInfo): void {
    closeCurrent();
    platform.haptic('tap');
    platform.setBackHandler(showMenu);
    current = game.mount(root, {
      platform,
      storage: gameStorage(platform, game.id, (value) => void achievements.update(game.id, value)),
      exit: showMenu,
      share: (text) => void share(text),
      tutorialSeen: async () => (await tutorials).has(game.id),
      markTutorialSeen: () =>
        void tutorials.then((seen) => {
          seen.add(game.id);
          return base.save(TUTORIALS_KEY, JSON.stringify([...seen]));
        }),
    });
  }

  showMenu();
  platform.ready();
}

main().catch((err) => {
  console.error(err);
  document.body.textContent = 'Не удалось запустить игру. Обнови страницу.';
});
