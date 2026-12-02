import { ref } from '../../shell/dom';
import type { GameContext, GameInfo, GameInstance } from '../types';
import { Board } from './board';
import { createLevel } from './levels';
import { loadProgress, saveProgress, type IskraProgress } from './progress';
import { isSolved, par, resetPuzzle, rotateTile, turnsToSolve, type Puzzle } from './puzzle';

const BACK_ICON = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
  <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

const TEMPLATE = `
<div class="screen game-screen">
  <header class="game-header">
    <button type="button" class="icon-btn" data-ref="back" aria-label="В меню">${BACK_ICON}</button>
    <div class="game-title brand-title">Искра</div>
    <span></span>
  </header>

  <div class="game-stats">
    <div class="stat">
      <span class="stat-label">Уровень</span>
      <span class="stat-value" data-ref="level">–</span>
    </div>
    <div class="stat stat-right">
      <span class="stat-label">Ходы</span>
      <span class="stat-value" data-ref="moves">0</span>
    </div>
  </div>

  <div class="board-wrap" data-ref="boardWrap">
    <canvas class="board" data-ref="board" aria-label="Игровое поле"></canvas>
  </div>

  <p class="hint" data-ref="hint" hidden>
    Касайся плиток, чтобы поворачивать их.<br />Проведи энергию от ядра ко всем лампам.
  </p>

  <footer class="bottombar">
    <button type="button" class="btn" data-ref="reset">Заново</button>
  </footer>

  <div class="overlay" data-ref="win" hidden>
    <div class="card">
      <div class="stars" data-ref="stars"><span>★</span><span>★</span><span>★</span></div>
      <h2>Уровень пройден!</h2>
      <p data-ref="winStats"></p>
      <button type="button" class="btn primary" data-ref="next">Дальше</button>
      <button type="button" class="btn link" data-ref="toMenu">В меню</button>
    </div>
  </div>
</div>`;

function mount(root: HTMLElement, ctx: GameContext): GameInstance {
  root.innerHTML = TEMPLATE;
  const ui = {
    back: ref<HTMLButtonElement>(root, 'back'),
    level: ref(root, 'level'),
    moves: ref(root, 'moves'),
    board: ref<HTMLCanvasElement>(root, 'board'),
    boardWrap: ref(root, 'boardWrap'),
    hint: ref(root, 'hint'),
    reset: ref<HTMLButtonElement>(root, 'reset'),
    win: ref(root, 'win'),
    stars: ref(root, 'stars'),
    winStats: ref(root, 'winStats'),
    next: ref<HTMLButtonElement>(root, 'next'),
    toMenu: ref<HTMLButtonElement>(root, 'toMenu'),
  };

  // В Telegram «Назад» уже есть в шапке окна — свою кнопку прячем, но место оставляем,
  // чтобы заголовок не съехал
  if (ctx.platform.hasNativeBack) ui.back.style.visibility = 'hidden';

  const { platform, storage } = ctx;
  const board = new Board(ui.board, ui.boardWrap);
  let progress: IskraProgress = { level: 1, best: {} };
  let level = 1;
  let puzzle: Puzzle | null = null;
  let moves = 0;
  let solved = false;
  let destroyed = false;
  let winTimer = 0;

  const updateHud = () => {
    ui.level.textContent = String(level);
    ui.moves.textContent = String(moves);
  };

  function startLevel(n: number): void {
    level = n;
    puzzle = createLevel(n);
    moves = 0;
    solved = false;
    window.clearTimeout(winTimer);
    board.setPuzzle(puzzle, true);
    ui.win.hidden = true;
    ui.hint.hidden = n > 2;
    updateHud();
  }

  function finishLevel(p: Puzzle): void {
    solved = true;
    platform.haptic('success');
    board.playWin();

    const target = par(p);
    const stars = moves <= target ? 3 : moves <= Math.ceil(target * 1.5) ? 2 : 1;
    const key = String(level);
    const prevBest = progress.best[key];
    progress.best[key] = prevBest === undefined ? moves : Math.min(prevBest, moves);
    progress.level = Math.max(progress.level, level + 1);
    void saveProgress(storage, progress);

    ui.winStats.textContent = `Ходов: ${moves} · цель: ${target}`;
    Array.from(ui.stars.children).forEach((star, i) => star.classList.toggle('lit', i < stars));
    // Даём полюбоваться волной света, потом показываем итог
    winTimer = window.setTimeout(() => {
      if (solved) ui.win.hidden = false;
    }, 900);
  }

  board.onTap = (index) => {
    if (!puzzle || solved) return;
    rotateTile(puzzle, index);
    moves++;
    platform.haptic('tap');
    board.refresh();
    updateHud();
    if (isSolved(puzzle)) finishLevel(puzzle);
  };

  ui.reset.addEventListener('click', () => {
    if (!puzzle || solved) return;
    resetPuzzle(puzzle);
    moves = 0;
    board.setPuzzle(puzzle, false);
    updateHud();
  });
  ui.next.addEventListener('click', () => startLevel(level + 1));
  ui.back.addEventListener('click', () => ctx.exit());
  ui.toMenu.addEventListener('click', () => ctx.exit());

  void loadProgress(storage).then((saved) => {
    if (destroyed) return;
    progress = saved;
    startLevel(saved.level);
  });

  // Только при разработке: в консоли браузера __iskra.solve() или __iskra.goto(10)
  if (import.meta.env.DEV) {
    Object.assign(window, {
      __iskra: {
        solve() {
          if (!puzzle || solved) return;
          const p = puzzle;
          p.turns = p.turns.map((t, i) => t + turnsToSolve(p.base[i], t));
          board.refresh();
          if (isSolved(p)) finishLevel(p);
        },
        goto: (n: number) => startLevel(n),
      },
    });
  }

  return {
    destroy() {
      destroyed = true;
      window.clearTimeout(winTimer);
      board.destroy();
      if (import.meta.env.DEV) Reflect.deleteProperty(window, '__iskra');
    },
  };
}

export const iskra: GameInfo = {
  id: 'iskra',
  title: 'Искра',
  tagline: 'Поворачивай плитки и зажги все лампы',
  icon: '⚡',
  async progressLabel(storage) {
    const progress = await loadProgress(storage);
    return `Уровень ${progress.level}`;
  },
  mount,
};
