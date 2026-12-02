import { ref } from '../../shell/dom';
import { ICONS } from '../../shell/icons';
import { startCoach } from '../../shell/coach';
import { plural } from '../../shell/plural';
import type { GameContext, GameInfo, GameInstance } from '../types';
import { Board } from './board';
import { CHAPTERS, chapterOf, createLevel, type Chapter } from './levels';
import { freshProgress, loadProgress, saveProgress, totalStars, type IskraProgress } from './progress';
import { hideToast, showToast } from '../../shell/toast';
import {
  hintTile,
  isSolved,
  neighbor,
  par,
  resetPuzzle,
  rotateTile,
  starsFor,
  turnsToSolve,
  type Puzzle,
} from './puzzle';

/** Сколько уровней бесконечной главы показывать на карте сверх открытых. */
const OPEN_CHAPTER_AHEAD = 4;

const TEMPLATE = `
<div class="screen game-screen">
  <header class="game-header game-header-wide">
    <div class="header-actions header-left">
      <button type="button" class="icon-btn" data-ref="back" aria-label="В меню">${ICONS.back}</button>
      <button type="button" class="icon-btn" data-ref="help" aria-label="Как играть">${ICONS.help}</button>
    </div>
    <div class="game-title-wrap">
      <div class="game-title brand-title">Искра</div>
      <div class="game-subtitle" data-ref="chapter"></div>
    </div>
    <div class="header-actions">
      <button type="button" class="pill-btn" data-ref="levelsOpen">${ICONS.grid}<span>Уровни</span></button>
    </div>
  </header>

  <div class="game-stats stats-three">
    <div class="stat">
      <span class="stat-label">Уровень</span>
      <span class="stat-value" data-ref="level">–</span>
    </div>
    <div class="stat stat-center">
      <span class="stat-label">Будет звёзд</span>
      <span class="stars-live" data-ref="starsLive"><span>★</span><span>★</span><span>★</span></span>
    </div>
    <div class="stat stat-right">
      <span class="stat-label">Ходы</span>
      <span class="stat-value"><span data-ref="moves">0</span><span class="stat-sub" data-ref="target"></span></span>
    </div>
  </div>

  <div class="board-wrap" data-ref="boardWrap">
    <canvas class="board" data-ref="board" aria-label="Игровое поле"></canvas>
  </div>

  <p class="hint" data-ref="hint" hidden>
    Касайся плиток, чтобы поворачивать их.<br />Проведи энергию от ядра ко всем лампам.
  </p>

  <footer class="bottombar">
    <button type="button" class="btn with-icon" data-ref="hintBtn">${ICONS.bulb}<span>Подсказка</span></button>
    <button type="button" class="btn with-icon" data-ref="reset">${ICONS.restart}<span>Заново</span></button>
  </footer>

  <div class="overlay" data-ref="win" hidden>
    <div class="card">
      <div class="stars" data-ref="stars"><span>★</span><span>★</span><span>★</span></div>
      <h2>Уровень пройден!</h2>
      <p data-ref="winStats"></p>
      <button type="button" class="btn primary" data-ref="next">Дальше</button>
      <button type="button" class="btn share-btn" data-ref="share">${ICONS.share}<span>Поделиться</span></button>
      <div class="link-row">
        <button type="button" class="btn link" data-ref="winLevels">Уровни</button>
        <button type="button" class="btn link" data-ref="toMenu">В меню</button>
      </div>
    </div>
  </div>

  <div class="overlay" data-ref="levels" hidden>
    <div class="card levels-card">
      <h2>Уровни</h2>
      <p class="levels-summary" data-ref="levelsSummary"></p>
      <div data-ref="levelsBody"></div>
      <button type="button" class="btn" data-ref="levelsClose">Закрыть</button>
    </div>
  </div>

  <div class="overlay" data-ref="intro" hidden>
    <div class="card">
      <div class="intro-badge">Новая глава</div>
      <h2 data-ref="introTitle"></h2>
      <p data-ref="introText"></p>
      <button type="button" class="btn primary" data-ref="introOk">Понятно</button>
    </div>
  </div>
</div>`;

function starsHtml(count: number): string {
  return [1, 2, 3].map((k) => `<span class="${k <= count ? 'on' : ''}">★</span>`).join('');
}

function mount(root: HTMLElement, ctx: GameContext): GameInstance {
  root.innerHTML = TEMPLATE;
  const r = <E extends HTMLElement = HTMLElement>(name: string) => ref<E>(root, name);
  const ui = {
    back: r<HTMLButtonElement>('back'),
    help: r<HTMLButtonElement>('help'),
    levelsOpen: r<HTMLButtonElement>('levelsOpen'),
    chapter: r('chapter'),
    level: r('level'),
    moves: r('moves'),
    target: r('target'),
    starsLive: r('starsLive'),
    board: r<HTMLCanvasElement>('board'),
    boardWrap: r('boardWrap'),
    hint: r('hint'),
    reset: r<HTMLButtonElement>('reset'),
    hintBtn: r<HTMLButtonElement>('hintBtn'),
    win: r('win'),
    stars: r('stars'),
    winStats: r('winStats'),
    next: r<HTMLButtonElement>('next'),
    share: r<HTMLButtonElement>('share'),
    winLevels: r<HTMLButtonElement>('winLevels'),
    toMenu: r<HTMLButtonElement>('toMenu'),
    levels: r('levels'),
    levelsSummary: r('levelsSummary'),
    levelsBody: r('levelsBody'),
    levelsClose: r<HTMLButtonElement>('levelsClose'),
    intro: r('intro'),
    introTitle: r('introTitle'),
    introText: r('introText'),
    introOk: r<HTMLButtonElement>('introOk'),
  };

  // В Telegram «Назад» уже есть в шапке окна — свою кнопку прячем
  if (ctx.platform.hasNativeBack) ui.back.hidden = true;

  const { platform, storage } = ctx;
  const board = new Board(ui.board, ui.boardWrap);
  let progress: IskraProgress = freshProgress();
  let level = 1;
  let puzzle: Puzzle | null = null;
  let target = 0;
  let moves = 0;
  let solved = false;
  let destroyed = false;
  let winTimer = 0;
  let shareText = '';
  /** Обучение: остановить его и «крючок», через который шаг узнаёт о повороте плитки. */
  let stopCoach: (() => void) | null = null;
  let tapHook: ((index: number) => void) | null = null;
  /** Плитки, поставленные подсказкой: они уже верные, и повернуть их нельзя. */
  const locked = new Set<number>();

  const updateHud = () => {
    ui.level.textContent = String(level);
    ui.moves.textContent = String(moves);
    ui.target.textContent = ` / ${target}`;
    // Сколько звёзд выйдет, если закончить прямо сейчас (гаснут по мере того, как ходов становится больше)
    const stars = starsFor(Math.max(moves, 1), target);
    Array.from(ui.starsLive.children).forEach((star, i) => star.classList.toggle('lit', i < stars));
  };

  function startLevel(n: number): void {
    // Ушли на другой уровень посреди обучения — дальше игрок разберётся сам
    if (stopCoach) {
      stopCoach();
      stopCoach = null;
      ctx.markTutorialSeen();
    }
    level = n;
    puzzle = createLevel(n);
    target = par(puzzle);
    moves = 0;
    solved = false;
    locked.clear();
    board.setLocked(locked);
    window.clearTimeout(winTimer);
    board.setPuzzle(puzzle, true);
    ui.win.hidden = true;
    ui.levels.hidden = true;
    ui.hint.hidden = n > 2;
    const chapter = chapterOf(n);
    ui.chapter.textContent = chapter.title;
    updateHud();
    if (chapter.intro && !progress.seen.includes(chapter.id)) showIntro(chapter);
  }

  function showIntro(chapter: Chapter): void {
    ui.introTitle.textContent = chapter.title;
    ui.introText.textContent = chapter.intro;
    ui.intro.hidden = false;
  }

  // ---------- Обучение ----------

  /** Плитка для первого касания: рядом с ядром и повёрнутая неправильно (или любая неправильная). */
  function tutorialTile(p: Puzzle): number {
    const source = p.sources[0];
    const wrong = (i: number) => !p.blocked[i] && turnsToSolve(p.base[i], p.turns[i]) > 0;
    for (let d = 0; d < 4; d++) {
      if (!(p.base[source] & (1 << d))) continue;
      const j = neighbor(p, source, d);
      if (j >= 0 && wrong(j)) return j;
    }
    const any = p.base.findIndex((_, i) => wrong(i));
    return any >= 0 ? any : source;
  }

  function startTutorial(): void {
    if (!puzzle || solved) return;
    stopCoach?.();
    const p = puzzle;
    const source = p.sources[0];
    const tile = tutorialTile(p);
    stopCoach = startCoach(
      [
        {
          text: 'Это ядро — из него идёт энергия. Светятся только те трубы, до которых она дошла.',
          target: () => board.cellRect(source),
        },
        {
          text: 'Коснись подсвеченной плитки — она повернётся на четверть оборота.',
          target: () => board.cellRect(tile),
          waitFor: (done) => {
            tapHook = (i) => i === tile && done();
            return () => (tapHook = null);
          },
        },
        {
          text: 'Поворачивай плитки, пока энергия не дойдёт до всех ламп, а трубы не перестанут торчать в пустоту. Застрял — «Подсказка» внизу поставит одну плитку на место.',
          target: () => ui.board,
        },
        {
          text: 'Чем меньше ходов, тем больше звёзд: вверху видно, сколько звёзд выйдет сейчас, и цель по ходам. Все уровни — за этой кнопкой.',
          target: () => ui.levelsOpen,
        },
      ],
      () => {
        stopCoach = null;
        ctx.markTutorialSeen();
      },
    );
  }

  function finishLevel(p: Puzzle): void {
    // Уровень решён прямо во время обучения — оно своё дело сделало
    if (stopCoach) {
      stopCoach();
      stopCoach = null;
      ctx.markTutorialSeen();
    }
    solved = true;
    platform.haptic('success');
    board.playWin();

    const stars = starsFor(moves, target);
    const key = String(level);
    const prevBest = progress.best[key];
    progress.best[key] = prevBest === undefined ? moves : Math.min(prevBest, moves);
    progress.stars[key] = Math.max(progress.stars[key] ?? 0, stars);
    progress.level = Math.max(progress.level, level + 1);
    void saveProgress(storage, progress);

    ui.winStats.textContent = `Ходов: ${moves} · цель: ${target}`;
    shareText =
      `⚡ Прошёл ${level}-й уровень «Искры» на ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} ` +
      `за ${moves} ${plural(moves, ['ход', 'хода', 'ходов'])}. Сможешь лучше? Играй в «Котоломки»:`;
    Array.from(ui.stars.children).forEach((star, i) => star.classList.toggle('lit', i < stars));
    // Даём полюбоваться волной света, потом показываем итог
    winTimer = window.setTimeout(() => {
      if (solved && puzzle === p) {
        hideToast();
        ui.win.hidden = false;
      }
    }, 900);
  }

  // ---------- Карта уровней ----------

  function renderLevels(): void {
    const passed = Object.keys(progress.stars).length;
    ui.levelsSummary.textContent = `Пройдено: ${passed} · звёзд: ${totalStars(progress)}`;
    let html = '';
    for (const chapter of CHAPTERS) {
      const last = chapter.last ?? Math.max(chapter.first + 14, progress.level + OPEN_CHAPTER_AHEAD);
      const range = chapter.last === null ? `${chapter.first}+` : `${chapter.first}–${chapter.last}`;
      html += `<section class="chapter">
        <div class="chapter-head"><span class="chapter-title">${chapter.title}</span><span class="chapter-range">${range}</span></div>`;
      if (chapter.first > progress.level) {
        html += `<p class="chapter-locked">Откроется после уровня ${chapter.first - 1}</p></section>`;
        continue;
      }
      html += '<div class="level-grid">';
      for (let n = chapter.first; n <= last; n++) {
        const locked = n > progress.level;
        const stars = progress.stars[String(n)] ?? 0;
        const classes = ['lvl', locked ? 'locked' : '', n === level ? 'current' : ''].filter(Boolean).join(' ');
        html += `<button type="button" class="${classes}" data-level="${n}" ${locked ? 'disabled' : ''}>
          <span class="lvl-num">${n}</span><span class="lvl-stars">${starsHtml(stars)}</span></button>`;
      }
      html += '</div></section>';
    }
    ui.levelsBody.innerHTML = html;
  }

  function openLevels(): void {
    renderLevels();
    ui.win.hidden = true;
    ui.levels.hidden = false;
    // Прокрутим к текущему уровню, чтобы не листать с начала
    ui.levelsBody.querySelector('.lvl.current')?.scrollIntoView({ block: 'center' });
  }

  // ---------- События ----------

  /** Подсказка: ставит на место плитку, ближайшую к ядру, и закрепляет её. Повороты идут в ходы. */
  function useHint(): void {
    if (!puzzle || solved) return;
    const i = hintTile(puzzle, locked);
    if (i < 0) return;
    const turns = turnsToSolve(puzzle.base[i], puzzle.turns[i]);
    puzzle.turns[i] += turns;
    moves += turns;
    locked.add(i);
    board.setLocked(locked);
    board.refresh();
    board.flash(i);
    updateHud();
    platform.haptic('tap');
    // Если подсказка завершила уровень — сразу окно победы, без лишней плашки поверх
    if (isSolved(puzzle)) finishLevel(puzzle);
    else showToast('Эта плитка встала на место и закреплена — её больше не повернуть.');
  }

  board.onTap = (index) => {
    if (!puzzle || solved) return;
    // Закреплённую подсказкой плитку не крутим — она и так верная
    if (locked.has(index)) {
      platform.haptic('error');
      return;
    }
    rotateTile(puzzle, index);
    moves++;
    platform.haptic('tap');
    board.refresh();
    updateHud();
    tapHook?.(index);
    if (isSolved(puzzle)) finishLevel(puzzle);
  };

  ui.hintBtn.addEventListener('click', useHint);
  ui.reset.addEventListener('click', () => {
    if (!puzzle || solved) return;
    resetPuzzle(puzzle);
    moves = 0;
    locked.clear();
    board.setLocked(locked);
    board.setPuzzle(puzzle, false);
    updateHud();
  });
  ui.next.addEventListener('click', () => startLevel(level + 1));
  ui.share.addEventListener('click', () => ctx.share(shareText));
  ui.back.addEventListener('click', () => ctx.exit());
  ui.toMenu.addEventListener('click', () => ctx.exit());
  ui.levelsOpen.addEventListener('click', openLevels);
  ui.help.addEventListener('click', startTutorial);
  ui.winLevels.addEventListener('click', openLevels);
  ui.levelsClose.addEventListener('click', () => {
    ui.levels.hidden = true;
    if (solved) ui.win.hidden = false;
  });
  ui.levelsBody.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-level]');
    if (button && !button.disabled) startLevel(Number(button.dataset.level));
  });
  ui.introOk.addEventListener('click', () => {
    const chapter = chapterOf(level);
    if (!progress.seen.includes(chapter.id)) progress.seen.push(chapter.id);
    void saveProgress(storage, progress);
    ui.intro.hidden = true;
  });

  void loadProgress(storage).then((saved) => {
    if (destroyed) return;
    progress = saved;
    startLevel(saved.level);
    // Новичку — обучение на первом уровне (один раз)
    if (saved.level === 1) {
      void ctx.tutorialSeen().then((seen) => {
        if (!seen && !destroyed) startTutorial();
      });
    }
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
      stopCoach?.();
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
    const stars = totalStars(progress);
    return stars ? `Уровень ${progress.level} · ★ ${stars}` : `Уровень ${progress.level}`;
  },
  mount,
};
