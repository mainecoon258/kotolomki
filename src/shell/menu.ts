import { GROUP_TITLES, type AchievementGroup } from '../achievements';
import type { GameInfo, GameStorage } from '../games/types';
import type { HomeScreenStatus, PlayerInfo } from '../platform/types';
import type { AchievementView } from './achievements';
import { ref } from './dom';
import { ICONS } from './icons';
import { LOGO_SVG } from './logo';
import type { Settings } from './settings';
import { playSound } from './sound';

export const COLLECTION_TITLE = 'Котоломки';

interface MenuOptions {
  games: GameInfo[];
  player: PlayerInfo | null;
  storageFor(gameId: string): GameStorage;
  onOpen(game: GameInfo): void;
  settings(): Settings;
  onSettingsChange(settings: Settings): void;
  homeScreen: { status(): Promise<HomeScreenStatus>; add(): void };
  achievements(): Promise<AchievementView[]>;
}

/** Главный экран сборника: логотип, карточки головоломок и настройки. */
export function renderMenu(root: HTMLElement, opts: MenuOptions): void {
  root.innerHTML = `
    <div class="screen menu-screen">
      <header class="menu-header">
        <button type="button" class="icon-btn menu-trophy" data-ref="achievementsOpen" aria-label="Достижения">${ICONS.trophy}</button>
        <button type="button" class="icon-btn menu-settings" data-ref="settingsOpen" aria-label="Настройки">${ICONS.gear}</button>
        ${LOGO_SVG}
        <h1 class="brand-title">${COLLECTION_TITLE}</h1>
        <p class="menu-greeting" data-ref="greeting">Головоломки для тренировки мозга</p>
      </header>
      <ul class="game-list" data-ref="list"></ul>
    </div>

    <div class="overlay" data-ref="settings" hidden>
      <div class="card settings-card">
        <h2>Настройки</h2>
        <label class="toggle-row">
          <span>Звук</span>
          <input type="checkbox" class="switch" data-setting="sound" />
        </label>
        <label class="toggle-row">
          <span>Вибрация</span>
          <input type="checkbox" class="switch" data-setting="vibration" />
        </label>
        <button type="button" class="btn home-btn" data-ref="homeAdd" hidden>Добавить на главный экран</button>
        <p class="settings-note" data-ref="homeNote" hidden>Котоломки уже на главном экране</p>
        <button type="button" class="btn primary" data-ref="settingsClose">Готово</button>
      </div>
    </div>

    <div class="overlay" data-ref="achievements" hidden>
      <div class="card achievements-card">
        <h2>Достижения</h2>
        <p class="levels-summary" data-ref="achSummary"></p>
        <div data-ref="achList"></div>
        <button type="button" class="btn primary" data-ref="achClose">Закрыть</button>
      </div>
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
          <span class="game-progress" data-ref="progress"></span>
        </span>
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
        <span class="game-name">Скоро ещё головоломки</span>
        <span class="game-tagline">Уже в работе</span>
      </span>
    </div>`;
  list.append(soon);

  setupSettings(root, opts);
  setupAchievements(root, opts);
}

const GROUP_ORDER: AchievementGroup[] = ['iskra', 'sudoku', 'nonogram', 'sweeper', 'tictactoe', 'catrun', 'all'];

function achievementHtml({ def, current, unlocked }: AchievementView): string {
  const counter =
    !unlocked && def.target > 1
      ? `<span class="ach-bar"><span style="width: ${Math.round((current / def.target) * 100)}%"></span></span>
         <span class="ach-count">${current} / ${def.target}</span>`
      : '';
  return `<div class="ach${unlocked ? ' done' : ''}">
    <span class="ach-icon">${def.icon}</span>
    <span class="ach-text">
      <span class="ach-title">${def.title}</span>
      <span class="ach-desc">${def.description}</span>
      ${counter}
    </span>
    ${unlocked ? '<span class="ach-check" aria-label="Получено">✓</span>' : ''}
  </div>`;
}

function setupAchievements(root: HTMLElement, opts: MenuOptions): void {
  const overlay = ref(root, 'achievements');
  const close = () => {
    overlay.hidden = true;
  };
  ref(root, 'achievementsOpen').addEventListener('click', async () => {
    const views = await opts.achievements();
    const done = views.filter((v) => v.unlocked).length;
    ref(root, 'achSummary').textContent = `Получено ${done} из ${views.length}`;
    // Внутри группы: сначала полученные, потом ближайшие к получению
    ref(root, 'achList').innerHTML = GROUP_ORDER.map((group) => {
      const items = views
        .filter((v) => v.def.group === group)
        .sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || b.current / b.def.target - a.current / a.def.target);
      return `<section class="chapter">
        <div class="chapter-head"><span class="chapter-title">${GROUP_TITLES[group]}</span>
          <span class="chapter-range">${items.filter((v) => v.unlocked).length} из ${items.length}</span></div>
        ${items.map(achievementHtml).join('')}
      </section>`;
    }).join('');
    overlay.hidden = false;
  });
  ref(root, 'achClose').addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
}

function setupSettings(root: HTMLElement, opts: MenuOptions): void {
  const overlay = ref(root, 'settings');
  const switches = Array.from(overlay.querySelectorAll<HTMLInputElement>('[data-setting]'));
  const homeAdd = ref<HTMLButtonElement>(root, 'homeAdd');
  const homeNote = ref(root, 'homeNote');

  const showHomeStatus = (status: HomeScreenStatus) => {
    homeAdd.hidden = status !== 'available';
    homeNote.hidden = status !== 'added';
  };

  ref(root, 'settingsOpen').addEventListener('click', () => {
    const current = opts.settings();
    for (const input of switches) input.checked = current[input.dataset.setting as keyof Settings];
    overlay.hidden = false;
    void opts.homeScreen.status().then(showHomeStatus);
  });

  for (const input of switches) {
    input.addEventListener('change', () => {
      const next = { ...opts.settings(), [input.dataset.setting as keyof Settings]: input.checked };
      opts.onSettingsChange(next);
      // Сразу даём услышать, как звучит
      if (input.dataset.setting === 'sound' && input.checked) playSound('tap');
    });
  }

  homeAdd.addEventListener('click', () => {
    opts.homeScreen.add();
    // Telegram сам покажет окно подтверждения; статус обновим, когда игрок вернётся
    window.setTimeout(() => void opts.homeScreen.status().then(showHomeStatus), 1500);
  });

  const close = () => {
    overlay.hidden = true;
  };
  ref(root, 'settingsClose').addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
}
