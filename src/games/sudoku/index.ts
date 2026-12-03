import { startCoach, unionRect, type CoachStep } from '../../shell/coach';
import { fitSquare, ref } from '../../shell/dom';
import { ICONS } from '../../shell/icons';
import type { GameContext, GameInfo, GameInstance } from '../types';
import { explainStep, techniqueName, whereText } from './explain';
import { DIFFICULTIES, GENERATOR_VERSION, generateSudoku, type Difficulty } from './generator';
import { CELLS, COL_OF, ROW_OF, UNITS, geometryFor, type Variant } from './grid';
import { findHint, type Hint } from './hint';
import {
  MISTAKE_MODES,
  averageTime,
  decodeNotes,
  decodeValues,
  encodeNotes,
  encodeValues,
  freshProgress,
  loadProgress,
  saveProgress,
  totalStats,
  type DifficultyStats,
  type InputMode,
  type MistakeMode,
  type SavedGame,
  type SudokuProgress,
} from './progress';
import * as rules from './state';

const VARIANTS_UI: { id: Variant; label: string; note: string }[] = [
  { id: 'classic', label: 'Классика', note: 'Цифры не повторяются в строках, столбцах и квадратах 3×3.' },
  {
    id: 'diagonal',
    label: 'Диагональ ✕',
    note: 'Ещё и на обеих больших диагоналях цифры не повторяются — они подсвечены на поле.',
  },
];

const INPUT_UI: { id: InputMode; label: string; note: string }[] = [
  { id: 'cell', label: 'Клетка → цифра', note: 'Выбери клетку, потом нажми цифру.' },
  {
    id: 'digit',
    label: 'Цифра → клетки',
    note: 'Нажми цифру — она останется выбранной, и каждое касание клетки поставит её.',
  },
];

/** Клетки на больших диагоналях — через них в диагональном варианте проходит линия. */
const ON_MAIN = Array.from({ length: CELLS }, (_, i) => ROW_OF[i] === COL_OF[i]);
const ON_ANTI = Array.from({ length: CELLS }, (_, i) => ROW_OF[i] + COL_OF[i] === 8);

const DIFFICULTY_INFO: Record<Difficulty, { name: string; about: string }> = {
  beginner: { name: 'Новичок', about: 'Только самые очевидные ходы' },
  easy: { name: 'Лёгкий', about: 'Одиночки в строках и клетках' },
  medium: { name: 'Средний', about: 'Указывающие и открытые пары' },
  hard: { name: 'Сложный', about: 'Скрытые пары и тройки' },
  expert: { name: 'Эксперт', about: 'X-крыло и XY-крыло' },
};

const MODE_INFO: Record<MistakeMode, { label: string; note: string }> = {
  off: { label: 'Не проверять', note: 'Как на бумаге: краснеют только повторы в строке, столбце или квадрате.' },
  show: { label: 'Подсвечивать', note: 'Неверная цифра сразу станет красной.' },
  limit: { label: '3 ошибки', note: 'Неверная цифра краснеет, третья ошибка — проигрыш.' },
};

const MAX_MISTAKES = 3;
const UNDO_LIMIT = 200;
/** Как часто сохранять партию, пока идёт время (секунды). */
const AUTOSAVE_EVERY = 15;

type Status = 'idle' | 'playing' | 'won' | 'lost';

const TEMPLATE = `
<div class="screen game-screen sudoku-screen">
  <header class="game-header game-header-wide">
    <div class="header-actions header-left">
      <button type="button" class="icon-btn" data-ref="back" aria-label="В меню">${ICONS.back}</button>
      <button type="button" class="icon-btn" data-ref="help" aria-label="Как играть">${ICONS.help}</button>
    </div>
    <div class="game-title brand-title">Судоку</div>
    <div class="header-actions">
      <button type="button" class="pill-btn" data-ref="newGame">${ICONS.plus}<span>Новая</span></button>
    </div>
  </header>

  <div class="game-stats sudoku-stats">
    <div class="stat">
      <span class="stat-label" data-ref="diffName">Сложность</span>
      <span class="stat-value" data-ref="puzzleNo">–</span>
    </div>
    <div class="stat stat-center" data-ref="mistakesBox" hidden>
      <span class="stat-label">Ошибки</span>
      <span class="stat-value" data-ref="mistakes">0</span>
    </div>
    <div class="stat stat-right">
      <span class="stat-label">Время</span>
      <span class="stat-value" data-ref="timer">00:00</span>
    </div>
  </div>

  <div class="board-wrap" data-ref="boardWrap">
    <div class="sudoku-board" data-ref="board" aria-label="Поле судоку"></div>
  </div>

  <div class="sudoku-tools">
    <button type="button" class="tool" data-ref="undo">${ICONS.undo}<span>Отменить</span></button>
    <button type="button" class="tool" data-ref="erase">${ICONS.erase}<span>Стереть</span></button>
    <button type="button" class="tool" data-ref="notes">
      ${ICONS.pencil}<span>Заметки</span>
    </button>
    <button type="button" class="tool" data-ref="auto">${ICONS.grid}<span>Авто</span></button>
    <button type="button" class="tool" data-ref="hint">${ICONS.bulb}<span>Подсказка</span></button>
  </div>

  <div class="numpad" data-ref="numpad"></div>

  <div class="hint-sheet" data-ref="hintSheet" hidden>
    <div class="hint-title">${ICONS.bulb}<span>Подсказка</span></div>
    <div class="hint-text" data-ref="hintText"></div>
    <div class="hint-actions">
      <button type="button" class="btn" data-ref="hintClose">Закрыть</button>
      <button type="button" class="btn primary" data-ref="hintNext">Подробнее</button>
    </div>
  </div>

  <div class="overlay" data-ref="picker" hidden>
    <div class="card picker-card">
      <h2>Новая игра</h2>
      <div class="segmented two" data-ref="variantSwitch">
        ${VARIANTS_UI.map((v) => `<button type="button" data-variant="${v.id}">${v.label}</button>`).join('')}
      </div>
      <p class="setting-note variant-note" data-ref="variantNote"></p>
      <div class="choices">
        ${DIFFICULTIES.map(
          (d) => `<button type="button" class="choice" data-diff="${d}">
            <span class="choice-main">
              <span class="choice-name">${DIFFICULTY_INFO[d].name}</span>
              <span class="choice-about">${DIFFICULTY_INFO[d].about}</span>
            </span>
            <small data-ref="count-${d}"></small>
          </button>`,
        ).join('')}
      </div>
      <!-- Редкие настройки свёрнуты: окно новой игры остаётся коротким -->
      <details class="settings-fold">
        <summary>
          <span class="fold-title">Настройки игры</span>
          <span class="fold-summary" data-ref="settingsSummary"></span>
        </summary>
        <div class="setting">
          <div class="setting-label">Проверка ошибок</div>
          <div class="segmented" data-ref="modeSwitch">
            ${MISTAKE_MODES.map((m) => `<button type="button" data-mode="${m}">${MODE_INFO[m].label}</button>`).join('')}
          </div>
          <p class="setting-note" data-ref="modeNote"></p>
        </div>
        <div class="setting">
          <div class="setting-label">Ввод</div>
          <div class="segmented two" data-ref="inputSwitch">
            ${INPUT_UI.map((m) => `<button type="button" data-input="${m.id}">${m.label}</button>`).join('')}
          </div>
          <p class="setting-note" data-ref="inputNote"></p>
        </div>
      </details>
      <div class="link-row">
        <button type="button" class="btn link" data-ref="pickerStats">Статистика</button>
        <button type="button" class="btn link" data-ref="pickerCancel">Продолжить</button>
      </div>
    </div>
  </div>

  <div class="overlay" data-ref="win" hidden>
    <div class="card">
      <h2>Судоку решено!</h2>
      <p data-ref="winStats"></p>
      <p class="win-record" data-ref="winRecord" hidden>Новый рекорд!</p>
      <button type="button" class="btn primary" data-ref="next">Следующее</button>
      <button type="button" class="btn share-btn" data-ref="share">${ICONS.share}<span>Поделиться</span></button>
      <div class="link-row">
        <button type="button" class="btn link" data-ref="otherDifficulty">Другая сложность</button>
        <button type="button" class="btn link" data-ref="winMenu">В меню</button>
      </div>
    </div>
  </div>

  <div class="overlay" data-ref="lost" hidden>
    <div class="card">
      <h2>Три ошибки</h2>
      <p>Партия окончена. Попробуешь эту задачу ещё раз?</p>
      <button type="button" class="btn primary" data-ref="retry">Начать заново</button>
      <button type="button" class="btn link" data-ref="lostNew">Другая задача</button>
      <button type="button" class="btn link" data-ref="lostMenu">В меню</button>
    </div>
  </div>

  <div class="overlay" data-ref="statsView" hidden>
    <div class="card stats-card">
      <h2>Статистика</h2>
      <div class="chips" data-ref="statsFilter">
        <button type="button" data-filter="all">Все</button>
        ${DIFFICULTIES.map((d) => `<button type="button" data-filter="${d}">${DIFFICULTY_INFO[d].name}</button>`).join('')}
      </div>
      <div class="stats-body" data-ref="statsBody"></div>
      <button type="button" class="btn" data-ref="statsClose">Закрыть</button>
    </div>
  </div>

  <div class="overlay loading" data-ref="loading" hidden>
    <div class="spinner"></div>
    <p>Создаю задачу…</p>
  </div>
</div>`;

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Длинные промежутки: «45 с», «12 мин», «3 ч 05 мин». */
function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} с`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} мин`;
  return `${Math.floor(minutes / 60)} ч ${String(minutes % 60).padStart(2, '0')} мин`;
}

type StatsFilter = Difficulty | 'all';

function statTile(label: string, value: string): string {
  return `<div class="stat-tile"><span class="stat-tile-label">${label}</span><span class="stat-tile-value">${value}</span></div>`;
}

/** Экран статистики: главная цифра, доля побед, плитки и (для «Все») таблица по уровням. */
function statsHtml(progress: SudokuProgress, filter: StatsFilter): string {
  const s: DifficultyStats = filter === 'all' ? totalStats(progress) : progress.stats[filter];
  const finished = s.solved + s.lost + s.abandoned;
  const winRate = finished ? Math.round((s.solved / finished) * 100) : null;
  const avgTime = averageTime(s);
  const avg = avgTime === null ? '—' : formatTime(avgTime);

  let html = `
    <div class="hero-stat">
      <span class="hero-value">${s.solved}</span>
      <span class="hero-label">решено из ${s.started} начатых</span>
    </div>
    <div class="meter-row">
      <div class="meter-head"><span>Доля побед</span><span>${winRate === null ? '—' : `${winRate}%`}</span></div>
      <div class="meter" role="img" aria-label="Доля побед ${winRate ?? 0}%">
        <div class="meter-fill" style="width: ${winRate ?? 0}%"></div>
      </div>
    </div>
    <div class="stat-tiles">`;
  if (filter !== 'all') {
    const best = progress.bestTime[filter];
    html += statTile('Лучшее время', best === undefined ? '—' : formatTime(best));
    html += statTile('Среднее время', avg);
  }
  html += statTile('Время в игре', formatDuration(s.playTime));
  html += statTile('Ошибок', String(s.mistakes));
  html += statTile('Подсказок', String(s.hints));
  html += statTile('Без подсказок', String(s.clean));
  html += statTile('Проиграно', String(s.lost));
  html += statTile('Брошено', String(s.abandoned));
  if (filter === 'all') {
    html += statTile('Побед подряд', String(progress.streak.current));
    html += statTile('Лучшая серия', String(progress.streak.best));
  }
  html += '</div>';

  if (filter === 'all') {
    html += `<table class="stats-table">
      <thead><tr><th>Уровень</th><th>Решено</th><th>Лучшее</th><th>Среднее</th></tr></thead><tbody>`;
    for (const d of DIFFICULTIES) {
      const ds = progress.stats[d];
      const best = progress.bestTime[d];
      const average = averageTime(ds);
      html += `<tr><td>${DIFFICULTY_INFO[d].name}</td><td>${ds.solved}</td>
        <td>${best === undefined ? '—' : formatTime(best)}</td>
        <td>${average === null ? '—' : formatTime(average)}</td></tr>`;
    }
    html += '</tbody></table><p class="stats-note">Лучшее и среднее время — по партиям без подсказок.</p>';
  }
  return html;
}

function notesHtml(mask: number): string {
  let html = '<div class="snotes">';
  for (let d = 1; d <= 9; d++) html += `<span>${mask & (1 << d) ? d : ''}</span>`;
  return `${html}</div>`;
}

/** Дать браузеру нарисовать «Создаю задачу…», прежде чем занять его генерацией. */
const letPaint = () => new Promise<void>((resolve) => setTimeout(resolve, 50));

function mount(root: HTMLElement, ctx: GameContext): GameInstance {
  root.innerHTML = TEMPLATE;
  const r = <E extends HTMLElement = HTMLElement>(name: string) => ref<E>(root, name);
  const ui = {
    back: r<HTMLButtonElement>('back'),
    help: r<HTMLButtonElement>('help'),
    newGame: r<HTMLButtonElement>('newGame'),
    diffName: r('diffName'),
    puzzleNo: r('puzzleNo'),
    mistakesBox: r('mistakesBox'),
    mistakes: r('mistakes'),
    timer: r('timer'),
    boardWrap: r('boardWrap'),
    board: r('board'),
    undo: r<HTMLButtonElement>('undo'),
    erase: r<HTMLButtonElement>('erase'),
    notes: r<HTMLButtonElement>('notes'),
    settingsSummary: r('settingsSummary'),
    auto: r<HTMLButtonElement>('auto'),
    hint: r<HTMLButtonElement>('hint'),
    numpad: r('numpad'),
    hintSheet: r('hintSheet'),
    hintText: r('hintText'),
    hintClose: r<HTMLButtonElement>('hintClose'),
    hintNext: r<HTMLButtonElement>('hintNext'),
    picker: r('picker'),
    modeSwitch: r('modeSwitch'),
    modeNote: r('modeNote'),
    variantSwitch: r('variantSwitch'),
    variantNote: r('variantNote'),
    inputSwitch: r('inputSwitch'),
    inputNote: r('inputNote'),
    pickerCancel: r<HTMLButtonElement>('pickerCancel'),
    win: r('win'),
    winStats: r('winStats'),
    winRecord: r('winRecord'),
    next: r<HTMLButtonElement>('next'),
    share: r<HTMLButtonElement>('share'),
    otherDifficulty: r<HTMLButtonElement>('otherDifficulty'),
    winMenu: r<HTMLButtonElement>('winMenu'),
    lost: r('lost'),
    retry: r<HTMLButtonElement>('retry'),
    lostNew: r<HTMLButtonElement>('lostNew'),
    lostMenu: r<HTMLButtonElement>('lostMenu'),
    loading: r('loading'),
    statsView: r('statsView'),
    statsFilter: r('statsFilter'),
    statsBody: r('statsBody'),
    statsClose: r<HTMLButtonElement>('statsClose'),
    pickerStats: r<HTMLButtonElement>('pickerStats'),
  };
  const { platform, storage } = ctx;
  if (platform.hasNativeBack) ui.back.hidden = true;

  // Поле: 9 квадратов 3×3, в каждом по 9 клеток
  const cells: HTMLElement[] = new Array(CELLS);
  for (let box = 0; box < 9; box++) {
    const boxEl = document.createElement('div');
    boxEl.className = 'sbox';
    for (const index of UNITS[18 + box]) {
      const cell = document.createElement('div');
      cell.className = 'scell';
      cell.dataset.index = String(index);
      cell.style.setProperty('--wave', String(ROW_OF[index] + COL_OF[index]));
      boxEl.append(cell);
      cells[index] = cell;
    }
    ui.board.append(boxEl);
  }
  const stopFitting = fitSquare(ui.boardWrap, ui.board, (size) =>
    ui.board.style.setProperty('--cell', `${size / 9}px`),
  );

  const numButtons: HTMLButtonElement[] = [];
  for (let d = 1; d <= 9; d++) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'num';
    button.dataset.digit = String(d);
    button.innerHTML = `<span class="num-digit">${d}</span><span class="num-left"></span>`;
    ui.numpad.append(button);
    numButtons[d] = button;
  }

  let progress: SudokuProgress = freshProgress();
  let state: rules.SudokuState | null = null;
  let status: Status = 'idle';
  let difficulty: Difficulty = 'easy';
  let number = 1;
  let variant: Variant = 'classic';
  /** Версия генератора текущей партии: начатая до обновления доигрывается со своей задачей. */
  let gen = GENERATOR_VERSION;
  let mode: MistakeMode = 'show';
  /** Режим «сначала цифра»: выбранная цифра (0 — не выбрана). */
  let armed = 0;
  let mistakes = 0;
  let selected = -1;
  let notesMode = false;
  let elapsed = 0;
  let hints = 0;
  let undoStack: { values: number[]; notes: number[] }[] = [];
  /** Открытая подсказка: stage 1 — «где искать», stage 2 — объяснение по шагам цепочки (step). */
  let hintView: { hint: Hint; stage: 1 | 2; step: number } | null = null;
  let statsFilter: StatsFilter = 'all';
  let shareText = '';
  /** Обучение и «крючки», через которые шаги узнают о действиях игрока. */
  let stopCoach: (() => void) | null = null;
  let tutorialOffered = false;
  let selectHook: ((index: number) => void) | null = null;
  let digitHook: ((index: number, digit: number) => void) | null = null;
  let busy = false;
  let destroyed = false;
  let saveTimer = 0;
  let winTimer = 0;

  const overlayOpen = () =>
    !ui.picker.hidden || !ui.win.hidden || !ui.lost.hidden || !ui.loading.hidden || !ui.statsView.hidden;
  const stats = () => progress.stats[difficulty];
  const isWrong = (s: rules.SudokuState, i: number) =>
    s.values[i] !== 0 && !rules.isGiven(s, i) && s.values[i] !== s.solution[i];

  // ---------- Отрисовка ----------

  /** Какие клетки подсветить для открытой подсказки. */
  function hintMarks() {
    const marks = { unit: new Set<number>(), pattern: new Set<number>(), elim: new Set<number>(), target: -1 };
    if (!hintView) return marks;
    const { hint, stage } = hintView;
    if (hint.kind !== 'logic') {
      marks.target = hint.cell;
      return marks;
    }
    const units = state?.geo.units ?? UNITS;
    const final = hint.steps[hint.steps.length - 1];
    if (stage === 1) {
      if (final.technique === 'nakedSingle') marks.target = hint.cell;
      else for (const c of units[final.units[0]]) marks.unit.add(c);
      return marks;
    }
    // Подсвечиваем только текущий шаг цепочки, чтобы было видно, о чём речь
    const step = hint.steps[hintView.step];
    for (const u of step.units) for (const c of units[u]) marks.unit.add(c);
    for (const c of step.pattern) marks.pattern.add(c);
    for (const e of step.eliminate) marks.elim.add(e.cell);
    if (step === final) marks.target = hint.cell;
    return marks;
  }

  function render(): void {
    const s = state;
    if (!s) return;
    const bad = rules.conflicts(s.values, s.geo);
    const marks = hintMarks();
    const showSelection = !hintView && status === 'playing';
    // В режиме «сначала цифра» подсвечиваем все клетки с выбранной цифрой
    const focus = showSelection ? armed || (selected >= 0 ? s.values[selected] : 0) : 0;
    const diagonal = s.geo.variant === 'diagonal';
    for (let i = 0; i < CELLS; i++) {
      const v = s.values[i];
      const cl = cells[i].classList;
      cl.toggle('given', rules.isGiven(s, i));
      cl.toggle('diag-main', diagonal && ON_MAIN[i]);
      cl.toggle('diag-anti', diagonal && ON_ANTI[i]);
      cl.toggle('selected', showSelection && i === selected);
      cl.toggle('peer', showSelection && selected >= 0 && s.geo.isPeer(selected, i));
      cl.toggle('same', focus !== 0 && v === focus && i !== selected);
      cl.toggle('conflict', bad[i]);
      cl.toggle('wrong', mode !== 'off' && isWrong(s, i));
      cl.toggle('hint-unit', marks.unit.has(i));
      cl.toggle('hint-pattern', marks.pattern.has(i));
      cl.toggle('hint-elim', marks.elim.has(i));
      cl.toggle('hint-target', marks.target === i);
      // Перерисовываем содержимое, только если оно поменялось
      const key = v ? `v${v}` : `n${s.notes[i]}`;
      if (cells[i].dataset.key !== key) {
        cells[i].dataset.key = key;
        if (v) cells[i].textContent = String(v);
        else cells[i].innerHTML = s.notes[i] ? notesHtml(s.notes[i]) : '';
      }
    }

    const left = rules.remaining(s.values);
    for (let d = 1; d <= 9; d++) {
      numButtons[d].classList.toggle('done', left[d] <= 0);
      numButtons[d].classList.toggle('armed', armed === d);
      const label = numButtons[d].querySelector('.num-left');
      if (label) label.textContent = left[d] > 0 ? String(left[d]) : '';
    }

    ui.notes.classList.toggle('active', notesMode);
    // В режиме заметок цифры внизу становятся «карандашными» — видно, что ставятся заметки
    ui.numpad.classList.toggle('notes-mode', notesMode);
    ui.hint.classList.toggle('active', hintView !== null);
    ui.undo.disabled = status !== 'playing' || undoStack.length === 0;
    ui.mistakesBox.hidden = mode === 'off';
    ui.mistakes.textContent = mode === 'limit' ? `${mistakes}/${MAX_MISTAKES}` : String(mistakes);
  }

  // ---------- Ходы ----------

  function snapshot(): void {
    if (!state) return;
    undoStack.push({ values: state.values.slice(), notes: state.notes.slice() });
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  }

  function afterMove(): void {
    if (!state) return;
    render();
    scheduleSave();
    if (rules.isComplete(state)) {
      win();
      return;
    }
    const v = selected >= 0 ? state.values[selected] : 0;
    const bad =
      v !== 0 && (rules.conflicts(state.values, state.geo)[selected] || (mode !== 'off' && isWrong(state, selected)));
    platform.haptic(bad ? 'error' : 'tap');
  }

  const canEdit = () => !!state && status === 'playing' && selected >= 0 && !rules.isGiven(state, selected);

  function enterDigit(digit: number): void {
    closeHint();
    if (!canEdit() || !state) return;
    snapshot();
    if (notesMode) {
      rules.toggleNote(state, selected, digit);
    } else {
      const placing = state.values[selected] !== digit;
      rules.placeDigit(state, selected, digit);
      if (placing) digitHook?.(selected, digit);
      if (placing && mode !== 'off' && digit !== state.solution[selected]) {
        mistakes++;
        stats().mistakes++;
        if (mode === 'limit' && mistakes >= MAX_MISTAKES) {
          render();
          lose();
          return;
        }
      }
    }
    afterMove();
  }

  function eraseSelected(): void {
    closeHint();
    if (!canEdit() || !state) return;
    if (!state.values[selected] && !state.notes[selected]) return;
    snapshot();
    rules.erase(state, selected);
    afterMove();
  }

  function undo(): void {
    closeHint();
    const last = undoStack.pop();
    if (!state || status !== 'playing' || !last) return;
    state.values = last.values;
    state.notes = last.notes;
    render();
    scheduleSave();
  }

  function fillNotes(): void {
    closeHint();
    if (!state || status !== 'playing') return;
    snapshot();
    rules.autoNotes(state);
    render();
    scheduleSave();
    platform.haptic('tap');
  }

  function toggleNotes(): void {
    notesMode = !notesMode;
    render();
  }

  function select(index: number): void {
    closeHint();
    if (!state || status !== 'playing') return;
    selected = index;
    render();
    selectHook?.(index);
  }

  // ---------- Обучение ----------

  function startTutorial(): void {
    if (!state || status !== 'playing') return;
    closeHint();
    stopCoach?.();
    notesMode = false;
    render();
    // Клетка для первого хода — та, что подсказала бы логика: в неё точно ставится одна цифра
    const hint = findHint(state, -1);
    const first = hint?.kind === 'logic' ? hint : null;
    const steps: CoachStep[] = [
      {
        text: 'Заполни поле цифрами от 1 до 9 так, чтобы они не повторялись ни в строке, ни в столбце, ни в квадрате 3×3.',
        target: () => ui.board,
      },
    ];
    if (first) {
      steps.push(
        {
          text: 'Выбери подсвеченную клетку — коснись её.',
          target: () => cells[first.cell],
          waitFor: (done) => {
            selectHook = (i) => i === first.cell && done();
            return () => (selectHook = null);
          },
        },
        {
          // Объяснение — то же, что дала бы подсказка (если ход простой, в один шаг)
          text: `${first.steps.length === 1 ? explainStep(first.steps[0]) : `Сюда подходит ${first.digit}.`} Нажми ${first.digit} на панели внизу.`,
          target: () => numButtons[first.digit],
          waitFor: (done) => {
            digitHook = (i, d) => i === first.cell && d === first.digit && done();
            return () => (digitHook = null);
          },
        },
      );
    }
    steps.push(
      {
        text: 'Не уверен? Включи «Заметки» и ставь маленькие цифры-кандидаты. «Авто» расставит все возможные сразу.',
        target: () => unionRect(ui.notes, ui.auto),
      },
      {
        text: 'Застрял — «Подсказка» покажет, где искать, и объяснит почему. Другая сложность и статистика — кнопка «Новая» вверху.',
        target: () => ui.hint,
      },
    );
    stopCoach = startCoach(steps, () => {
      stopCoach = null;
      ctx.markTutorialSeen();
    });
  }

  /** Новичку — обучение в первой партии (один раз). */
  function maybeStartTutorial(): void {
    if (tutorialOffered) return;
    tutorialOffered = true;
    void ctx.tutorialSeen().then((seen) => {
      if (!seen && !destroyed && totalStats(progress).solved === 0) startTutorial();
    });
  }

  function moveSelection(dRow: number, dCol: number): void {
    if (selected < 0) return select(0);
    const row = Math.min(8, Math.max(0, ROW_OF[selected] + dRow));
    const col = Math.min(8, Math.max(0, COL_OF[selected] + dCol));
    select(row * 9 + col);
  }

  // ---------- Подсказка: где искать → почему → поставить ----------

  function openHint(): void {
    if (!state || status !== 'playing') return;
    if (hintView) return advanceHint();
    const hint = findHint(state, selected);
    if (!hint) return;
    hints++;
    stats().hints++;
    hintView = { hint, stage: 1, step: 0 };
    showHintSheet();
    render();
    scheduleSave();
  }

  function advanceHint(): void {
    if (!hintView || !state) return;
    const { hint } = hintView;
    const lastStep = hint.kind === 'logic' ? hint.steps.length - 1 : 0;
    if (hintView.stage === 1 || hintView.step < lastStep) {
      if (hintView.stage === 1) hintView.stage = 2;
      else hintView.step++;
      showHintSheet();
      render();
      return;
    }
    closeHint();
    snapshot();
    selected = hint.cell;
    if (hint.kind === 'error') rules.erase(state, hint.cell);
    else rules.placeDigit(state, hint.cell, hint.digit);
    afterMove();
  }

  function closeHint(): void {
    if (!hintView) return;
    hintView = null;
    ui.hintSheet.hidden = true;
    render();
  }

  function showHintSheet(): void {
    if (!hintView) return;
    const { hint, stage } = hintView;
    let paragraphs: string[];
    let action: string;
    if (hint.kind === 'error') {
      paragraphs = [
        stage === 1
          ? 'В отмеченной клетке стоит неверная цифра — из-за неё дальше не сойдётся.'
          : 'Сотри её и продолжай: остальные цифры на поле верные.',
      ];
      action = stage === 1 ? 'Подробнее' : 'Стереть';
    } else if (hint.kind === 'reveal') {
      paragraphs = [
        stage === 1
          ? 'Дальше простыми приёмами не пройти — здесь нужен перебор вариантов.'
          : `В отмеченной клетке стоит ${hint.digit}.`,
      ];
      action = stage === 1 ? 'Показать цифру' : `Поставить ${hint.digit}`;
    } else if (stage === 1) {
      const final = hint.steps[hint.steps.length - 1];
      paragraphs = [whereText(final) + (hint.steps.length > 1 ? ' Но сначала придётся кое-что исключить.' : '')];
      action = 'Подробнее';
    } else {
      const index = hintView.step;
      const step = hint.steps[index];
      const total = hint.steps.length;
      const counter = total > 1 ? `Шаг ${index + 1} из ${total} · ` : '';
      paragraphs = [`<b>${counter}${techniqueName(step)}.</b> ${explainStep(step)}`];
      action = index < total - 1 ? 'Дальше' : `Поставить ${hint.digit}`;
    }
    ui.hintText.innerHTML = paragraphs.map((p) => `<p>${p}</p>`).join('');
    ui.hintText.scrollTop = 0;
    ui.hintNext.textContent = action;
    ui.hintSheet.hidden = false;
  }

  // ---------- Партия ----------

  async function begin(d: Difficulty, n: number, saved: SavedGame | null): Promise<void> {
    busy = true;
    ui.picker.hidden = true;
    ui.win.hidden = true;
    ui.lost.hidden = true;
    ui.loading.hidden = false;
    await letPaint();
    const v: Variant = saved ? (saved.variant ?? 'classic') : progress.settings.variant;
    const g = saved?.gen ?? GENERATOR_VERSION;
    const { puzzle, solution } = generateSudoku(d, n, v, g);
    ui.loading.hidden = true;
    busy = false;
    if (destroyed) return;

    const s = rules.createState(puzzle, solution, geometryFor(v));
    variant = v;
    gen = g;
    const savedValues = saved && decodeValues(saved.values);
    const savedNotes = saved && decodeNotes(saved.notes);
    if (savedValues && savedNotes) {
      s.values = savedValues.map((v, i) => puzzle[i] || v);
      s.notes = savedNotes.map((mask, i) => (puzzle[i] ? 0 : mask));
    }
    state = s;
    difficulty = d;
    number = n;
    mode = saved?.mode ?? progress.settings.mistakeMode;
    mistakes = saved?.mistakes ?? 0;
    elapsed = saved?.time ?? 0;
    hints = saved?.hints ?? 0;
    resetPlay();
    ui.diffName.textContent = `${DIFFICULTY_INFO[d].name}${v === 'diagonal' ? ' · диагональ' : ''}`;
    ui.puzzleNo.textContent = `№ ${n}`;
    render();
    maybeStartTutorial();
  }

  function resetPlay(): void {
    status = 'playing';
    selected = -1;
    notesMode = false;
    armed = 0;
    undoStack = [];
    hintView = null;
    ui.hintSheet.hidden = true;
    window.clearTimeout(winTimer);
    ui.board.classList.remove('solved');
    ui.timer.textContent = formatTime(elapsed);
  }

  async function startNew(d: Difficulty): Promise<void> {
    if (busy) return;
    if (state && status === 'playing') {
      const s = stats();
      if (rules.hasPlayerInput(state) || hints > 0 || mistakes > 0) {
        // Бросил начатую партию — это тоже итог, и серия побед прерывается
        s.abandoned++;
        progress.streak.current = 0;
      } else {
        // В партии не было ни одного хода — просто смотрел; не считаем ни начатой, ни брошенной
        s.started = Math.max(s.solved + s.lost + s.abandoned, s.started - 1);
      }
    }
    progress.stats[d].started++;
    const n = progress.next[d];
    progress.next[d] = n + 1;
    await begin(d, n, null);
    saveNow();
  }

  /** После проигрыша — та же задача с чистого листа. */
  function restart(): void {
    if (!state) return;
    state = rules.createState(state.puzzle, state.solution, state.geo);
    stats().started++;
    mistakes = 0;
    elapsed = 0;
    hints = 0;
    ui.lost.hidden = true;
    resetPlay();
    render();
    saveNow();
  }

  function saveNow(): void {
    window.clearTimeout(saveTimer);
    if (!state) return;
    progress.current =
      status !== 'playing'
        ? null
        : {
            gen,
            difficulty,
            number,
            values: encodeValues(state.values),
            notes: encodeNotes(state.notes),
            time: elapsed,
            hints,
            mode,
            mistakes,
            variant,
          };
    void saveProgress(storage, progress);
  }

  function scheduleSave(): void {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 1000);
  }

  function win(): void {
    if (stopCoach) {
      stopCoach();
      stopCoach = null;
      ctx.markTutorialSeen();
    }
    status = 'won';
    hintView = null;
    ui.hintSheet.hidden = true;
    platform.haptic('success');
    const s = stats();
    s.solved++;
    s.solveTime += elapsed;
    if (hints === 0) {
      s.clean++;
      s.cleanTime += elapsed;
    }
    progress.streak.current++;
    progress.streak.best = Math.max(progress.streak.best, progress.streak.current);
    const best = progress.bestTime[difficulty];
    // Рекорд засчитываем только без подсказок
    const record = hints === 0 && (best === undefined || elapsed < best);
    if (record) progress.bestTime[difficulty] = elapsed;
    saveNow();
    render();
    ui.board.classList.add('solved');

    const parts = [`Время: ${formatTime(elapsed)}`];
    if (hints) parts.push(`подсказок: ${hints}`);
    if (mode !== 'off' && mistakes) parts.push(`ошибок: ${mistakes}`);
    ui.winStats.textContent = parts.join(' · ');
    ui.winRecord.hidden = !record;
    shareText =
      `🔢 Решил ${variant === 'diagonal' ? 'диагональное ' : ''}судоку «${DIFFICULTY_INFO[difficulty].name}» № ${number} за ${formatTime(elapsed)}` +
      `${hints ? '' : ' без подсказок'}${record ? ' — мой рекорд!' : '.'} Сможешь быстрее? Играй в «Котоломки»:`;
    winTimer = window.setTimeout(() => {
      if (status === 'won') ui.win.hidden = false;
    }, 1100);
  }

  function lose(): void {
    status = 'lost';
    hintView = null;
    ui.hintSheet.hidden = true;
    platform.haptic('error');
    stats().lost++;
    progress.streak.current = 0;
    saveNow();
    render();
    ui.lost.hidden = false;
  }

  /** Переключатели в окне новой игры: вариант, проверка ошибок, способ ввода. */
  function renderModeSwitch(): void {
    const { mistakeMode, variant: v, inputMode } = progress.settings;
    const mark = (box: HTMLElement, attr: string, value: string) => {
      for (const button of box.querySelectorAll<HTMLElement>(`[data-${attr}]`)) {
        button.classList.toggle('active', button.dataset[attr] === value);
      }
    };
    mark(ui.modeSwitch, 'mode', mistakeMode);
    mark(ui.variantSwitch, 'variant', v);
    mark(ui.inputSwitch, 'input', inputMode);
    ui.modeNote.textContent = MODE_INFO[mistakeMode].note;
    ui.variantNote.textContent = VARIANTS_UI.find((x) => x.id === v)?.note ?? '';
    ui.inputNote.textContent = INPUT_UI.find((x) => x.id === inputMode)?.note ?? '';
    // Коротко о текущих настройках — видно, даже когда блок свёрнут
    const modeShort = { off: 'без проверки', show: 'ошибки подсвечены', limit: '3 ошибки' }[mistakeMode];
    ui.settingsSummary.textContent = `${modeShort} · ${inputMode === 'cell' ? 'клетка → цифра' : 'цифра → клетки'}`;
  }

  /** Режим «сначала цифра» включён (во время обучения — всегда обычный ввод). */
  const digitFirst = () => progress.settings.inputMode === 'digit' && !stopCoach;

  function openPicker(): void {
    closeHint();
    for (const d of DIFFICULTIES) {
      const solvedCount = progress.stats[d].solved;
      r(`count-${d}`).textContent = solvedCount ? `Решено: ${solvedCount}` : '';
    }
    renderModeSwitch();
    ui.pickerCancel.hidden = status !== 'playing';
    ui.win.hidden = true;
    ui.lost.hidden = true;
    ui.picker.hidden = false;
  }

  function renderStatsView(): void {
    for (const button of ui.statsFilter.querySelectorAll<HTMLElement>('[data-filter]')) {
      button.classList.toggle('active', button.dataset.filter === statsFilter);
    }
    ui.statsBody.innerHTML = statsHtml(progress, statsFilter);
  }

  function openStats(): void {
    closeHint();
    renderStatsView();
    ui.statsView.hidden = false;
  }

  // ---------- События ----------

  ui.board.addEventListener('pointerdown', (e) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('.scell');
    if (!cell) return;
    e.preventDefault();
    const index = Number(cell.dataset.index);
    if (digitFirst() && state && status === 'playing') {
      // Касание открытой цифры выбирает её; касание своей клетки ставит выбранную цифру
      if (rules.isGiven(state, index)) {
        armed = state.values[index];
        select(index);
        return;
      }
      if (armed) {
        select(index);
        enterDigit(armed);
        return;
      }
    }
    select(index);
  });
  ui.numpad.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('.num');
    if (!button) return;
    const digit = Number(button.dataset.digit);
    if (digitFirst()) {
      armed = armed === digit ? 0 : digit;
      platform.haptic('tap');
      render();
      return;
    }
    enterDigit(digit);
  });
  ui.undo.addEventListener('click', undo);
  ui.erase.addEventListener('click', eraseSelected);
  ui.notes.addEventListener('click', toggleNotes);
  ui.auto.addEventListener('click', fillNotes);
  ui.hint.addEventListener('click', openHint);
  ui.hintNext.addEventListener('click', advanceHint);
  ui.hintClose.addEventListener('click', closeHint);
  ui.newGame.addEventListener('click', openPicker);
  ui.help.addEventListener('click', startTutorial);
  ui.pickerStats.addEventListener('click', openStats);
  ui.statsClose.addEventListener('click', () => {
    ui.statsView.hidden = true;
  });
  // Касание мимо карточки тоже закрывает статистику
  ui.statsView.addEventListener('click', (e) => {
    if (e.target === ui.statsView) ui.statsView.hidden = true;
  });
  ui.statsFilter.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-filter]');
    if (!button) return;
    statsFilter = button.dataset.filter as StatsFilter;
    renderStatsView();
  });
  ui.back.addEventListener('click', () => ctx.exit());
  ui.winMenu.addEventListener('click', () => ctx.exit());
  ui.lostMenu.addEventListener('click', () => ctx.exit());
  ui.next.addEventListener('click', () => void startNew(difficulty));
  ui.share.addEventListener('click', () => ctx.share(shareText));
  ui.otherDifficulty.addEventListener('click', openPicker);
  ui.retry.addEventListener('click', restart);
  ui.lostNew.addEventListener('click', openPicker);
  ui.pickerCancel.addEventListener('click', () => {
    ui.picker.hidden = true;
  });
  ui.picker.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const choice = target.closest<HTMLElement>('[data-diff]');
    if (choice) return void startNew(choice.dataset.diff as Difficulty);
    const modeButton = target.closest<HTMLElement>('[data-mode]');
    if (modeButton) {
      progress.settings.mistakeMode = modeButton.dataset.mode as MistakeMode;
      renderModeSwitch();
      void saveProgress(storage, progress);
      return;
    }
    const variantButton = target.closest<HTMLElement>('[data-variant]');
    if (variantButton) {
      progress.settings.variant = variantButton.dataset.variant as Variant;
      renderModeSwitch();
      void saveProgress(storage, progress);
      return;
    }
    const inputButton = target.closest<HTMLElement>('[data-input]');
    if (inputButton) {
      progress.settings.inputMode = inputButton.dataset.input as InputMode;
      armed = 0;
      renderModeSwitch();
      render();
      void saveProgress(storage, progress);
    }
  });

  // Клавиатура — для игры на компьютере
  const onKey = (e: KeyboardEvent) => {
    if (!state || overlayOpen()) return;
    if (e.key >= '1' && e.key <= '9') enterDigit(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') eraseSelected();
    else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') undo();
    else if (e.code === 'KeyN') toggleNotes();
    else if (e.key === 'Escape') closeHint();
    else if (e.key === 'ArrowUp') moveSelection(-1, 0);
    else if (e.key === 'ArrowDown') moveSelection(1, 0);
    else if (e.key === 'ArrowLeft') moveSelection(0, -1);
    else if (e.key === 'ArrowRight') moveSelection(0, 1);
    else return;
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey);

  // Свернули Telegram или переключились на другую вкладку — сохраняемся
  const onVisibility = () => {
    if (document.hidden) saveNow();
  };
  document.addEventListener('visibilitychange', onVisibility);

  const timerId = window.setInterval(() => {
    if (!state || status !== 'playing' || document.hidden || overlayOpen()) return;
    elapsed++;
    stats().playTime++;
    ui.timer.textContent = formatTime(elapsed);
    if (elapsed % AUTOSAVE_EVERY === 0) saveNow();
  }, 1000);

  void loadProgress(storage).then((saved) => {
    if (destroyed) return;
    progress = saved;
    if (saved.current) void begin(saved.current.difficulty, saved.current.number, saved.current);
    else openPicker();
  });

  // Только при разработке: в консоли браузера __sudoku.solve() или __sudoku.almost()
  if (import.meta.env.DEV) {
    Object.assign(window, {
      __sudoku: {
        solve() {
          if (!state || status !== 'playing') return;
          snapshot();
          state.values = state.solution.slice();
          afterMove();
        },
        almost() {
          if (!state || status !== 'playing') return;
          const s = state;
          const last = s.values.findIndex((v, i) => v !== s.solution[i]);
          s.values = s.solution.map((v, i) => (i === last ? 0 : v));
          selected = last;
          render();
        },
      },
    });
  }

  return {
    destroy() {
      if (state && status === 'playing') saveNow();
      destroyed = true;
      stopCoach?.();
      window.clearInterval(timerId);
      window.clearTimeout(saveTimer);
      window.clearTimeout(winTimer);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVisibility);
      stopFitting();
      if (import.meta.env.DEV) Reflect.deleteProperty(window, '__sudoku');
    },
  };
}

export const sudoku: GameInfo = {
  id: 'sudoku',
  title: 'Судоку',
  tagline: 'Пять честных уровней и подсказки, которые учат',
  icon: '🔢',
  async progressLabel(storage) {
    const progress = await loadProgress(storage);
    if (progress.current) return 'Продолжить';
    const total = totalStats(progress).solved;
    return total ? `Решено: ${total}` : null;
  },
  mount,
};
