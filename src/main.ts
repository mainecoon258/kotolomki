import './style.css';
import { GAMES } from './games/registry';
import type { GameInfo, GameInstance } from './games/types';
import { createPlatform } from './platform';
import { renderMenu } from './shell/menu';
import { gameStorage } from './shell/storage';

async function main(): Promise<void> {
  const platform = await createPlatform();

  // Высоту экрана берём у площадки: в Telegram она меньше окна браузера
  const applyHeight = () =>
    document.documentElement.style.setProperty('--app-height', `${platform.viewportHeight()}px`);
  applyHeight();
  platform.onViewportChange(applyHeight);

  const found = document.getElementById('app');
  if (!found) throw new Error('Нет элемента #app');
  const root: HTMLElement = found;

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
    });
  }

  function openGame(game: GameInfo): void {
    closeCurrent();
    platform.haptic('tap');
    platform.setBackHandler(showMenu);
    current = game.mount(root, { platform, storage: gameStorage(platform, game.id), exit: showMenu });
  }

  showMenu();
  platform.ready();
}

main().catch((err) => {
  console.error(err);
  document.body.textContent = 'Не удалось запустить игру. Обнови страницу.';
});
