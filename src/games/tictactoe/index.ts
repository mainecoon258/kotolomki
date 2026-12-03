import { startCoach, type CoachStep } from '../../shell/coach';
import { ref } from '../../shell/dom';
import { ICONS } from '../../shell/icons';
import { plural } from '../../shell/plural';
import { formatDuration } from '../../shell/time';
import type { GameContext, GameInfo, GameInstance } from '../types';
import {
  BOARD,
  LEVELS,
  O,
  X,
  chooseMove,
  emptyBoard,
  other,
  outcome,
  replay,
  turnOf,
  type Cell,
  type Level,
  type Mark,
  type Size,
} from './logic';
import {
  OPPONENTS,
  freshProgress,
  friendGames,
  loadProgress,
  saveProgress,
  totalStats,
  type Opponent,
  type TicTacToeProgress,
} from './progress';

const OPPONENT_NAME: Record<Opponent, string> = {
  kitten: 'Котёнок',
  cat: 'Кот',
  wise: 'Мудрый кот',
  friend: 'Друг рядом',
};
/** «Победа над …» */
const OPPONENT_INSTR: Record<Level, string> = {
  kitten: 'котёнком',
  cat: 'котом',
  wise: 'мудрым котом',
};
const LINE_WORD: Record<Size, string> = { small: 'Три', big: 'Пять' };
const LINE_MARKS: Record<Size, string> = { small: 'три знака', big: 'пять знаков' };

/** Крестик и нолик рисуются линиями — при появлении «пишутся» как ручкой. */
const X_SVG =
  '<svg class="mark mark-x" viewBox="0 0 100 100" aria-hidden="true">' +
  '<path pathLength="1" d="M26 26L74 74"/><path pathLength="1" d="M74 26L26 74"/></svg>';
const O_SVG =
  '<svg class="mark mark-o" viewBox="0 0 100 100" aria-hidden="true"><circle pathLength="1" cx="50" cy="50" r="26"/></svg>';
const markSvg = (m: Mark) => (m === X ? X_SVG : O_SVG);

/** Расстояние между полем, строкой статуса и кнопками (как у .ttt-stage в CSS). */
const STAGE_GAP = 14;

/** Сколько «думает» кот перед ходом (мс) — чтобы ход было видно. */
const CAT_DELAY: Record<Size, number> = { small: 550, big: 650 };

type Status = 'playing' | 'over';

const TEMPLATE = `
<div class="screen game-screen ttt-screen">
  <header class="game-header game-header-wide">
    <div class="header-actions header-left">
      <button type="button" class="icon-btn" data-ref="back" aria-label="В меню">${ICONS.back}</button>
      <button type="button" class="icon-btn" data-ref="help" aria-label="Как играть">${ICONS.help}</button>
    </div>
    <div class="game-title brand-title">Крестики-нолики</div>
    <div class="header-actions">
      <button type="button" class="pill-btn" data-ref="newGame" aria-label="Новая игра">${ICONS.plus}<span>Новая</span></button>
    </div>
  </header>

  <div class="game-stats stats-three ttt-score" data-ref="score">
    <div class="stat ttt-side" data-ref="sideX">
      <span class="stat-label" data-ref="nameX">Ты</span>
      <span class="stat-value"><span class="ttt-mini">${X_SVG}</span><span data-ref="scoreX">0</span></span>
    </div>
    <div class="stat stat-center">
      <span class="stat-label">Ничьи</span>
      <span class="stat-value" data-ref="scoreDraw">0</span>
    </div>
    <div class="stat stat-right ttt-side" data-ref="sideO">
      <span class="stat-label" data-ref="nameO">Котёнок</span>
      <span class="stat-value"><span data-ref="scoreO">0</span><span class="ttt-mini">${O_SVG}</span></span>
    </div>
  </div>

  <div class="board-wrap" data-ref="boardWrap">
    <div class="ttt-stage">
      <div class="ttt-board" data-ref="board" role="grid" aria-label="Поле"></div>
      <p class="ttt-status" data-ref="status" aria-live="polite"></p>
      <div class="ttt-actions" data-ref="actions">
        <button type="button" class="btn primary" data-ref="again">Ещё партия</button>
        <button type="button" class="btn share-icon" data-ref="share" aria-label="Поделиться">${ICONS.share}</button>
      </div>
    </div>
  </div>

  <div class="overlay" data-ref="picker" hidden>
    <div class="card picker-card">
      <h2>Новая игра</h2>
      <div class="setting">
        <div class="setting-label">Поле</div>
        <div class="segmented two ttt-sizes" data-ref="sizeSwitch">
          <button type="button" data-size="small"><b>3×3</b><small>три в ряд</small></button>
          <button type="button" data-size="big"><b>10×10</b><small>пять в ряд</small></button>
        </div>
      </div>
      <div class="setting-label ttt-opp-label">Соперник</div>
      <div class="choices">
        ${OPPONENTS.map(
          (o) => `<button type="button" class="choice" data-opp="${o}">
            <span class="choice-main">
              <span class="choice-name">${OPPONENT_NAME[o]}</span>
              <span class="choice-about" data-ref="about-${o}"></span>
            </span>
            <small data-ref="count-${o}"></small>
          </button>`,
        ).join('')}
      </div>
      <div class="link-row">
        <button type="button" class="btn link" data-ref="pickerStats">Статистика</button>
        <button type="button" class="btn link" data-ref="pickerCancel">Продолжить</button>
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

function aboutOpponent(o: Opponent, size: Size): string {
  switch (o) {
    case 'kitten':
      return 'Только учится — часто зевает';
    case 'cat':
      return 'Играет внимательно, но ошибается';
    case 'wise':
      return size === 'small' ? 'На 3×3 не проигрывает никогда' : 'Думает на ход вперёд за обоих';
    case 'friend':
      return 'Вдвоём на одном телефоне, по очереди';
  }
}

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

function statTile(label: string, value: string): string {
  return `<div class="stat-tile"><span class="stat-tile-label">${label}</span><span class="stat-tile-value">${value}</span></div>`;
}

function statsHtml(progress: TicTacToeProgress): string {
  const t = totalStats(progress);
  const games = t.won + t.drawn + t.lost + t.abandoned;
  const winRate = games ? Math.round((t.won / games) * 100) : null;
  let html = `
    <div class="hero-stat">
      <span class="hero-value">${t.won}</span>
      <span class="hero-label">${plural(t.won, ['победа', 'победы', 'побед'])} над котами из ${games} ${plural(games, ['партии', 'партий', 'партий'])}</span>
    </div>
    <div class="meter-row">
      <div class="meter-head"><span>Доля побед</span><span>${winRate === null ? '—' : `${winRate}%`}</span></div>
      <div class="meter" role="img" aria-label="Доля побед ${winRate ?? 0}%">
        <div class="meter-fill" style="width: ${winRate ?? 0}%"></div>
      </div>
    </div>
    <div class="stat-tiles">`;
  html += statTile('Ничьих', String(t.drawn));
  html += statTile('Поражений', String(t.lost));
  html += statTile('Брошено', String(t.abandoned));
  html += statTile('С другом', String(friendGames(progress)));
  html += statTile('Время в игре', formatDuration(progress.playTime));
  html += '</div>';
  // Победы по соперникам и полям; ничьи и поражения — общими плитками выше (так таблица влезает в узкий экран)
  html += `<table class="stats-table">
    <thead><tr><th>Побед над</th><th>Поле 3×3</th><th>10×10</th></tr></thead><tbody>`;
  for (const l of LEVELS) {
    html += `<tr><td>${capitalize(OPPONENT_INSTR[l])}</td><td>${progress.stats.small[l].won}</td><td>${progress.stats.big[l].won}</td></tr>`;
  }
  html += '</tbody></table>';
  return `${html}<p class="stats-note">Партии с другом в победы и поражения не входят.</p>`;
}

function mount(root: HTMLElement, ctx: GameContext): GameInstance {
  root.innerHTML = TEMPLATE;
  const r = <E extends HTMLElement = HTMLElement>(name: string) => ref<E>(root, name);
  const ui = {
    back: r<HTMLButtonElement>('back'),
    help: r<HTMLButtonElement>('help'),
    newGame: r<HTMLButtonElement>('newGame'),
    score: r('score'),
    sideX: r('sideX'),
    sideO: r('sideO'),
    nameX: r('nameX'),
    nameO: r('nameO'),
    scoreX: r('scoreX'),
    scoreO: r('scoreO'),
    scoreDraw: r('scoreDraw'),
    boardWrap: r('boardWrap'),
    board: r('board'),
    status: r('status'),
    actions: r('actions'),
    again: r<HTMLButtonElement>('again'),
    share: r<HTMLButtonElement>('share'),
    picker: r('picker'),
    sizeSwitch: r('sizeSwitch'),
    pickerStats: r<HTMLButtonElement>('pickerStats'),
    pickerCancel: r<HTMLButtonElement>('pickerCancel'),
    statsView: r('statsView'),
    statsBody: r('statsBody'),
    statsClose: r<HTMLButtonElement>('statsClose'),
  };
  const { platform, storage } = ctx;
  if (platform.hasNativeBack) ui.back.hidden = true;

  let progress: TicTacToeProgress = freshProgress();
  let size: Size = 'small';
  let opponent: Opponent = 'kitten';
  let starter: Mark = X;
  let board: Cell[] = emptyBoard(size);
  let moves: number[] = [];
  let status: Status = 'playing';
  let winCells = new Set<number>();
  let cells: HTMLElement[] = [];
  /** Размер поля в окне выбора (можно переключать, не начиная игру). */
  let pickerSize: Size = size;
  let shareText = '';
  let destroyed = false;
  /** Пока сохранение не прочитано, ничего не записываем — иначе затрём прогресс пустым. */
  let loaded = false;
  let catTimer = 0;
  let saveTimer = 0;
  let stopCoach: (() => void) | null = null;
  let tutorialOffered = false;

  const vsCat = () => opponent !== 'friend';
  const level = () => opponent as Level;
  const turn = () => turnOf(board, starter);
  /** Сейчас ход кота (игрок против кота — всегда крестики). */
  const catsTurn = () => vsCat() && status === 'playing' && turn() === O;
  const overlayOpen = () => !ui.picker.hidden || !ui.statsView.hidden;
  const playerMoved = () => moves.some((_, k) => (k % 2 === 0 ? starter : other(starter)) === X);

  // ---------- Поле на экране ----------

  function buildBoard(): void {
    const { n } = BOARD[size];
    ui.board.innerHTML = '';
    ui.board.style.setProperty('--n', String(n));
    ui.board.classList.toggle('big', size === 'big');
    cells = [];
    for (let i = 0; i < n * n; i++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'tcell';
      cell.dataset.i = String(i);
      cell.setAttribute('aria-label', `Клетка ${Math.floor(i / n) + 1}-${(i % n) + 1}`);
      ui.board.append(cell);
      cells.push(cell);
    }
    layout();
  }

  /** Клетки как можно крупнее, но чтобы поле целиком влезло в свободное место. */
  function layout(): void {
    const { n } = BOARD[size];
    const rect = ui.boardWrap.getBoundingClientRect();
    // Под полем — строка статуса и кнопки: поле вместе с ними стоит по центру
    const height = rect.height - ui.status.offsetHeight - ui.actions.offsetHeight - STAGE_GAP * 2;
    const gap = size === 'small' ? 8 : rect.width < 360 ? 2 : 3;
    const max = size === 'small' ? 104 : 46;
    const cell = Math.floor(Math.min((rect.width - gap * (n - 1)) / n, (height - gap * (n - 1)) / n, max));
    if (cell <= 0) return;
    ui.board.style.setProperty('--cell', `${cell}px`);
    ui.board.style.setProperty('--gap', `${gap}px`);
  }
  const observer = new ResizeObserver(layout);
  observer.observe(ui.boardWrap);

  function renderCell(i: number, fresh = false): void {
    const el = cells[i];
    const mark = board[i];
    el.className = 'tcell';
    if (mark) el.classList.add('taken', mark === X ? 'x' : 'o');
    if (fresh) el.classList.add('fresh');
    if (winCells.has(i)) el.classList.add('win');
    if (i === moves[moves.length - 1] && size === 'big') el.classList.add('last');
    el.innerHTML = mark ? markSvg(mark) : '';
  }

  function renderInfo(): void {
    const { series } = progress;
    ui.nameX.textContent = vsCat() ? 'Ты' : 'Крестики';
    ui.nameO.textContent = vsCat() ? OPPONENT_NAME[opponent] : 'Нолики';
    ui.scoreX.textContent = String(series.x);
    ui.scoreO.textContent = String(series.o);
    ui.scoreDraw.textContent = String(series.drawn);
    const playing = status === 'playing';
    ui.sideX.classList.toggle('turn', playing && turn() === X);
    ui.sideO.classList.toggle('turn', playing && turn() === O);
    ui.board.classList.toggle('over', !playing);
    ui.board.classList.toggle('waiting', catsTurn());
    ui.actions.classList.toggle('idle', playing);
    ui.share.hidden = !shareText;
    ui.status.textContent = statusText();
  }

  function statusText(): string {
    const word = LINE_WORD[size];
    if (status === 'over') {
      const result = outcome(board, size);
      if (!result || result.winner === 0) {
        return vsCat() && level() === 'wise' && size === 'small'
          ? 'Ничья 🤝 С мудрым котом это отличный результат'
          : 'Ничья 🤝';
      }
      if (!vsCat()) return `${result.winner === X ? 'Крестики' : 'Нолики'} победили! ${word} в ряд 🎉`;
      return result.winner === X ? `Победа! ${word} в ряд 🎉` : `${OPPONENT_NAME[opponent]} победил 😼 Попробуй ещё!`;
    }
    if (!vsCat()) return turn() === X ? 'Ход крестиков' : 'Ход ноликов';
    if (catsTurn()) return `${OPPONENT_NAME[opponent]} думает…`;
    if (!moves.length) return `Ты начинаешь — ставь крестик. Собери ${word.toLowerCase()} в ряд!`;
    return 'Твой ход';
  }

  function render(): void {
    cells.forEach((_, i) => renderCell(i));
    renderInfo();
  }

  // ---------- Партия ----------

  /** Новая партия с текущим соперником; начинает тот, чья очередь. */
  function newRound(): void {
    window.clearTimeout(catTimer);
    endCoach();
    board = emptyBoard(size);
    moves = [];
    starter = progress.nextStarter;
    status = 'playing';
    winCells = new Set();
    shareText = '';
    buildBoard();
    render();
    saveNow();
    scheduleCat();
  }

  function place(i: number): void {
    board[i] = turn();
    moves.push(i);
    const previous = moves[moves.length - 2];
    if (previous !== undefined) renderCell(previous);
    renderCell(i, true);
    const result = outcome(board, size);
    if (result) finish(result.winner, result.cells);
    else {
      renderInfo();
      scheduleSave();
      scheduleCat();
    }
  }

  function tap(i: number): void {
    if (!loaded || status !== 'playing' || board[i] !== 0 || catsTurn() || overlayOpen()) return;
    platform.haptic('tap');
    place(i);
  }

  function scheduleCat(): void {
    window.clearTimeout(catTimer);
    if (!catsTurn()) return;
    renderInfo();
    catTimer = window.setTimeout(() => {
      if (destroyed || !catsTurn()) return;
      // Пока открыто окно (выбор игры, статистика, обучение), кот ждёт
      if (overlayOpen() || stopCoach) return scheduleCat();
      place(chooseMove(board, size, O, level()));
    }, CAT_DELAY[size]);
  }

  function finish(winner: Mark | 0, line: number[]): void {
    status = 'over';
    winCells = new Set(line);
    const { series } = progress;
    if (winner === X) series.x++;
    else if (winner === O) series.o++;
    else series.drawn++;
    if (vsCat()) {
      const s = progress.stats[size][level()];
      if (winner === X) s.won++;
      else if (winner === O) s.lost++;
      else s.drawn++;
      platform.haptic(winner === X ? 'success' : winner === O ? 'error' : 'tap');
      shareText =
        winner === X
          ? `🎉 Победа над ${OPPONENT_INSTR[level()]} в «Крестиках-ноликах» на поле ${BOARD[size].n}×${BOARD[size].n}! А ты сможешь? Играй в «Котоломки»:`
          : '';
    } else {
      const f = progress.friend[size];
      if (winner === X) f.x++;
      else if (winner === O) f.o++;
      else f.drawn++;
      platform.haptic(winner ? 'success' : 'tap');
    }
    progress.nextStarter = other(starter);
    saveNow();
    render();
  }

  // ---------- Сохранение ----------

  function saveNow(): void {
    window.clearTimeout(saveTimer);
    if (!loaded) return;
    progress.size = size;
    progress.opponent = opponent;
    progress.current = status === 'playing' ? { size, opponent, starter, moves: moves.slice() } : null;
    void saveProgress(storage, progress);
  }

  function scheduleSave(): void {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 800);
  }

  function restore(saved: TicTacToeProgress): void {
    size = saved.size;
    opponent = saved.opponent;
    const current = saved.current;
    const restored = current && replay(current.size, current.starter, current.moves);
    if (!current || !restored) return newRound();
    size = current.size;
    opponent = current.opponent;
    starter = current.starter;
    board = restored;
    moves = current.moves.slice();
    status = 'playing';
    winCells = new Set();
    shareText = '';
    buildBoard();
    render();
    scheduleCat();
  }

  // ---------- Выбор игры и статистика ----------

  function renderPicker(): void {
    for (const button of ui.sizeSwitch.querySelectorAll<HTMLElement>('[data-size]')) {
      button.classList.toggle('active', button.dataset.size === pickerSize);
    }
    for (const o of OPPONENTS) {
      r(`about-${o}`).textContent = aboutOpponent(o, pickerSize);
      const count = o === 'friend' ? progress.friend[pickerSize] : null;
      r(`count-${o}`).textContent =
        o === 'friend'
          ? count && count.x + count.o + count.drawn
            ? `Партий: ${count.x + count.o + count.drawn}`
            : ''
          : progress.stats[pickerSize][o].won
            ? `Побед: ${progress.stats[pickerSize][o].won}`
            : '';
    }
    for (const choice of ui.picker.querySelectorAll<HTMLElement>('[data-opp]')) {
      choice.classList.toggle('current', pickerSize === size && choice.dataset.opp === opponent);
    }
  }

  function openPicker(): void {
    pickerSize = size;
    renderPicker();
    ui.pickerCancel.textContent = status === 'playing' && moves.length ? 'Продолжить' : 'Закрыть';
    ui.picker.hidden = false;
  }

  function closePicker(): void {
    ui.picker.hidden = true;
    scheduleCat();
  }

  function chooseGame(nextSize: Size, nextOpponent: Opponent): void {
    // Ушёл из начатой партии против кота — она считается брошенной
    if (status === 'playing' && vsCat() && playerMoved()) progress.stats[size][level()].abandoned++;
    if (nextSize !== size || nextOpponent !== opponent) {
      progress.series = { x: 0, o: 0, drawn: 0 };
      progress.nextStarter = X;
    }
    size = nextSize;
    opponent = nextOpponent;
    ui.picker.hidden = true;
    newRound();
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
    ctx.markTutorialSeen();
  }

  function startTutorial(): void {
    stopCoach?.();
    const steps: CoachStep[] = [
      {
        text: `Ставь свой знак в любую свободную клетку — по очереди с соперником. Кто первым соберёт ${LINE_MARKS[size]} в ряд по горизонтали, вертикали или диагонали, тот и победил.`,
        target: () => ui.board,
      },
      {
        text: 'Здесь счёт: победы, ничьи и победы соперника. Подсвечено, чей сейчас ход. Первый ход — по очереди: одну партию начинаешь ты, следующую — соперник.',
        target: () => ui.score,
      },
      {
        text: '«Новая» — выбрать поле и соперника. Поле: классика 3×3 или большое 10×10, где нужно собрать пять в ряд. Соперник: котёнок, кот, мудрый кот — или друг, тогда играете вдвоём на одном телефоне.',
        target: () => ui.newGame,
      },
    ];
    stopCoach = startCoach(steps, () => {
      stopCoach = null;
      ctx.markTutorialSeen();
      scheduleCat();
    });
  }

  /** Новичку — обучение в первой партии (один раз). */
  function maybeStartTutorial(): void {
    if (tutorialOffered) return;
    tutorialOffered = true;
    void ctx.tutorialSeen().then((seen) => {
      const t = totalStats(progress);
      if (!seen && !destroyed && !moves.length && t.won + t.drawn + t.lost === 0) startTutorial();
    });
  }

  // ---------- Кнопки ----------

  ui.board.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.tcell');
    if (el?.dataset.i !== undefined) tap(Number(el.dataset.i));
  });
  ui.back.addEventListener('click', () => ctx.exit());
  ui.help.addEventListener('click', startTutorial);
  ui.newGame.addEventListener('click', () => loaded && openPicker());
  ui.again.addEventListener('click', newRound);
  ui.share.addEventListener('click', () => ctx.share(shareText));
  ui.sizeSwitch.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-size]');
    if (!button) return;
    pickerSize = button.dataset.size as Size;
    platform.haptic('tap');
    renderPicker();
  });
  ui.picker.addEventListener('click', (e) => {
    const choice = (e.target as HTMLElement).closest<HTMLElement>('[data-opp]');
    if (choice) chooseGame(pickerSize, choice.dataset.opp as Opponent);
    else if (e.target === ui.picker) closePicker();
  });
  ui.pickerCancel.addEventListener('click', closePicker);
  ui.pickerStats.addEventListener('click', openStats);
  ui.statsClose.addEventListener('click', () => (ui.statsView.hidden = true));
  ui.statsView.addEventListener('click', (e) => {
    if (e.target === ui.statsView) ui.statsView.hidden = true;
  });

  // Свернули Telegram или переключились на другую вкладку — сохраняемся
  const onVisibility = () => {
    if (document.hidden) saveNow();
  };
  document.addEventListener('visibilitychange', onVisibility);

  const timerId = window.setInterval(() => {
    if (status !== 'playing' || document.hidden || overlayOpen() || stopCoach) return;
    progress.playTime++;
  }, 1000);

  buildBoard();
  render();
  void loadProgress(storage).then((saved) => {
    if (destroyed) return;
    progress = saved;
    loaded = true;
    restore(saved);
    maybeStartTutorial();
  });

  return {
    destroy() {
      saveNow();
      destroyed = true;
      stopCoach?.();
      observer.disconnect();
      window.clearInterval(timerId);
      window.clearTimeout(catTimer);
      window.clearTimeout(saveTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

export const tictactoe: GameInfo = {
  id: 'tictactoe',
  title: 'Крестики-нолики',
  tagline: 'Сыграй с котом или с другом — на поле 3×3 или 10×10',
  icon: '❌',
  async progressLabel(storage) {
    const progress = await loadProgress(storage);
    if (progress.current?.moves.length) return 'Продолжить';
    const won = totalStats(progress).won;
    return won ? `Побед: ${won}` : null;
  },
  mount,
};
