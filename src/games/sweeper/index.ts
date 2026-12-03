import { startCoach, unionRect, type CoachStep } from '../../shell/coach';
import { ref } from '../../shell/dom';
import { ICONS } from '../../shell/icons';
import { plural } from '../../shell/plural';
import { formatDuration, formatTime } from '../../shell/time';
import type { GameContext, GameInfo, GameInstance } from '../types';
import { findHint } from './hint';
import { DIFFICULTIES, FIELD, GENERATOR_VERSION, OPEN, floodOpen, generateField, neighborsOf, type Difficulty, type Field } from './logic';
import {
  averageTime,
  decodeCells,
  encodeCells,
  freshProgress,
  loadProgress,
  saveProgress,
  totalStats,
  type DifficultyStats,
  type SweeperProgress,
} from './progress';

const DIFFICULTY_NAME: Record<Difficulty, string> = {
  beginner: 'Новичок',
  easy: 'Лёгкий',
  medium: 'Средний',
  hard: 'Сложный',
  expert: 'Эксперт',
};

const cucumbers = (n: number) => `${n} ${plural(n, ['огурец', 'огурца', 'огурцов'])}`;

/** Кошачья лапка-отметка: подушечка и четыре пальчика (эмодзи 🐾 на тёмном поле почти не видно). */
const PAW =
  '<svg class="paw" viewBox="0 0 24 24" aria-hidden="true">' +
  '<ellipse cx="12" cy="16.2" rx="5.4" ry="4.6"/>' +
  '<ellipse cx="5.6" cy="10.4" rx="2.1" ry="2.7" transform="rotate(-25 5.6 10.4)"/>' +
  '<ellipse cx="9.6" cy="6.3" rx="2.2" ry="2.9" transform="rotate(-8 9.6 6.3)"/>' +
  '<ellipse cx="14.4" cy="6.3" rx="2.2" ry="2.9" transform="rotate(8 14.4 6.3)"/>' +
  '<ellipse cx="18.4" cy="10.4" rx="2.1" ry="2.7" transform="rotate(25 18.4 10.4)"/></svg>';
const fieldAbout = (d: Difficulty) => `${FIELD[d].w}×${FIELD[d].h} · ${cucumbers(FIELD[d].mines)}`;

/** Сколько держать палец, чтобы поставить лапку (мс). */
const LONG_PRESS = 380;
/** Как часто сохранять поле, пока идёт время (секунды). */
const AUTOSAVE_EVERY = 15;

/** ready — поле ещё не создано (ждём первого касания), boom — наступили на огурец. */
type Status = 'ready' | 'playing' | 'won' | 'boom';
type Mode = 'open' | 'flag';

const TEMPLATE = `
<div class="screen game-screen sweep-screen">
  <header class="game-header game-header-wide">
    <div class="header-actions header-left">
      <button type="button" class="icon-btn" data-ref="back" aria-label="В меню">${ICONS.back}</button>
      <button type="button" class="icon-btn" data-ref="help" aria-label="Как играть">${ICONS.help}</button>
    </div>
    <div class="game-title brand-title">Котосапёр</div>
    <div class="header-actions">
      <button type="button" class="pill-btn" data-ref="newGame" aria-label="Новое поле">${ICONS.plus}<span>Новое</span></button>
    </div>
  </header>

  <div class="game-stats stats-three">
    <div class="stat">
      <span class="stat-label" data-ref="diffName">Новичок</span>
      <span class="stat-value" data-ref="fieldNo">–</span>
    </div>
    <div class="stat stat-center" data-ref="leftBox">
      <span class="stat-label">Огурцы</span>
      <span class="stat-value"><span class="stat-emoji">🥒</span><span data-ref="left">0</span></span>
    </div>
    <div class="stat stat-right">
      <span class="stat-label">Время</span>
      <span class="stat-value" data-ref="timer">00:00</span>
    </div>
  </div>

  <div class="board-wrap" data-ref="boardWrap">
    <div class="sweep-board" data-ref="board" aria-label="Поле"></div>
  </div>

  <div class="nono-toast sweep-toast" data-ref="toast" hidden></div>

  <div class="sweep-controls">
    <div class="segmented two sweep-mode" data-ref="modeSwitch">
      <button type="button" data-mode="open"><span class="mode-open"></span>Открыть</button>
      <button type="button" data-mode="flag"><span class="mode-paw">${PAW}</span>Лапка</button>
    </div>
    <button type="button" class="tool sweep-hint" data-ref="hint">${ICONS.bulb}<span>Подсказка</span></button>
  </div>

  <div class="overlay" data-ref="picker" hidden>
    <div class="card picker-card">
      <h2>Новое поле</h2>
      <p class="setting-note">Угадывать не придётся: каждое поле решается логикой от первого хода до последнего.</p>
      <div class="choices">
        ${DIFFICULTIES.map(
          (d) => `<button type="button" class="choice" data-diff="${d}">
            <span class="choice-main">
              <span class="choice-name">${DIFFICULTY_NAME[d]}</span>
              <span class="choice-about">${fieldAbout(d)}</span>
            </span>
            <small data-ref="count-${d}"></small>
          </button>`,
        ).join('')}
      </div>
      <div class="link-row">
        <button type="button" class="btn link" data-ref="pickerStats">Статистика</button>
        <button type="button" class="btn link" data-ref="pickerCancel">Продолжить</button>
      </div>
    </div>
  </div>

  <div class="overlay" data-ref="win" hidden>
    <div class="card">
      <div class="sweep-win-icon">😺</div>
      <h2>Поле чистое!</h2>
      <p data-ref="winStats"></p>
      <p class="win-record" data-ref="winRecord" hidden>Новый рекорд!</p>
      <button type="button" class="btn primary" data-ref="next">Следующее поле</button>
      <button type="button" class="btn share-btn" data-ref="share">${ICONS.share}<span>Поделиться</span></button>
      <div class="link-row">
        <button type="button" class="btn link" data-ref="otherDifficulty">Другая сложность</button>
        <button type="button" class="btn link" data-ref="winMenu">В меню</button>
      </div>
    </div>
  </div>

  <div class="overlay" data-ref="boom" hidden>
    <div class="card">
      <div class="sweep-boom-icon">🙀</div>
      <h2>Ой, огурец!</h2>
      <p>Кот наступил на огурец и подпрыгнул от испуга. Можно вернуть ход — ошибка запишется, и рекорда в этот раз не будет.</p>
      <button type="button" class="btn primary" data-ref="undoBoom">Вернуть ход</button>
      <div class="link-row">
        <button type="button" class="btn link" data-ref="boomNew">Новое поле</button>
        <button type="button" class="btn link" data-ref="boomMenu">В меню</button>
      </div>
    </div>
  </div>

  <div class="overlay" data-ref="statsView" hidden>
    <div class="card stats-card">
      <h2>Статистика</h2>
      <div class="stats-body" data-ref="statsBody"></div>
      <button type="button" class="btn" data-ref="statsClose">Закрыть</button>
    </div>
  </div>
</div>`;

function statTile(label: string, value: string): string {
  return `<div class="stat-tile"><span class="stat-tile-label">${label}</span><span class="stat-tile-value">${value}</span></div>`;
}

function statsHtml(progress: SweeperProgress): string {
  const s: DifficultyStats = totalStats(progress);
  const finished = s.solved + s.lost + s.abandoned;
  const winRate = finished ? Math.round((s.solved / finished) * 100) : null;
  let html = `
    <div class="hero-stat">
      <span class="hero-value">${s.solved}</span>
      <span class="hero-label">${plural(s.solved, ['поле расчищено', 'поля расчищено', 'полей расчищено'])} из ${s.started} начатых</span>
    </div>
    <div class="meter-row">
      <div class="meter-head"><span>Доля побед</span><span>${winRate === null ? '—' : `${winRate}%`}</span></div>
      <div class="meter" role="img" aria-label="Доля побед ${winRate ?? 0}%">
        <div class="meter-fill" style="width: ${winRate ?? 0}%"></div>
      </div>
    </div>
    <div class="stat-tiles">`;
  html += statTile('Время в игре', formatDuration(s.playTime));
  html += statTile('Подсказок', String(s.hints));
  html += statTile('Ошибок', String(s.mistakes));
  html += statTile('Без помощи', String(s.clean));
  html += statTile('Проиграно', String(s.lost));
  html += statTile('Брошено', String(s.abandoned));
  html += statTile('Побед подряд', String(progress.streak.current));
  html += statTile('Лучшая серия', String(progress.streak.best));
  html += `</div><table class="stats-table">
    <thead><tr><th>Уровень</th><th>Решено</th><th>Лучшее</th><th>Среднее</th></tr></thead><tbody>`;
  for (const d of DIFFICULTIES) {
    const ds = progress.stats[d];
    const best = progress.bestTime[d];
    const average = averageTime(ds);
    html += `<tr><td>${DIFFICULTY_NAME[d]}</td><td>${ds.solved}</td>
      <td>${best === undefined ? '—' : formatTime(best)}</td>
      <td>${average === null ? '—' : formatTime(average)}</td></tr>`;
  }
  return `${html}</tbody></table><p class="stats-note">Лучшее и среднее время — по полям без подсказок и ошибок.</p>`;
}

function mount(root: HTMLElement, ctx: GameContext): GameInstance {
  root.innerHTML = TEMPLATE;
  const r = <E extends HTMLElement = HTMLElement>(name: string) => ref<E>(root, name);
  const ui = {
    back: r<HTMLButtonElement>('back'),
    help: r<HTMLButtonElement>('help'),
    newGame: r<HTMLButtonElement>('newGame'),
    diffName: r('diffName'),
    fieldNo: r('fieldNo'),
    leftBox: r('leftBox'),
    left: r('left'),
    timer: r('timer'),
    boardWrap: r('boardWrap'),
    board: r('board'),
    toast: r('toast'),
    modeSwitch: r('modeSwitch'),
    hint: r<HTMLButtonElement>('hint'),
    picker: r('picker'),
    pickerStats: r<HTMLButtonElement>('pickerStats'),
    pickerCancel: r<HTMLButtonElement>('pickerCancel'),
    win: r('win'),
    winStats: r('winStats'),
    winRecord: r('winRecord'),
    next: r<HTMLButtonElement>('next'),
    share: r<HTMLButtonElement>('share'),
    otherDifficulty: r<HTMLButtonElement>('otherDifficulty'),
    winMenu: r<HTMLButtonElement>('winMenu'),
    boom: r('boom'),
    undoBoom: r<HTMLButtonElement>('undoBoom'),
    boomNew: r<HTMLButtonElement>('boomNew'),
    boomMenu: r<HTMLButtonElement>('boomMenu'),
    statsView: r('statsView'),
    statsBody: r('statsBody'),
    statsClose: r<HTMLButtonElement>('statsClose'),
  };
  const { platform, storage } = ctx;
  if (platform.hasNativeBack) ui.back.hidden = true;

  let progress: SweeperProgress = freshProgress();
  let difficulty: Difficulty = 'beginner';
  let number = 1;
  let gen = GENERATOR_VERSION;
  let field: Field | null = null;
  let first = -1;
  let opened: boolean[] = [];
  let flags: boolean[] = [];
  let status: Status = 'ready';
  let mode: Mode = 'open';
  let elapsed = 0;
  let hints = 0;
  let mistakes = 0;
  /** Поле до хода, который закончился огурцом, — чтобы вернуть ход. */
  let beforeBoom: { opened: boolean[]; flags: boolean[] } | null = null;
  let boomCell = -1;
  let cells: HTMLElement[] = [];
  /** Цифры, на которых держится последняя подсказка. */
  let hintClues = new Set<number>();
  let shareText = '';
  let destroyed = false;
  let saveTimer = 0;
  let overlayTimer = 0;
  let toastTimer = 0;
  /** Обучение и «крючок», через который шаг узнаёт о первом касании. */
  let stopCoach: (() => void) | null = null;
  let tutorialOffered = false;
  let startHook: (() => void) | null = null;

  const size = () => FIELD[difficulty];
  const stats = () => progress.stats[difficulty];
  const overlayOpen = () => !ui.picker.hidden || !ui.win.hidden || !ui.boom.hidden || !ui.statsView.hidden;

  // ---------- Поле на экране ----------

  function buildBoard(): void {
    const { w, h } = size();
    ui.board.innerHTML = '';
    ui.board.style.setProperty('--w', String(w));
    ui.board.style.setProperty('--h', String(h));
    cells = [];
    for (let i = 0; i < w * h; i++) {
      const cell = document.createElement('div');
      cell.className = 'mcell';
      cell.dataset.i = String(i);
      ui.board.append(cell);
      cells.push(cell);
    }
    layout();
  }

  /** Клетки как можно крупнее, но чтобы поле целиком влезло в свободное место. */
  function layout(): void {
    const { w, h } = size();
    const rect = ui.boardWrap.getBoundingClientRect();
    const gap = rect.width < 360 ? 2 : 3;
    const cell = Math.floor(Math.min((rect.width - gap * (w - 1)) / w, (rect.height - gap * (h - 1)) / h, 54));
    if (cell <= 0) return;
    ui.board.style.setProperty('--cell', `${cell}px`);
    ui.board.style.setProperty('--gap', `${gap}px`);
  }
  const observer = new ResizeObserver(layout);
  observer.observe(ui.boardWrap);

  function renderCell(i: number): void {
    const el = cells[i];
    const isOpen = opened[i];
    const showMine = field !== null && field.mines[i] && (status === 'won' || i === boomCell);
    const count = isOpen && field ? field.counts[i] : 0;
    el.className = 'mcell';
    if (isOpen) el.classList.add('open');
    if (count) el.classList.add(`n${count}`);
    if (showMine) el.classList.add('mine', i === boomCell ? 'boom' : 'calm');
    else if (flags[i]) el.classList.add('flag');
    if (hintClues.has(i)) el.classList.add('clue');
    if (flags[i] && !isOpen && !showMine) el.innerHTML = PAW;
    else el.textContent = showMine ? '🥒' : count ? String(count) : '';
  }

  function render(): void {
    cells.forEach((_, i) => renderCell(i));
    const flagged = flags.filter(Boolean).length;
    ui.left.textContent = String(size().mines - flagged);
    ui.diffName.textContent = DIFFICULTY_NAME[difficulty];
    ui.fieldNo.textContent = `№ ${status === 'ready' ? progress.next[difficulty] : number}`;
    ui.timer.textContent = formatTime(elapsed);
    for (const button of ui.modeSwitch.querySelectorAll<HTMLElement>('[data-mode]')) {
      button.classList.toggle('active', button.dataset.mode === mode);
    }
    ui.hint.disabled = status === 'won' || status === 'boom';
    ui.board.classList.toggle('flag-mode', mode === 'flag');
  }

  function showToast(text: string): void {
    ui.toast.textContent = text;
    ui.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(hideToast, Math.min(9000, 2500 + text.length * 45));
  }

  function hideToast(): void {
    ui.toast.hidden = true;
    if (hintClues.size) {
      hintClues = new Set();
      render();
    }
  }

  function flash(indices: number[], kind: 'good' | 'bad'): void {
    for (const i of indices) {
      const cl = cells[i].classList;
      cl.remove('flash-good', 'flash-bad');
      void cells[i].offsetWidth; // перезапуск анимации
      cl.add(kind === 'good' ? 'flash-good' : 'flash-bad');
    }
  }

  // ---------- Партия ----------

  /** Чистое поле выбранной сложности: создастся при первом касании. */
  function setupBoard(d: Difficulty): void {
    window.clearTimeout(overlayTimer);
    difficulty = d;
    field = null;
    first = -1;
    status = 'ready';
    const { w, h } = size();
    opened = new Array<boolean>(w * h).fill(false);
    flags = new Array<boolean>(w * h).fill(false);
    elapsed = 0;
    hints = 0;
    mistakes = 0;
    beforeBoom = null;
    boomCell = -1;
    mode = 'open';
    hintClues = new Set();
    hideToast();
    ui.board.classList.remove('won', 'shake');
    for (const o of [ui.picker, ui.win, ui.boom, ui.statsView]) o.hidden = true;
    buildBoard();
    render();
  }

  /** Первое касание: создаём поле так, чтобы эта клетка и её соседи были без огурцов. */
  function startField(i: number): void {
    number = progress.next[difficulty];
    progress.next[difficulty] = number + 1;
    stats().started++;
    gen = GENERATOR_VERSION;
    first = i;
    field = generateField(difficulty, number, i, gen).field;
    status = 'playing';
    openCells([i]);
    startHook?.();
  }

  /** Открыть клетки (с «волной» от пустых). Наступили на огурец — возвращает false. */
  function openCells(list: number[]): boolean {
    if (!field) return false;
    const mine = list.find((i) => field!.mines[i] && !flags[i]);
    if (mine !== undefined) {
      boom(mine);
      return false;
    }
    const know = Uint8Array.from(opened, (o) => (o ? OPEN : 0));
    for (const i of list) {
      for (const j of floodOpen(field, know, i)) {
        opened[j] = true;
        flags[j] = false; // лапка у пустой клетки «волной» снимается — там точно нет огурца
      }
    }
    afterMove();
    return true;
  }

  const snapshot = () => ({ opened: opened.slice(), flags: flags.slice() });

  function tap(i: number): void {
    if (status === 'ready') {
      if (mode === 'flag') {
        showToast('Сначала открой любую клетку — первая всегда без огурца.');
        return;
      }
      platform.haptic('tap');
      startField(i);
      return;
    }
    if (status !== 'playing' || !field) return;
    if (opened[i]) return chord(i);
    if (mode === 'flag') return toggleFlag(i);
    if (flags[i]) {
      flash([i], 'bad');
      showToast('Тут стоит лапка. Чтобы открыть клетку, сначала убери лапку.');
      return;
    }
    platform.haptic('tap');
    beforeBoom = snapshot();
    openCells([i]);
  }

  /** Долгое нажатие (или правая кнопка мыши): лапка на закрытой клетке, на цифре — как касание. */
  function longPress(i: number): void {
    if (status === 'ready') {
      showToast('Сначала открой любую клетку — первая всегда без огурца.');
      return;
    }
    if (status !== 'playing') return;
    if (opened[i]) chord(i);
    else toggleFlag(i);
  }

  function toggleFlag(i: number): void {
    if (opened[i]) return;
    flags[i] = !flags[i];
    platform.haptic('tap');
    afterMove();
  }

  /** Касание цифры, у которой отмечены все огурцы, открывает остальных соседей. */
  function chord(i: number): void {
    if (!field) return;
    const around = neighborsOf(field.w, field.h)[i];
    const closed = around.filter((n) => !opened[n] && !flags[n]);
    if (!closed.length) return;
    const flagged = around.filter((n) => flags[n]).length;
    if (flagged !== field.counts[i]) {
      // Лапок ещё нет — скорее всего, случайное касание: только подсвечиваем соседей
      flash(closed, flagged ? 'bad' : 'good');
      if (!flagged) return;
      platform.haptic('error');
      showToast(
        `Вокруг цифры ${field.counts[i]} ${plural(flagged, ['отмечен', 'отмечено', 'отмечено'])} ${cucumbers(flagged)}. Соседи откроются, когда лапок станет столько же, сколько огурцов.`,
      );
      return;
    }
    platform.haptic('tap');
    beforeBoom = snapshot();
    openCells(closed);
  }

  function afterMove(): void {
    if (!field) return;
    if (opened.every((o, i) => o || field!.mines[i])) {
      win();
      return;
    }
    render();
    scheduleSave();
  }

  function boom(i: number): void {
    status = 'boom';
    boomCell = i;
    mistakes++;
    stats().mistakes++;
    platform.haptic('error');
    hideToast();
    render();
    ui.board.classList.remove('shake');
    void ui.board.offsetWidth;
    ui.board.classList.add('shake');
    saveNow();
    overlayTimer = window.setTimeout(() => {
      if (status === 'boom') ui.boom.hidden = false;
    }, 700);
  }

  function undoBoom(): void {
    if (status !== 'boom' || !beforeBoom) return;
    opened = beforeBoom.opened;
    flags = beforeBoom.flags;
    beforeBoom = null;
    boomCell = -1;
    status = 'playing';
    ui.boom.hidden = true;
    ui.board.classList.remove('shake');
    render();
    saveNow();
  }

  function win(): void {
    if (!field) return;
    endCoach();
    status = 'won';
    hintClues = new Set();
    hideToast();
    const s = stats();
    s.solved++;
    const clean = hints === 0 && mistakes === 0;
    const best = progress.bestTime[difficulty];
    const record = clean && (best === undefined || elapsed < best);
    if (clean) {
      s.clean++;
      s.cleanTime += elapsed;
    }
    if (record) progress.bestTime[difficulty] = elapsed;
    progress.streak.current++;
    progress.streak.best = Math.max(progress.streak.best, progress.streak.current);
    flags = field.mines.slice();
    saveNow();
    render();
    ui.board.classList.add('won');
    platform.haptic('success');

    const parts = [`Время: ${formatTime(elapsed)}`];
    if (hints) parts.push(`подсказок: ${hints}`);
    if (mistakes) parts.push(`ошибок: ${mistakes}`);
    if (clean) parts.push('без единой подсказки');
    ui.winStats.textContent = parts.join(' · ');
    ui.winRecord.hidden = !record;
    shareText =
      `🥒 Расчистил поле «${DIFFICULTY_NAME[difficulty]}» в «Котосапёре» за ${formatTime(elapsed)}` +
      `${clean ? ' без подсказок' : ''}${record ? ' — мой рекорд!' : '.'} Сможешь быстрее? Играй в «Котоломки»:`;
    overlayTimer = window.setTimeout(() => {
      if (status === 'won') ui.win.hidden = false;
    }, 1100);
  }

  // ---------- Подсказка ----------

  function useHint(): void {
    if (status === 'ready') {
      showToast('Коснись любой клетки — первое касание всегда без огурца и откроет кусок поля.');
      return;
    }
    if (status !== 'playing' || !field) return;
    const hint = findHint(field, opened, flags);
    if (!hint) return;
    hints++;
    stats().hints++;
    hintClues = new Set();
    if (hint.kind === 'wrongFlag') {
      flags[hint.cell] = false;
      afterMove();
      flash([hint.cell], 'bad');
      platform.haptic('error');
    } else if (hint.kind === 'reveal') {
      openCells([hint.cell]);
      flash([hint.cell], 'good');
    } else {
      const { safe, mines, clues } = hint.deduction;
      hintClues = new Set(clues);
      if (safe.length) openCells(safe);
      else {
        for (const m of mines) flags[m] = true;
        afterMove();
      }
      if (status === 'playing') flash(safe.length ? safe : mines, 'good');
      platform.haptic('tap');
    }
    if (status === 'playing') showToast(hint.text);
  }

  // ---------- Сохранение ----------

  function saveNow(): void {
    window.clearTimeout(saveTimer);
    progress.difficulty = difficulty;
    if (field && (status === 'playing' || status === 'boom')) {
      // После огурца сохраняем поле до этого хода: вернувшись, игрок продолжит с ошибкой в счёте
      const state = status === 'boom' && beforeBoom ? beforeBoom : { opened, flags };
      progress.current = {
        gen,
        difficulty,
        number,
        first,
        cells: encodeCells(state.opened, state.flags),
        time: elapsed,
        hints,
        mistakes,
      };
    } else progress.current = null;
    void saveProgress(storage, progress);
  }

  function scheduleSave(): void {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 1000);
  }

  function restore(saved: NonNullable<SweeperProgress['current']>): void {
    difficulty = saved.difficulty;
    const { w, h } = size();
    const decoded = decodeCells(saved.cells, w * h);
    if (!decoded) return setupBoard(difficulty);
    setupBoard(difficulty);
    number = saved.number;
    gen = saved.gen;
    first = saved.first;
    field = generateField(difficulty, number, first, gen).field;
    opened = decoded.opened;
    flags = decoded.flags;
    elapsed = saved.time;
    hints = saved.hints;
    mistakes = saved.mistakes;
    status = 'playing';
    render();
  }

  // ---------- Выбор поля и статистика ----------

  function openPicker(): void {
    hideToast();
    for (const d of DIFFICULTIES) {
      const solvedCount = progress.stats[d].solved;
      r(`count-${d}`).textContent = solvedCount ? `Решено: ${solvedCount}` : '';
    }
    for (const choice of ui.picker.querySelectorAll<HTMLElement>('[data-diff]')) {
      choice.classList.toggle('current', choice.dataset.diff === difficulty);
    }
    ui.pickerCancel.textContent = status === 'playing' ? 'Продолжить' : 'Закрыть';
    ui.pickerCancel.hidden = status === 'won' || status === 'boom';
    ui.win.hidden = true;
    ui.boom.hidden = true;
    ui.picker.hidden = false;
  }

  function chooseDifficulty(d: Difficulty): void {
    if (status === 'playing' || status === 'boom') {
      // Ушёл с начатого поля — это тоже итог, и серия побед прерывается
      stats().abandoned++;
      progress.streak.current = 0;
    }
    endCoach();
    progress.current = null;
    setupBoard(d);
    saveNow();
  }

  /** Наступил на огурец и решил начать заново. */
  function giveUpAfterBoom(): void {
    stats().lost++;
    progress.streak.current = 0;
    progress.current = null;
    setupBoard(difficulty);
    saveNow();
  }

  function openStats(): void {
    ui.statsBody.innerHTML = statsHtml(progress);
    ui.statsView.hidden = false;
  }

  // ---------- Обучение ----------

  function endCoach(): void {
    if (!stopCoach) return;
    stopCoach();
    stopCoach = null;
    startHook = null;
    ctx.markTutorialSeen();
  }

  function startTutorial(): void {
    if (status === 'won' || status === 'boom') return;
    stopCoach?.();
    hideToast();
    mode = 'open';
    render();
    const steps: CoachStep[] = [];
    if (status === 'ready') {
      steps.push({
        text: 'Под клетками спрятаны огурцы — коты их очень боятся! Коснись любой клетки: первая всегда без огурца.',
        target: () => ui.board,
        waitFor: (done) => {
          startHook = done;
          return () => (startHook = null);
        },
      });
    } else {
      steps.push({
        text: 'Под закрытыми клетками спрятаны огурцы — коты их очень боятся! Открывай клетки, где огурца точно нет.',
        target: () => ui.board,
      });
    }
    steps.push(
      {
        text: 'Цифра — сколько огурцов в восьми клетках вокруг неё. Где цифры нет, рядом огурцов нет — такие клетки открываются сами.',
        target: () => ui.board,
      },
      {
        text: 'Знаешь, где огурец, — отметь его лапкой: переключи режим здесь или подержи палец на клетке. Коснёшься цифры, у которой все огурцы отмечены, — откроются остальные клетки рядом.',
        target: () => ui.modeSwitch,
      },
      {
        text: 'Сверху — сколько огурцов ещё не отмечено. Угадывать здесь не нужно никогда, а застрянешь — «Подсказка» покажет ход и объяснит почему.',
        target: () => unionRect(ui.leftBox, ui.hint),
      },
    );
    stopCoach = startCoach(steps, () => {
      stopCoach = null;
      startHook = null;
      ctx.markTutorialSeen();
    });
  }

  /** Новичку — обучение на первом поле (один раз). */
  function maybeStartTutorial(): void {
    if (tutorialOffered) return;
    tutorialOffered = true;
    void ctx.tutorialSeen().then((seen) => {
      if (!seen && !destroyed && totalStats(progress).solved === 0) startTutorial();
    });
  }

  // ---------- Касания ----------

  let press: { i: number; x: number; y: number; timer: number; long: boolean } | null = null;
  let lastLongPress = 0;

  const cellOf = (target: EventTarget | null) => {
    const el = (target as HTMLElement | null)?.closest<HTMLElement>('.mcell');
    return el?.dataset.i !== undefined ? Number(el.dataset.i) : -1;
  };

  function cancelPress(): void {
    if (!press) return;
    window.clearTimeout(press.timer);
    cells[press.i]?.classList.remove('pressed');
    press = null;
  }

  ui.board.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const i = cellOf(e.target);
    if (i < 0 || overlayOpen()) return;
    cancelPress();
    cells[i].classList.add('pressed');
    const current = {
      i,
      x: e.clientX,
      y: e.clientY,
      long: false,
      timer: window.setTimeout(() => {
        if (press !== current) return;
        current.long = true;
        lastLongPress = Date.now();
        cells[i].classList.remove('pressed');
        longPress(i);
      }, LONG_PRESS),
    };
    press = current;
  });
  ui.board.addEventListener('pointermove', (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) cancelPress();
  });
  ui.board.addEventListener('pointerup', () => {
    if (!press) return;
    const { i, long } = press;
    cancelPress();
    if (!long) tap(i);
  });
  ui.board.addEventListener('pointercancel', cancelPress);
  ui.board.addEventListener('pointerleave', cancelPress);
  // Правая кнопка мыши ставит лапку; долгое касание на телефоне мы уже обработали сами
  ui.board.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (press || Date.now() - lastLongPress < 800) return;
    const i = cellOf(e.target);
    if (i >= 0 && !overlayOpen()) longPress(i);
  });

  // ---------- Кнопки ----------

  ui.back.addEventListener('click', () => ctx.exit());
  ui.help.addEventListener('click', startTutorial);
  ui.newGame.addEventListener('click', openPicker);
  ui.modeSwitch.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
    if (!button) return;
    mode = button.dataset.mode as Mode;
    platform.haptic('tap');
    render();
  });
  ui.hint.addEventListener('click', useHint);
  ui.picker.addEventListener('click', (e) => {
    const choice = (e.target as HTMLElement).closest<HTMLElement>('[data-diff]');
    if (choice) chooseDifficulty(choice.dataset.diff as Difficulty);
    else if (e.target === ui.picker && status !== 'won') ui.picker.hidden = true;
  });
  ui.pickerCancel.addEventListener('click', () => (ui.picker.hidden = true));
  ui.pickerStats.addEventListener('click', openStats);
  ui.statsClose.addEventListener('click', () => (ui.statsView.hidden = true));
  ui.statsView.addEventListener('click', (e) => {
    if (e.target === ui.statsView) ui.statsView.hidden = true;
  });
  ui.next.addEventListener('click', () => setupBoard(difficulty));
  ui.share.addEventListener('click', () => ctx.share(shareText));
  ui.otherDifficulty.addEventListener('click', openPicker);
  ui.winMenu.addEventListener('click', () => ctx.exit());
  ui.undoBoom.addEventListener('click', undoBoom);
  ui.boomNew.addEventListener('click', giveUpAfterBoom);
  ui.boomMenu.addEventListener('click', () => ctx.exit());

  // Свернули Telegram или переключились на другую вкладку — сохраняемся
  const onVisibility = () => {
    if (document.hidden) saveNow();
  };
  document.addEventListener('visibilitychange', onVisibility);

  const timerId = window.setInterval(() => {
    if (status !== 'playing' || document.hidden || overlayOpen()) return;
    elapsed++;
    stats().playTime++;
    ui.timer.textContent = formatTime(elapsed);
    if (elapsed % AUTOSAVE_EVERY === 0) saveNow();
  }, 1000);

  setupBoard(difficulty);
  void loadProgress(storage).then((saved) => {
    if (destroyed) return;
    progress = saved;
    if (saved.current) restore(saved.current);
    else setupBoard(saved.difficulty);
    maybeStartTutorial();
  });

  // Только при разработке: __sweeper.solve() — открыть все безопасные клетки, __sweeper.boom() — наступить на огурец
  if (import.meta.env.DEV) {
    Object.assign(window, {
      __sweeper: {
        solve() {
          if (status === 'ready') startField(Math.floor(cells.length / 2));
          if (!field || status !== 'playing') return;
          const f = field;
          openCells(f.mines.map((m, i) => (m ? -1 : i)).filter((i) => i >= 0 && !opened[i]));
        },
        boom() {
          if (status === 'ready') startField(Math.floor(cells.length / 2));
          if (!field || status !== 'playing') return;
          beforeBoom = snapshot();
          openCells([field.mines.findIndex(Boolean)]);
        },
      },
    });
  }

  return {
    destroy() {
      if (status === 'playing' || status === 'boom') saveNow();
      destroyed = true;
      stopCoach?.();
      cancelPress();
      observer.disconnect();
      window.clearInterval(timerId);
      window.clearTimeout(saveTimer);
      window.clearTimeout(overlayTimer);
      window.clearTimeout(toastTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      if (import.meta.env.DEV) Reflect.deleteProperty(window, '__sweeper');
    },
  };
}

export const sweeper: GameInfo = {
  id: 'sweeper',
  title: 'Котосапёр',
  tagline: 'Найди все огурцы — без угадывания, одной логикой',
  icon: '🥒',
  async progressLabel(storage) {
    const progress = await loadProgress(storage);
    if (progress.current) return 'Продолжить';
    const total = totalStats(progress).solved;
    return total ? `Расчищено: ${total}` : null;
  },
  mount,
};
