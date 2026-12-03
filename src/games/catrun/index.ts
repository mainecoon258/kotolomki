import { startCoach, type CoachStep } from '../../shell/coach';
import { ref } from '../../shell/dom';
import { ICONS } from '../../shell/icons';
import { plural } from '../../shell/plural';
import { formatDuration } from '../../shell/time';
import type { GameContext, GameInfo, GameInstance } from '../types';
import {
  FENCES,
  LEVELS,
  N,
  applyMove,
  chooseMove,
  decodeMove,
  distance,
  encodeMove,
  fenceProblem,
  goalRow,
  initialState,
  isLegal,
  other,
  replay,
  stepTargets,
  winner,
  type Dir,
  type FenceProblem,
  type Level,
  type Move,
  type Player,
  type State,
} from './logic';
import {
  OPPONENTS,
  freshProgress,
  friendGames,
  loadProgress,
  saveProgress,
  totalStats,
  type CatRunProgress,
  type Opponent,
} from './progress';

const OPPONENT_NAME: Record<Opponent, string> = {
  kitten: 'Котёнок',
  cat: 'Кот',
  wise: 'Мудрый кот',
  friend: 'Друг рядом',
};
/** «До цели: тебе 5, коту 6» */
const OPPONENT_DAT: Record<Level, string> = { kitten: 'котёнку', cat: 'коту', wise: 'мудрому коту' };
/** «Мой кот обогнал …» */
const OPPONENT_ACC: Record<Level, string> = { kitten: 'котёнка', cat: 'кота', wise: 'мудрого кота' };
const OPPONENT_ABOUT: Record<Opponent, string> = {
  kitten: 'Только учится — заборы ставит как попало',
  cat: 'Бежит, а отстаёт — ставит заборы',
  wise: 'Думает на ход вперёд за обоих',
  friend: 'Вдвоём на одном телефоне, по очереди',
};
const PROBLEM_TEXT: Record<FenceProblem, string> = {
  'none-left': 'Заборы кончились — теперь только шагать',
  taken: 'Забор налезает на другой забор',
  blocks: 'Так кот окажется заперт — путь к краю должен остаться',
};

const A = N - 1;
const A_IDS = Array.from({ length: A * A }, (_, i) => i);
const steps = (n: number) => `${n} ${plural(n, ['шаг', 'шага', 'шагов'])}`;

/** Голова кота: уши, мордочка, глаза. */
const CAT_SVG =
  '<svg viewBox="0 0 100 100" aria-hidden="true">' +
  '<path class="cat-head" d="M17 44 20 10 43 29Q50 27 57 29L80 10 83 44Q91 60 82 75 70 92 50 92 30 92 18 75 9 60 17 44Z"/>' +
  '<ellipse class="cat-eye" cx="37" cy="58" rx="6" ry="7"/><ellipse class="cat-eye" cx="63" cy="58" rx="6" ry="7"/>' +
  '<path class="cat-eye" d="M45 71h10l-5 6z"/></svg>';
const FENCE_ICON = '<span class="fence-icon"></span>';

/** Сколько «думает» кот перед ходом (мс) — чтобы ход было видно. */
const CAT_DELAY = 650;
/** Расстояние между полем, строкой статуса и кнопками (как у .run-stage в CSS). */
const STAGE_GAP = 12;

type Status = 'playing' | 'over';
type Mode = 'step' | 'fence';

const TEMPLATE = `
<div class="screen game-screen run-screen">
  <header class="game-header game-header-wide">
    <div class="header-actions header-left">
      <button type="button" class="icon-btn" data-ref="back" aria-label="В меню">${ICONS.back}</button>
      <button type="button" class="icon-btn" data-ref="help" aria-label="Как играть">${ICONS.help}</button>
    </div>
    <div class="game-title brand-title">Котобег</div>
    <div class="header-actions">
      <button type="button" class="pill-btn" data-ref="newGame" aria-label="Новая игра">${ICONS.plus}<span>Новая</span></button>
    </div>
  </header>

  <div class="game-stats stats-three" data-ref="score">
    <div class="stat duel-side side-blue" data-ref="sideA">
      <span class="stat-label" data-ref="nameA">Ты</span>
      <span class="stat-value" aria-label="Заборов осталось">${FENCE_ICON}<span data-ref="fencesA">${FENCES}</span></span>
    </div>
    <div class="stat stat-center">
      <span class="stat-label">Счёт</span>
      <span class="stat-value" data-ref="series">0 : 0</span>
    </div>
    <div class="stat stat-right duel-side side-red" data-ref="sideB">
      <span class="stat-label" data-ref="nameB">Котёнок</span>
      <span class="stat-value" aria-label="Заборов осталось"><span data-ref="fencesB">${FENCES}</span>${FENCE_ICON}</span>
    </div>
  </div>

  <div class="board-wrap" data-ref="boardWrap">
    <div class="run-stage">
      <div class="run-board" data-ref="board" aria-label="Поле">
        <div class="run-cells" data-ref="cells"></div>
        <div class="run-layer" data-ref="layer"></div>
      </div>
      <p class="run-status" aria-live="polite"><b data-ref="statusMain"></b><span data-ref="statusSub"></span></p>
      <div class="run-bottom">
        <div class="run-controls" data-ref="controls">
          <div class="segmented two run-mode" data-ref="modeSwitch">
            <button type="button" data-mode="step"><span class="mode-cat">${CAT_SVG}</span>Шаг</button>
            <button type="button" data-mode="fence">${FENCE_ICON}<span data-ref="fenceLabel">Забор</span></button>
          </div>
          <div class="run-fence-actions" data-ref="fenceActions">
            <button type="button" class="btn with-icon" data-ref="rotate">${ICONS.restart}<span>Повернуть</span></button>
            <button type="button" class="btn primary" data-ref="place">Поставить</button>
          </div>
        </div>
        <div class="run-actions" data-ref="actions" hidden>
          <button type="button" class="btn primary" data-ref="again">Ещё партия</button>
          <button type="button" class="btn share-icon" data-ref="share" aria-label="Поделиться">${ICONS.share}</button>
        </div>
      </div>
    </div>
  </div>

  <div class="overlay" data-ref="picker" hidden>
    <div class="card picker-card">
      <h2>Новая игра</h2>
      <p class="setting-note">Кто первым доведёт своего кота до другого края поля? Шагай или ставь заборы сопернику.</p>
      <div class="choices">
        ${OPPONENTS.map(
          (o) => `<button type="button" class="choice" data-opp="${o}">
            <span class="choice-main">
              <span class="choice-name">${OPPONENT_NAME[o]}</span>
              <span class="choice-about">${OPPONENT_ABOUT[o]}</span>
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

function statTile(label: string, value: string): string {
  return `<div class="stat-tile"><span class="stat-tile-label">${label}</span><span class="stat-tile-value">${value}</span></div>`;
}

function statsHtml(progress: CatRunProgress): string {
  const t = totalStats(progress);
  const games = t.won + t.lost + t.abandoned;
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
  html += statTile('Поражений', String(t.lost));
  html += statTile('Брошено', String(t.abandoned));
  html += statTile('Без заборов', String(t.noFences));
  html += statTile('С другом', String(friendGames(progress)));
  html += statTile('Время в игре', formatDuration(progress.playTime));
  html += `</div><table class="stats-table">
    <thead><tr><th>Соперник</th><th>Победы</th><th>Поражения</th></tr></thead><tbody>`;
  for (const l of LEVELS) {
    const s = progress.stats[l];
    html += `<tr><td>${OPPONENT_NAME[l]}</td><td>${s.won}</td><td>${s.lost}</td></tr>`;
  }
  return `${html}</tbody></table><p class="stats-note">«Без заборов» — победы без единого своего забора. Партии с другом в победы и поражения не входят.</p>`;
}

function mount(root: HTMLElement, ctx: GameContext): GameInstance {
  root.innerHTML = TEMPLATE;
  const r = <E extends HTMLElement = HTMLElement>(name: string) => ref<E>(root, name);
  const ui = {
    back: r<HTMLButtonElement>('back'),
    help: r<HTMLButtonElement>('help'),
    newGame: r<HTMLButtonElement>('newGame'),
    score: r('score'),
    sideA: r('sideA'),
    sideB: r('sideB'),
    nameA: r('nameA'),
    nameB: r('nameB'),
    fencesA: r('fencesA'),
    fencesB: r('fencesB'),
    series: r('series'),
    boardWrap: r('boardWrap'),
    board: r('board'),
    cells: r('cells'),
    layer: r('layer'),
    statusMain: r('statusMain'),
    statusSub: r('statusSub'),
    controls: r('controls'),
    modeSwitch: r('modeSwitch'),
    fenceLabel: r('fenceLabel'),
    fenceActions: r('fenceActions'),
    rotate: r<HTMLButtonElement>('rotate'),
    place: r<HTMLButtonElement>('place'),
    actions: r('actions'),
    again: r<HTMLButtonElement>('again'),
    share: r<HTMLButtonElement>('share'),
    picker: r('picker'),
    pickerStats: r<HTMLButtonElement>('pickerStats'),
    pickerCancel: r<HTMLButtonElement>('pickerCancel'),
    statsView: r('statsView'),
    statsBody: r('statsBody'),
    statsClose: r<HTMLButtonElement>('statsClose'),
  };
  const { platform, storage } = ctx;
  if (platform.hasNativeBack) ui.back.hidden = true;

  let progress: CatRunProgress = freshProgress();
  let opponent: Opponent = 'kitten';
  let starter: Player = 0;
  let state: State = initialState(0);
  let moves: string[] = [];
  let status: Status = 'playing';
  let mode: Mode = 'step';
  let ghost: { at: number; dir: Dir } | null = null;
  let shareText = '';
  let destroyed = false;
  /** Пока сохранение не прочитано, ничего не записываем — иначе затрём прогресс пустым. */
  let loaded = false;
  let catTimer = 0;
  let saveTimer = 0;
  let stopCoach: (() => void) | null = null;
  let tutorialOffered = false;
  let notice = '';

  const vsCat = () => opponent !== 'friend';
  const level = () => opponent as Level;
  /** Ход кота-соперника (игрок против кота — всегда голубой, игрок 0). */
  const catsTurn = () => vsCat() && status === 'playing' && state.turn === 1;
  const humanTurn = () => status === 'playing' && !catsTurn();
  const overlayOpen = () => !ui.picker.hidden || !ui.statsView.hidden;
  const playerMoved = () => moves.some((_, k) => (k % 2 === 0 ? starter : other(starter)) === 0);

  // ---------- Поле на экране ----------

  const cellEls: HTMLElement[] = [];
  for (let i = 0; i < N * N; i++) {
    const cell = document.createElement('div');
    cell.className = 'rcell';
    const y = Math.floor(i / N);
    if (y === goalRow(0)) cell.classList.add('goal-blue');
    if (y === goalRow(1)) cell.classList.add('goal-red');
    ui.cells.append(cell);
    cellEls.push(cell);
  }
  ui.board.style.setProperty('--n', String(N));

  /** Клетки как можно крупнее, но чтобы поле со статусом и кнопками влезло в свободное место. */
  function layout(): void {
    const rect = ui.boardWrap.getBoundingClientRect();
    const below = ui.statusMain.parentElement!.offsetHeight + ui.controls.parentElement!.offsetHeight + STAGE_GAP * 2;
    const gap = rect.width < 340 ? 8 : 10;
    const cell = Math.floor(Math.min((rect.width - gap * (N - 1)) / N, (rect.height - below - gap * (N - 1)) / N, 56));
    if (cell <= 0) return;
    ui.board.style.setProperty('--cell', `${cell}px`);
    ui.board.style.setProperty('--gap', `${gap}px`);
  }
  const observer = new ResizeObserver(layout);
  observer.observe(ui.boardWrap);

  function fenceHtml(dir: Dir, at: number, cls: string): string {
    return `<div class="fence ${dir} ${cls}" style="--ax:${at % A};--ay:${Math.floor(at / A)}"></div>`;
  }

  /** Чей забор: запоминаем по ходу, где он поставлен. */
  function fenceOwners(): Map<string, Player> {
    const owners = new Map<string, Player>();
    moves.forEach((m, k) => {
      if (m[0] === 'h' || m[0] === 'v') owners.set(m, k % 2 === 0 ? starter : other(starter));
    });
    return owners;
  }

  function renderBoard(freshMove = ''): void {
    const owners = fenceOwners();
    let html = '';
    for (const at of A_IDS) {
      for (const dir of ['h', 'v'] as const) {
        if (!(dir === 'h' ? state.h : state.v)[at]) continue;
        const key = `${dir}${at}`;
        html += fenceHtml(dir, at, `${owners.get(key) === 0 ? 'blue' : 'red'}${key === freshMove ? ' fresh' : ''}`);
      }
    }
    if (ghost && humanTurn() && mode === 'fence') {
      const ok = fenceProblem(state, ghost.dir, ghost.at) === null;
      html += fenceHtml(ghost.dir, ghost.at, `ghost ${state.turn === 0 ? 'blue' : 'red'}${ok ? '' : ' bad'}`);
    }
    // Коты — отдельными элементами, чтобы шаг был плавным
    let pawns = ui.layer.querySelectorAll<HTMLElement>('.pawn');
    if (pawns.length !== 2) {
      ui.layer.insertAdjacentHTML('beforeend', `<div class="pawn blue">${CAT_SVG}</div><div class="pawn red">${CAT_SVG}</div>`);
      pawns = ui.layer.querySelectorAll<HTMLElement>('.pawn');
    }
    for (const el of ui.layer.querySelectorAll('.fence')) el.remove();
    ui.layer.insertAdjacentHTML('afterbegin', html);
    const w = winner(state);
    pawns.forEach((pawn, p) => {
      pawn.style.setProperty('--px', String(state.pos[p] % N));
      pawn.style.setProperty('--py', String(Math.floor(state.pos[p] / N)));
      pawn.classList.toggle('active', status === 'playing' && state.turn === p);
      pawn.classList.toggle('winner', w === p);
    });
    const reach = humanTurn() && mode === 'step' ? new Set(stepTargets(state, state.turn)) : new Set<number>();
    cellEls.forEach((el, i) => {
      el.classList.toggle('reach', reach.has(i));
      el.classList.toggle('reach-red', reach.has(i) && state.turn === 1);
    });
  }

  function distanceText(s: State): string {
    const d0 = distance(s, 0);
    const d1 = distance(s, 1);
    return vsCat()
      ? `До цели: тебе ${steps(d0)}, ${OPPONENT_DAT[level()]} — ${d1}`
      : `До цели: голубому ${steps(d0)}, рыжему — ${d1}`;
  }

  function renderInfo(): void {
    ui.nameA.textContent = vsCat() ? 'Ты' : 'Голубой';
    ui.nameB.textContent = vsCat() ? OPPONENT_NAME[opponent] : 'Рыжий';
    ui.fencesA.textContent = String(state.fences[0]);
    ui.fencesB.textContent = String(state.fences[1]);
    ui.series.textContent = `${progress.series.blue} : ${progress.series.red}`;
    const playing = status === 'playing';
    ui.sideA.classList.toggle('turn', playing && state.turn === 0);
    ui.sideB.classList.toggle('turn', playing && state.turn === 1);
    ui.controls.hidden = !playing;
    ui.controls.classList.toggle('red', state.turn === 1);
    ui.actions.hidden = playing;
    ui.share.hidden = !shareText;
    const left = state.fences[state.turn];
    ui.fenceLabel.textContent = `Забор · ${left}`;
    for (const button of ui.modeSwitch.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
      button.classList.toggle('active', button.dataset.mode === mode);
      button.disabled = !humanTurn() || (button.dataset.mode === 'fence' && left === 0);
    }
    ui.fenceActions.classList.toggle('idle', mode !== 'fence' || !humanTurn());
    ui.rotate.disabled = !ghost;
    ui.place.disabled = !ghost || fenceProblem(state, ghost.dir, ghost.at) !== null;
    ui.board.classList.toggle('fence-mode', mode === 'fence' && humanTurn());

    const [main, sub] = statusLines();
    ui.statusMain.textContent = main;
    ui.statusSub.textContent = sub;
    ui.statusSub.classList.toggle('warn', mode === 'fence' && !!ghost && fenceProblem(state, ghost.dir, ghost.at) !== null);
  }

  function statusLines(): [string, string] {
    if (status === 'over') {
      const w = winner(state);
      if (!vsCat()) return [`${w === 0 ? 'Голубой' : 'Рыжий'} кот победил! 🎉`, 'Добежал до своего края первым'];
      return w === 0
        ? ['Победа! Твой кот добежал 🎉', `${OPPONENT_NAME[opponent]} отстал`]
        : [`${OPPONENT_NAME[opponent]} добежал первым 😼`, 'Попробуй ещё — и не жалей заборов!'];
    }
    if (catsTurn()) return [`${OPPONENT_NAME[opponent]} думает…`, distanceText(state)];
    const who = vsCat() ? 'Твой ход' : state.turn === 0 ? 'Ход голубого кота' : 'Ход рыжего кота';
    if (mode === 'fence') {
      if (!ghost) return [`${who}: забор`, 'Коснись поля между клетками — там встанет забор'];
      const problem = fenceProblem(state, ghost.dir, ghost.at);
      if (problem) return ['Здесь нельзя', PROBLEM_TEXT[problem]];
      const after = applyMove(state, { kind: 'fence', dir: ghost.dir, at: ghost.at });
      return ['Поставить забор сюда?', distanceText(after).replace('До цели', 'После него')];
    }
    if (notice) return [who, notice];
    return [who, distanceText(state)];
  }

  function render(freshMove = ''): void {
    renderBoard(freshMove);
    renderInfo();
  }

  // ---------- Партия ----------

  function newRound(): void {
    window.clearTimeout(catTimer);
    endCoach();
    starter = progress.nextStarter;
    state = initialState(starter);
    moves = [];
    status = 'playing';
    mode = 'step';
    ghost = null;
    shareText = '';
    notice = '';
    render();
    saveNow();
    afterTurn();
  }

  function play(move: Move): void {
    const text = encodeMove(move);
    state = applyMove(state, move);
    moves.push(text);
    mode = 'step';
    ghost = null;
    notice = '';
    const w = winner(state);
    if (w !== null) {
      finish(w, move.kind === 'fence' ? text : '');
      return;
    }
    render(move.kind === 'fence' ? text : '');
    scheduleSave();
    afterTurn();
  }

  /** После хода: кот думает, а если ходить некуда — ход переходит. */
  function afterTurn(): void {
    window.clearTimeout(catTimer);
    if (status !== 'playing') return;
    if (isLegal(state, { kind: 'pass' })) {
      notice = 'Ходить некуда — ход переходит сопернику';
      renderInfo();
      catTimer = window.setTimeout(() => !destroyed && play({ kind: 'pass' }), 1200);
      return;
    }
    if (!catsTurn()) return;
    catTimer = window.setTimeout(() => {
      if (destroyed || !catsTurn()) return;
      // Пока открыто окно (выбор игры, статистика, обучение), кот ждёт
      if (overlayOpen() || stopCoach) return afterTurn();
      play(chooseMove(state, level()));
    }, CAT_DELAY);
  }

  function finish(w: Player, freshMove: string): void {
    status = 'over';
    if (w === 0) progress.series.blue++;
    else progress.series.red++;
    if (vsCat()) {
      const s = progress.stats[level()];
      if (w === 0) {
        s.won++;
        if (state.fences[0] === FENCES) s.noFences++;
      } else s.lost++;
      platform.haptic(w === 0 ? 'success' : 'error');
      shareText =
        w === 0
          ? `🏁 Мой кот обогнал ${OPPONENT_ACC[level()]} в «Котобеге»! А ты сможешь? Играй в «Котоломки»:`
          : '';
    } else {
      if (w === 0) progress.friend.blue++;
      else progress.friend.red++;
      platform.haptic('success');
    }
    progress.nextStarter = other(starter);
    saveNow();
    render(freshMove);
  }

  // ---------- Касания ----------

  ui.board.addEventListener('click', (e) => {
    if (!loaded || !humanTurn() || overlayOpen()) return;
    const rect = ui.board.getBoundingClientRect();
    const cell = parseFloat(ui.board.style.getPropertyValue('--cell')) || rect.width / N;
    const gap = parseFloat(ui.board.style.getPropertyValue('--gap')) || 0;
    const pitch = cell + gap;
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (mode === 'step') {
      const x = Math.min(N - 1, Math.max(0, Math.floor((px + gap / 2) / pitch)));
      const y = Math.min(N - 1, Math.max(0, Math.floor((py + gap / 2) / pitch)));
      const target = y * N + x;
      if (stepTargets(state, state.turn).includes(target)) {
        platform.haptic('tap');
        play({ kind: 'step', to: target });
      } else if (target !== state.pos[state.turn]) {
        notice = 'Шагать можно только на подсвеченные клетки';
        renderInfo();
      }
      return;
    }
    // Забор — на ближайшем перекрёстке; направление — вдоль линии, ближе к которой коснулись
    const ax = Math.min(A - 1, Math.max(0, Math.round((px + gap / 2) / pitch - 1)));
    const ay = Math.min(A - 1, Math.max(0, Math.round((py + gap / 2) / pitch - 1)));
    const at = ay * A + ax;
    const dx = px - ((ax + 1) * pitch - gap / 2);
    const dy = py - ((ay + 1) * pitch - gap / 2);
    if (ghost && ghost.at === at) ghost = { at, dir: ghost.dir === 'h' ? 'v' : 'h' };
    else ghost = { at, dir: Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v' };
    platform.haptic('tap');
    render();
  });

  ui.modeSwitch.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]');
    if (!button || button.disabled || !humanTurn()) return;
    mode = button.dataset.mode as Mode;
    ghost = null;
    notice = '';
    platform.haptic('tap');
    render();
  });
  ui.rotate.addEventListener('click', () => {
    if (!ghost) return;
    ghost = { at: ghost.at, dir: ghost.dir === 'h' ? 'v' : 'h' };
    platform.haptic('tap');
    render();
  });
  ui.place.addEventListener('click', () => {
    if (!ghost || !humanTurn() || fenceProblem(state, ghost.dir, ghost.at) !== null) return;
    platform.haptic('tap');
    play({ kind: 'fence', dir: ghost.dir, at: ghost.at });
  });

  // ---------- Сохранение ----------

  function saveNow(): void {
    window.clearTimeout(saveTimer);
    if (!loaded) return;
    progress.opponent = opponent;
    progress.current = status === 'playing' ? { opponent, starter, moves: moves.slice() } : null;
    void saveProgress(storage, progress);
  }

  function scheduleSave(): void {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 800);
  }

  function restore(saved: CatRunProgress): void {
    opponent = saved.opponent;
    const current = saved.current;
    const restored = current && replay(current.starter, current.moves);
    if (!current || !restored) return newRound();
    opponent = current.opponent;
    starter = current.starter;
    state = restored;
    moves = current.moves.slice();
    status = 'playing';
    render();
    afterTurn();
  }

  // ---------- Выбор игры и статистика ----------

  function openPicker(): void {
    for (const o of OPPONENTS) {
      const count = o === 'friend' ? friendGames(progress) : progress.stats[o].won;
      r(`count-${o}`).textContent = count ? (o === 'friend' ? `Партий: ${count}` : `Побед: ${count}`) : '';
    }
    for (const choice of ui.picker.querySelectorAll<HTMLElement>('[data-opp]')) {
      choice.classList.toggle('current', choice.dataset.opp === opponent);
    }
    ui.pickerCancel.textContent = status === 'playing' && moves.length ? 'Продолжить' : 'Закрыть';
    ui.picker.hidden = false;
  }

  function closePicker(): void {
    ui.picker.hidden = true;
    afterTurn();
  }

  function chooseOpponent(next: Opponent): void {
    // Ушёл из начатой партии против кота — она считается брошенной
    if (status === 'playing' && vsCat() && playerMoved()) progress.stats[level()].abandoned++;
    if (next !== opponent) {
      progress.series = { blue: 0, red: 0 };
      progress.nextStarter = 0;
    }
    opponent = next;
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
        text: 'Твой кот — голубой, внизу. Доведи его до верхнего края поля раньше, чем рыжий кот добежит до нижнего.',
        target: () => ui.board,
      },
      {
        text: 'За ход можно шагнуть на соседнюю клетку — куда можно, подсвечено. Встретились нос к носу — перепрыгни соперника.',
        target: () => ui.board,
      },
      {
        text: `Вместо шага можно поставить забор: включи «Забор» и коснись поля между клетками, а потом нажми «Поставить». У каждого по ${FENCES} заборов. Совсем запереть кота нельзя — путь к краю должен остаться.`,
        target: () => ui.controls,
      },
      {
        text: '«Новая» — выбрать соперника: котёнок, кот, мудрый кот — или друг, тогда играете вдвоём на одном телефоне. Первый ход — по очереди.',
        target: () => ui.newGame,
      },
    ];
    stopCoach = startCoach(steps, () => {
      stopCoach = null;
      ctx.markTutorialSeen();
      afterTurn();
    });
  }

  function maybeStartTutorial(): void {
    if (tutorialOffered) return;
    tutorialOffered = true;
    void ctx.tutorialSeen().then((seen) => {
      const t = totalStats(progress);
      if (!seen && !destroyed && !moves.length && t.won + t.lost === 0) startTutorial();
    });
  }

  // ---------- Кнопки ----------

  ui.back.addEventListener('click', () => ctx.exit());
  ui.help.addEventListener('click', startTutorial);
  ui.newGame.addEventListener('click', () => loaded && openPicker());
  ui.again.addEventListener('click', newRound);
  ui.share.addEventListener('click', () => ctx.share(shareText));
  ui.picker.addEventListener('click', (e) => {
    const choice = (e.target as HTMLElement).closest<HTMLElement>('[data-opp]');
    if (choice) chooseOpponent(choice.dataset.opp as Opponent);
    else if (e.target === ui.picker) closePicker();
  });
  ui.pickerCancel.addEventListener('click', closePicker);
  ui.pickerStats.addEventListener('click', openStats);
  ui.statsClose.addEventListener('click', () => (ui.statsView.hidden = true));
  ui.statsView.addEventListener('click', (e) => {
    if (e.target === ui.statsView) ui.statsView.hidden = true;
  });

  const onVisibility = () => {
    if (document.hidden) saveNow();
  };
  document.addEventListener('visibilitychange', onVisibility);

  const timerId = window.setInterval(() => {
    if (status !== 'playing' || document.hidden || overlayOpen() || stopCoach) return;
    progress.playTime++;
  }, 1000);

  render();
  layout();
  void loadProgress(storage).then((saved) => {
    if (destroyed) return;
    progress = saved;
    loaded = true;
    restore(saved);
    maybeStartTutorial();
  });

  // Только при разработке: __catrun.state() — текущая позиция, __catrun.play('s24') — сделать ход
  if (import.meta.env.DEV) {
    Object.assign(window, {
      __catrun: {
        state: () => ({ ...state, moves }),
        play(text: string) {
          const move = decodeMove(text);
          if (move && humanTurn() && isLegal(state, move)) play(move);
        },
      },
    });
  }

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
      if (import.meta.env.DEV) Reflect.deleteProperty(window, '__catrun');
    },
  };
}

export const catrun: GameInfo = {
  id: 'catrun',
  title: 'Котобег',
  tagline: 'Доведи кота до другого края — и ставь заборы сопернику',
  icon: '🏁',
  async progressLabel(storage) {
    const progress = await loadProgress(storage);
    if (progress.current?.moves.length) return 'Продолжить';
    const won = totalStats(progress).won;
    return won ? `Побед: ${won}` : null;
  },
  mount,
};
