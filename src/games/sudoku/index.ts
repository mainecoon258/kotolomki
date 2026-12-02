import { fitSquare, ref } from '../../shell/dom';
import { ICONS } from '../../shell/icons';
import type { GameContext, GameInfo, GameInstance } from '../types';
import { DIFFICULTIES, generateSudoku, type Difficulty } from './generator';
import { CELLS, COL_OF, ROW_OF, isPeer } from './grid';
import {
  decodeNotes,
  decodeValues,
  encodeNotes,
  encodeValues,
  freshProgress,
  loadProgress,
  saveProgress,
  type SavedGame,
  type SudokuProgress,
} from './progress';
import * as rules from './state';

const DIFFICULTY_NAME: Record<Difficulty, string> = { easy: 'Лёгкий', medium: 'Средний', hard: 'Сложный' };
const UNDO_LIMIT = 200;
/** Как часто сохранять партию, пока идёт время (секунды). */
const AUTOSAVE_EVERY = 15;

const TEMPLATE = `
<div class="screen game-screen sudoku-screen">
  <header class="game-header">
    <button type="button" class="icon-btn" data-ref="back" aria-label="В меню">${ICONS.back}</button>
    <div class="game-title brand-title">Судоку</div>
    <button type="button" class="icon-btn" data-ref="newGame" aria-label="Новая игра">${ICONS.plus}</button>
  </header>

  <div class="game-stats">
    <div class="stat">
      <span class="stat-label" data-ref="diffName">Сложность</span>
      <span class="stat-value" data-ref="puzzleNo">–</span>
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
      ${ICONS.pencil}<span>Заметки</span><span class="tool-badge" data-ref="notesBadge">ВЫКЛ</span>
    </button>
    <button type="button" class="tool" data-ref="hint">${ICONS.bulb}<span>Подсказка</span></button>
  </div>

  <div class="numpad" data-ref="numpad"></div>

  <div class="overlay" data-ref="picker" hidden>
    <div class="card">
      <h2>Новая игра</h2>
      <p>Выбери сложность</p>
      ${DIFFICULTIES.map(
        (d) => `<button type="button" class="btn choice" data-diff="${d}">
          <span>${DIFFICULTY_NAME[d]}</span><small data-ref="count-${d}"></small>
        </button>`,
      ).join('')}
      <button type="button" class="btn link" data-ref="pickerCancel">Продолжить текущую</button>
    </div>
  </div>

  <div class="overlay" data-ref="win" hidden>
    <div class="card">
      <h2>Судоку решено!</h2>
      <p data-ref="winStats"></p>
      <p class="win-record" data-ref="winRecord" hidden>Новый рекорд!</p>
      <button type="button" class="btn primary" data-ref="next">Следующее</button>
      <button type="button" class="btn link" data-ref="otherDifficulty">Другая сложность</button>
      <button type="button" class="btn link" data-ref="toMenu">В меню</button>
    </div>
  </div>
</div>`;

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function notesHtml(mask: number): string {
  let html = '<div class="snotes">';
  for (let d = 1; d <= 9; d++) html += `<span>${mask & (1 << d) ? d : ''}</span>`;
  return `${html}</div>`;
}

function mount(root: HTMLElement, ctx: GameContext): GameInstance {
  root.innerHTML = TEMPLATE;
  const ui = {
    back: ref<HTMLButtonElement>(root, 'back'),
    newGame: ref<HTMLButtonElement>(root, 'newGame'),
    diffName: ref(root, 'diffName'),
    puzzleNo: ref(root, 'puzzleNo'),
    timer: ref(root, 'timer'),
    boardWrap: ref(root, 'boardWrap'),
    board: ref(root, 'board'),
    undo: ref<HTMLButtonElement>(root, 'undo'),
    erase: ref<HTMLButtonElement>(root, 'erase'),
    notes: ref<HTMLButtonElement>(root, 'notes'),
    notesBadge: ref(root, 'notesBadge'),
    hint: ref<HTMLButtonElement>(root, 'hint'),
    numpad: ref(root, 'numpad'),
    picker: ref(root, 'picker'),
    pickerCancel: ref<HTMLButtonElement>(root, 'pickerCancel'),
    win: ref(root, 'win'),
    winStats: ref(root, 'winStats'),
    winRecord: ref(root, 'winRecord'),
    next: ref<HTMLButtonElement>(root, 'next'),
    otherDifficulty: ref<HTMLButtonElement>(root, 'otherDifficulty'),
    toMenu: ref<HTMLButtonElement>(root, 'toMenu'),
  };
  const { platform, storage } = ctx;
  if (platform.hasNativeBack) ui.back.style.visibility = 'hidden';

  // Поле: 9 квадратов 3×3, в каждом по 9 клеток
  const cells: HTMLElement[] = new Array(CELLS);
  for (let box = 0; box < 9; box++) {
    const boxEl = document.createElement('div');
    boxEl.className = 'sbox';
    for (let k = 0; k < 9; k++) {
      const row = Math.floor(box / 3) * 3 + Math.floor(k / 3);
      const col = (box % 3) * 3 + (k % 3);
      const index = row * 9 + col;
      const cell = document.createElement('div');
      cell.className = 'scell';
      cell.dataset.index = String(index);
      cell.style.setProperty('--wave', String(row + col));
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
  let difficulty: Difficulty = 'easy';
  let number = 1;
  let selected = -1;
  let notesMode = false;
  let solved = false;
  let elapsed = 0;
  let hints = 0;
  let undoStack: { values: number[]; notes: number[] }[] = [];
  let destroyed = false;
  let saveTimer = 0;
  let winTimer = 0;

  const overlayOpen = () => !ui.picker.hidden || !ui.win.hidden;

  function render(): void {
    const s = state;
    if (!s) return;
    const bad = rules.conflicts(s.values);
    const focus = selected >= 0 ? s.values[selected] : 0;
    for (let i = 0; i < CELLS; i++) {
      const v = s.values[i];
      const cell = cells[i];
      cell.classList.toggle('given', rules.isGiven(s, i));
      cell.classList.toggle('selected', i === selected);
      cell.classList.toggle('peer', selected >= 0 && isPeer(selected, i));
      cell.classList.toggle('same', focus !== 0 && v === focus && i !== selected);
      cell.classList.toggle('conflict', bad[i]);
      // Перерисовываем содержимое, только если оно поменялось
      const key = v ? `v${v}` : `n${s.notes[i]}`;
      if (cell.dataset.key !== key) {
        cell.dataset.key = key;
        if (v) cell.textContent = String(v);
        else cell.innerHTML = s.notes[i] ? notesHtml(s.notes[i]) : '';
      }
    }

    const left = rules.remaining(s.values);
    for (let d = 1; d <= 9; d++) {
      numButtons[d].classList.toggle('done', left[d] <= 0);
      const label = numButtons[d].querySelector('.num-left');
      if (label) label.textContent = left[d] > 0 ? String(left[d]) : '';
    }

    ui.notes.classList.toggle('active', notesMode);
    ui.notesBadge.textContent = notesMode ? 'ВКЛ' : 'ВЫКЛ';
    ui.undo.disabled = solved || undoStack.length === 0;
  }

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
    const conflict = selected >= 0 && state.values[selected] !== 0 && rules.conflicts(state.values)[selected];
    platform.haptic(conflict ? 'error' : 'tap');
  }

  function canEdit(): boolean {
    return !!state && !solved && selected >= 0 && !rules.isGiven(state, selected);
  }

  function enterDigit(digit: number): void {
    if (!canEdit() || !state) return;
    snapshot();
    if (notesMode) rules.toggleNote(state, selected, digit);
    else rules.placeDigit(state, selected, digit);
    afterMove();
  }

  function eraseSelected(): void {
    if (!canEdit() || !state) return;
    if (!state.values[selected] && !state.notes[selected]) return;
    snapshot();
    rules.erase(state, selected);
    afterMove();
  }

  function undo(): void {
    const last = undoStack.pop();
    if (!state || solved || !last) return;
    state.values = last.values;
    state.notes = last.notes;
    render();
    scheduleSave();
  }

  function useHint(): void {
    if (!state || solved) return;
    const target = rules.hintTarget(state, selected);
    if (target < 0) return;
    snapshot();
    hints++;
    selected = target;
    rules.placeDigit(state, target, state.solution[target]);
    afterMove();
  }

  function toggleNotes(): void {
    notesMode = !notesMode;
    render();
  }

  function select(index: number): void {
    if (!state || solved) return;
    selected = index;
    render();
  }

  function moveSelection(dRow: number, dCol: number): void {
    if (selected < 0) return select(0);
    const row = Math.min(8, Math.max(0, ROW_OF[selected] + dRow));
    const col = Math.min(8, Math.max(0, COL_OF[selected] + dCol));
    select(row * 9 + col);
  }

  function begin(d: Difficulty, n: number, saved: SavedGame | null): void {
    const { puzzle, solution } = generateSudoku(d, n);
    const s = rules.createState(puzzle, solution);
    const savedValues = saved && decodeValues(saved.values);
    const savedNotes = saved && decodeNotes(saved.notes);
    if (savedValues && savedNotes) {
      s.values = savedValues.map((v, i) => puzzle[i] || v);
      s.notes = savedNotes.map((mask, i) => (puzzle[i] ? 0 : mask));
    }
    state = s;
    difficulty = d;
    number = n;
    elapsed = saved?.time ?? 0;
    hints = saved?.hints ?? 0;
    selected = -1;
    notesMode = false;
    solved = false;
    undoStack = [];
    window.clearTimeout(winTimer);
    ui.board.classList.remove('solved');
    ui.win.hidden = true;
    ui.picker.hidden = true;
    ui.diffName.textContent = DIFFICULTY_NAME[d];
    ui.puzzleNo.textContent = `№ ${n}`;
    ui.timer.textContent = formatTime(elapsed);
    render();
  }

  function startNew(d: Difficulty): void {
    const n = progress.next[d];
    progress.next[d] = n + 1;
    begin(d, n, null);
    saveNow();
  }

  function saveNow(): void {
    window.clearTimeout(saveTimer);
    if (!state) return;
    progress.current = solved
      ? null
      : {
          difficulty,
          number,
          values: encodeValues(state.values),
          notes: encodeNotes(state.notes),
          time: elapsed,
          hints,
        };
    void saveProgress(storage, progress);
  }

  function scheduleSave(): void {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 1000);
  }

  function win(): void {
    solved = true;
    selected = -1;
    platform.haptic('success');
    progress.solved[difficulty]++;
    const best = progress.bestTime[difficulty];
    // Рекорд засчитываем только без подсказок
    const record = hints === 0 && (best === undefined || elapsed < best);
    if (record) progress.bestTime[difficulty] = elapsed;
    saveNow();
    render();
    ui.board.classList.add('solved');

    const parts = [`Время: ${formatTime(elapsed)}`];
    if (hints) parts.push(`подсказок: ${hints}`);
    ui.winStats.textContent = parts.join(' · ');
    ui.winRecord.hidden = !record;
    winTimer = window.setTimeout(() => {
      if (solved) ui.win.hidden = false;
    }, 1100);
  }

  function openPicker(): void {
    for (const d of DIFFICULTIES) {
      const solvedCount = progress.solved[d];
      ref(ui.picker, `count-${d}`).textContent = solvedCount ? `Решено: ${solvedCount}` : '';
    }
    ui.pickerCancel.hidden = !state || solved;
    ui.win.hidden = true;
    ui.picker.hidden = false;
  }

  // ---------- События ----------

  ui.board.addEventListener('pointerdown', (e) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('.scell');
    if (!cell) return;
    e.preventDefault();
    select(Number(cell.dataset.index));
  });
  ui.numpad.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('.num');
    if (button) enterDigit(Number(button.dataset.digit));
  });
  ui.undo.addEventListener('click', undo);
  ui.erase.addEventListener('click', eraseSelected);
  ui.notes.addEventListener('click', toggleNotes);
  ui.hint.addEventListener('click', useHint);
  ui.newGame.addEventListener('click', openPicker);
  ui.back.addEventListener('click', () => ctx.exit());
  ui.toMenu.addEventListener('click', () => ctx.exit());
  ui.next.addEventListener('click', () => startNew(difficulty));
  ui.otherDifficulty.addEventListener('click', openPicker);
  ui.pickerCancel.addEventListener('click', () => {
    ui.picker.hidden = true;
  });
  ui.picker.addEventListener('click', (e) => {
    const choice = (e.target as HTMLElement).closest<HTMLElement>('[data-diff]');
    if (choice) startNew(choice.dataset.diff as Difficulty);
  });

  // Клавиатура — для игры на компьютере
  const onKey = (e: KeyboardEvent) => {
    if (!state || overlayOpen()) return;
    if (e.key >= '1' && e.key <= '9') enterDigit(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') eraseSelected();
    else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') undo();
    else if (e.code === 'KeyN') toggleNotes();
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
    if (!state || solved || document.hidden || overlayOpen()) return;
    elapsed++;
    ui.timer.textContent = formatTime(elapsed);
    if (elapsed % AUTOSAVE_EVERY === 0) saveNow();
  }, 1000);

  void loadProgress(storage).then((saved) => {
    if (destroyed) return;
    progress = saved;
    if (saved.current) begin(saved.current.difficulty, saved.current.number, saved.current);
    else openPicker();
  });

  // Только при разработке: в консоли браузера __sudoku.solve() или __sudoku.almost()
  if (import.meta.env.DEV) {
    Object.assign(window, {
      __sudoku: {
        solve() {
          if (!state || solved) return;
          snapshot();
          state.values = state.solution.slice();
          afterMove();
        },
        almost() {
          if (!state || solved) return;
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
      if (state && !solved) saveNow();
      destroyed = true;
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
  tagline: 'Классика: цифры 1–9 без повторов',
  icon: '🔢',
  async progressLabel(storage) {
    const progress = await loadProgress(storage);
    if (progress.current) return 'Продолжить';
    const total = DIFFICULTIES.reduce((sum, d) => sum + progress.solved[d], 0);
    return total ? `Решено: ${total}` : null;
  },
  mount,
};
