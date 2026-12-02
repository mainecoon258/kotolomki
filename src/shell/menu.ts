import type { GameInfo, GameStorage } from '../games/types';
import type { PlayerInfo } from '../platform/types';
import { ref } from './dom';
import { LOGO_SVG } from './logo';

export const COLLECTION_TITLE = 'Котоломки';

interface MenuOptions {
  games: GameInfo[];
  player: PlayerInfo | null;
  storageFor(gameId: string): GameStorage;
  onOpen(game: GameInfo): void;
}

/** Главный экран сборника: логотип и карточки головоломок. */
export function renderMenu(root: HTMLElement, opts: MenuOptions): void {
  root.innerHTML = `
    <div class="screen menu-screen">
      <header class="menu-header">
        ${LOGO_SVG}
        <h1 class="brand-title">${COLLECTION_TITLE}</h1>
        <p class="menu-greeting" data-ref="greeting">Головоломки для тренировки мозга</p>
      </header>
      <ul class="game-list" data-ref="list"></ul>
    </div>`;

  if (opts.player) {
    ref(root, 'greeting').textContent = `Привет, ${opts.player.name}! Выбирай головоломку`;
  }

  const list = ref(root, 'list');
  for (const game of opts.games) {
    const item = document.createElement('li');
    item.innerHTML = `
      <button type="button" class="game-card">
        <span class="game-icon" data-ref="icon"></span>
        <span class="game-text">
          <span class="game-name" data-ref="name"></span>
          <span class="game-tagline" data-ref="tagline"></span>
        </span>
        <span class="game-progress" data-ref="progress"></span>
      </button>`;
    ref(item, 'icon').textContent = game.icon;
    ref(item, 'name').textContent = game.title;
    ref(item, 'tagline').textContent = game.tagline;
    ref(item, 'progress').hidden = true;
    item.querySelector('button')?.addEventListener('click', () => opts.onOpen(game));
    list.append(item);

    // Прогресс подгружается отдельно — в Telegram он идёт из облака и может прийти не сразу
    game
      .progressLabel(opts.storageFor(game.id))
      .then((label) => {
        if (!label) return;
        const progress = ref(item, 'progress');
        progress.textContent = label;
        progress.hidden = false;
      })
      .catch(() => {});
  }

  const soon = document.createElement('li');
  soon.innerHTML = `
    <div class="game-card soon">
      <span class="game-icon">🧩</span>
      <span class="game-text">
        <span class="game-name">Скоро новые головоломки</span>
        <span class="game-tagline">Уже в работе</span>
      </span>
    </div>`;
  list.append(soon);
}
