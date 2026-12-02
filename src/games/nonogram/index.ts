import { startCoach, unionRect, type CoachStep } from '../../shell/coach';
import { ref } from '../../shell/dom';
import { ICONS } from '../../shell/icons';
import type { GameContext, GameInfo, GameInstance } from '../types';
import { cluesFor, colCells, findHint, rowCells, lineClue, type Cell, type Clues } from './logic';
import { CHAPTERS, PICTURES, pictureColors, pictureSize, pictureSolution, type Picture } from './pictures';
import { decodeBoard, encodeBoard, freshProgress, loadProgress, saveProgress, type NonogramProgress } from './progress';

type Mode = 'fill' | 'cross';
type Action = 'fill' | 'clear' | 'cross' | 'uncross';

const UNDO_LIMIT = 100;

const TEMPLATE = `
<div class="screen game-screen nono-screen">
  <header class="game-header game-header-wide">
    <div class="header-actions header-left">
      <button type="button" class="icon-btn" data-ref="back" aria-label="Назад">${ICONS.back}</button>
      <button type="button" class="icon-btn" data-ref="help" aria-label="Как играть" hidden>${ICONS.help}</button>
    </div>
    <div class="game-title brand-title">Котограммы</div>
    <div class="header-actions"></div>
  </header>

  <div class="nono-gallery" data-ref="gallery">
    <p class="gallery-sub" data-ref="gallerySub"></p>
    <div data-ref="galleryGrid"></div>
    <p class="gallery-help">Числа у строки и столбца — длины закрашенных отрезков по порядку.
      Между отрезками — хотя бы одна пустая клетка. Разгадай, что спрятано на картинке!</p>
  </div>

  <div class="nono-play" data-ref="play" hidden>
    <div class="game-stats">
      <div class="stat">
        <span class="stat-label">Картинка</span>
        <span class="stat-value" data-ref="pictureNo">–</span>
      </div>
      <div class="stat stat-right">
        <span class="stat-label">Размер</span>
        <span class="stat-value" data-ref="pictureSize">–</span>
      </div>
    </div>

    <div class="board-wrap" data-ref="boardWrap">
      <div class="nono" data-ref="nono"></div>
    </div>

    <div class="nono-toast" data-ref="toast" hidden></div>

    <div class="nono-controls">
      <div class="segmented nono-mode" data-ref="modeSwitch">
        <button type="button" data-mode="fill"><span class="mode-fill"></span>Закрасить</button>
        <button type="button" data-mode="cross"><span class="mode-cross"></span>Крестик</button>
      </div>
      <div class="nono-tools">
        <button type="button" class="tool" data-ref="undo">${ICONS.undo}<span>Отменить</span></button>
        <button type="button" class="tool" data-ref="hint">${ICONS.bulb}<span>Подсказка</span></button>
        <button type="button" class="tool" data-ref="reset">${ICONS.erase}<span>Очистить</span></button>
      </div>
    </div>

    <div class="hint-sheet reveal-sheet" data-ref="reveal" hidden>
      <div class="reveal-title" data-ref="revealTitle"></div>
      <p class="reveal-text" data-ref="revealText"></p>
      <div class="hint-actions reveal-actions">
        <button type="button" class="btn" data-ref="toGallery">Галерея</button>
        <button type="button" class="btn share-icon" data-ref="share" aria-label="Поделиться">${ICONS.share}</button>
        <button type="button" class="btn primary" data-ref="nextPicture">Следующая</button>
      </div>
    </div>
  </div>
</div>`;

/** Номер картинки в галерее (для неразгаданных вместо названия). */
const numberOf = (p: Picture) => PICTURES.indexOf(p) + 1;

function drawPreview(canvas: HTMLCanvasElement, p: Picture, marks: Cell[] | null, solved: boolean): void {
  const size = pictureSize(p);
  const scale = Math.max(1, Math.round(window.devicePixelRatio || 1));
  const cell = Math.ceil(64 / size);
  canvas.width = size * cell * scale;
  canvas.height = size * cell * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);
  const colors = pictureColors(p);
  for (let i = 0; i < size * size; i++) {
    const color = solved ? colors[i] : marks?.[i] === 1 ? '#8592b5' : null;
    if (!color) continue;
    ctx.fillStyle = color;
    ctx.fillRect((i % size) * cell, Math.floor(i / size) * cell, cell, cell);
  }
}

function mount(root: HTMLElement, ctx: GameContext): GameInstance {
  root.innerHTML = TEMPLATE;
  const r = <E extends HTMLElement = HTMLElement>(name: string) => ref<E>(root, name);
  const ui = {
    back: r<HTMLButtonElement>('back'),
    help: r<HTMLButtonElement>('help'),
    gallery: r('gallery'),
    gallerySub: r('gallerySub'),
    galleryGrid: r('galleryGrid'),
    play: r('play'),
    pictureNo: r('pictureNo'),
    pictureSize: r('pictureSize'),
    boardWrap: r('boardWrap'),
    nono: r('nono'),
    toast: r('toast'),
    modeSwitch: r('modeSwitch'),
    undo: r<HTMLButtonElement>('undo'),
    hint: r<HTMLButtonElement>('hint'),
    reset: r<HTMLButtonElement>('reset'),
    reveal: r('reveal'),
    revealTitle: r('revealTitle'),
    revealText: r('revealText'),
    toGallery: r<HTMLButtonElement>('toGallery'),
    share: r<HTMLButtonElement>('share'),
    nextPicture: r<HTMLButtonElement>('nextPicture'),
  };
  const { platform, storage } = ctx;
  if (platform.hasNativeBack) ui.back.hidden = true;

  let progress: NonogramProgress = freshProgress();
  let picture: Picture | null = null;
  let size = 0;
  let solution: boolean[] = [];
  let clues: Clues = { rows: [], cols: [] };
  let marks: Cell[] = [];
  let mode: Mode = 'fill';
  let solved = false;
  let undoStack: Cell[][] = [];
  let cells: HTMLElement[] = [];
  let rowClueEls: HTMLElement[] = [];
  let colClueEls: HTMLElement[] = [];
  let destroyed = false;
  let toastTimer = 0;
  let revealTimer = 0;
  /** Обучение и «крючок», через который шаг узнаёт об изменениях на поле. */
  let stopCoach: (() => void) | null = null;
  let changeHook: (() => void) | null = null;

  /** Закончить обучение (вышли из картинки, разгадали её) — второй раз само не всплывёт. */
  function endCoach(): void {
    if (!stopCoach) return;
    stopCoach();
    stopCoach = null;
    ctx.markTutorialSeen();
  }

  // ---------- Галерея ----------

  function showGallery(): void {
    endCoach();
    ui.help.hidden = true;
    picture = null;
    ui.play.hidden = true;
    ui.reveal.hidden = true;
    ui.gallery.hidden = false;
    // В Telegram кнопка «Назад» из галереи ведёт в меню сборника, из картинки — в галерею
    platform.setBackHandler(() => ctx.exit());
    ui.gallerySub.textContent = `Разгадано ${progress.solved.length} из ${PICTURES.length}`;
    ui.galleryGrid.innerHTML = '';
    // Разделы по главам: заголовок со счётчиком и сетка карточек
    const grids = new Map<string, HTMLElement>();
    for (const chapter of CHAPTERS) {
      const pictures = PICTURES.filter((p) => p.chapter === chapter.id);
      if (!pictures.length) continue;
      const solvedHere = pictures.filter((p) => progress.solved.includes(p.id)).length;
      const section = document.createElement('section');
      section.className = 'chapter gallery-chapter';
      section.innerHTML = `
        <div class="chapter-head">
          <span class="chapter-title">${chapter.title}</span>
          <span class="chapter-range">${solvedHere} из ${pictures.length}</span>
        </div>
        <div class="gallery-grid"></div>`;
      grids.set(chapter.id, section.querySelector<HTMLElement>('.gallery-grid')!);
      ui.galleryGrid.append(section);
    }
    for (const p of PICTURES) {
      const isSolved = progress.solved.includes(p.id);
      const saved = progress.boards[p.id];
      const marksSaved = saved ? decodeBoard(saved, pictureSize(p) ** 2) : null;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `gallery-card${isSolved ? ' solved' : ''}`;
      const preview = document.createElement('div');
      preview.className = 'gallery-preview';
      if (isSolved || marksSaved) {
        const canvas = document.createElement('canvas');
        drawPreview(canvas, p, marksSaved, isSolved);
        preview.append(canvas);
      } else {
        preview.textContent = '?';
      }
      const name = document.createElement('span');
      name.className = 'gallery-name';
      name.textContent = isSolved ? p.title : `№ ${numberOf(p)}`;
      const meta = document.createElement('span');
      meta.className = 'gallery-meta';
      const n = pictureSize(p);
      meta.textContent = `${n}×${n}${!isSolved && marksSaved ? ' · начата' : ''}`;
      card.append(preview, name, meta);
      card.addEventListener('click', () => openPicture(p));
      grids.get(p.chapter)?.append(card);
    }
  }

  // ---------- Поле ----------

  function openPicture(p: Picture): void {
    picture = p;
    size = pictureSize(p);
    solution = pictureSolution(p);
    clues = cluesFor(solution, size);
    solved = progress.solved.includes(p.id);
    const saved = progress.boards[p.id];
    marks = (solved ? solution.map((s) => (s ? 1 : 0)) : saved && decodeBoard(saved, size * size)) || new Array(size * size).fill(-1);
    undoStack = [];
    ui.gallery.hidden = true;
    ui.reveal.hidden = true;
    ui.play.hidden = false;
    ui.pictureNo.textContent = solved ? p.title : `№ ${numberOf(p)}`;
    ui.pictureSize.textContent = `${size}×${size}`;
    platform.setBackHandler(showGallery);
    platform.haptic('tap');
    ui.help.hidden = solved;
    buildBoard();
    layout();
    renderAll();
    if (solved) showRevealed(false);
    // Новичку — обучение на первой картинке (один раз)
    if (!solved && progress.solved.length === 0) {
      void ctx.tutorialSeen().then((seen) => {
        if (!seen && !destroyed && picture === p) startTutorial();
      });
    }
  }

  function startTutorial(): void {
    if (!picture || solved) return;
    stopCoach?.();
    hideToast();
    mode = 'fill';
    renderControls();
    // Линия, закрашенная целиком (одно число во всю длину), — лучший первый ход
    const rowIndex = clues.rows.findIndex((c) => c.length === 1 && c[0] === size);
    const colIndex = clues.cols.findIndex((c) => c.length === 1 && c[0] === size);
    const line =
      rowIndex >= 0
        ? { where: `В строке ${rowIndex + 1}`, clue: rowClueEls[rowIndex], cells: rowCells(size, rowIndex) }
        : colIndex >= 0
          ? { where: `В столбце ${colIndex + 1}`, clue: colClueEls[colIndex], cells: colCells(size, colIndex) }
          : null;

    const steps: CoachStep[] = [
      {
        text: 'Числа сверху и слева — длины закрашенных отрезков в столбце или строке, по порядку. Между отрезками всегда есть хотя бы одна пустая клетка.',
        target: () => unionRect(ui.nono.querySelector('.nono-cols'), ui.nono.querySelector('.nono-rows')),
      },
    ];
    if (line && !line.clue.classList.contains('done')) {
      steps.push({
        text: `${line.where} одно число ${size} — линия закрашена целиком. Проведи по ней пальцем от края до края.`,
        target: () => unionRect(line.clue, cells[line.cells[0]], cells[line.cells[line.cells.length - 1]]),
        waitFor: (done) => {
          changeHook = () => line.clue.classList.contains('done') && done();
          return () => (changeHook = null);
        },
      });
    }
    steps.push(
      {
        text: 'Клетки, где точно пусто, отмечай крестиком — переключи режим здесь. Так легче не запутаться.',
        target: () => ui.modeSwitch,
      },
      {
        text: 'Когда все числа сойдутся, картинка оживёт в цвете. Застрял — «Подсказка» откроет одну клетку и объяснит почему.',
        target: () => ui.hint,
      },
    );
    stopCoach = startCoach(steps, () => {
      stopCoach = null;
      ctx.markTutorialSeen();
    });
  }

  function buildBoard(): void {
    const nono = ui.nono;
    nono.className = 'nono';
    nono.innerHTML = '';
    nono.style.setProperty('--n', String(size));
    const group = size % 5 === 0 ? 5 : 4;

    const corner = document.createElement('div');
    corner.className = 'nono-corner';
    const cols = document.createElement('div');
    cols.className = 'nono-cols';
    const rows = document.createElement('div');
    rows.className = 'nono-rows';
    const grid = document.createElement('div');
    grid.className = 'nono-grid';

    const clueHtml = (clue: number[]) => (clue.length ? clue : [0]).map((n) => `<span>${n}</span>`).join('');
    colClueEls = clues.cols.map((clue) => {
      const el = document.createElement('div');
      el.className = 'colclue';
      el.innerHTML = clueHtml(clue);
      cols.append(el);
      return el;
    });
    rowClueEls = clues.rows.map((clue) => {
      const el = document.createElement('div');
      el.className = 'rowclue';
      el.innerHTML = clueHtml(clue);
      rows.append(el);
      return el;
    });
    cells = [];
    for (let i = 0; i < size * size; i++) {
      const cell = document.createElement('div');
      const row = Math.floor(i / size);
      const col = i % size;
      cell.className = 'ncell';
      if (col % group === group - 1 && col !== size - 1) cell.classList.add('br');
      if (row % group === group - 1 && row !== size - 1) cell.classList.add('bb');
      cell.dataset.i = String(i);
      grid.append(cell);
      cells.push(cell);
    }
    nono.append(corner, cols, rows, grid);
    grid.addEventListener('pointerdown', onPointerDown);
    grid.addEventListener('pointermove', onPointerMove);
    grid.addEventListener('pointerup', endStroke);
    grid.addEventListener('pointercancel', endStroke);
  }

  /** Размер клетки подбираем так, чтобы поле вместе с числами влезло в экран. */
  function layout(): void {
    if (!picture) return;
    const rect = ui.boardWrap.getBoundingClientRect();
    const maxRow = Math.max(1, ...clues.rows.map((c) => c.length));
    const maxCol = Math.max(1, ...clues.cols.map((c) => c.length));
    const cell = Math.floor(
      Math.min(rect.width / (size + maxRow * 0.62 + 0.5), rect.height / (size + maxCol * 0.72 + 0.5), 56),
    );
    if (cell <= 0) return;
    const s = ui.nono.style;
    s.setProperty('--c', `${cell}px`);
    s.setProperty('--rw', `${Math.ceil(cell * (maxRow * 0.62 + 0.5))}px`);
    s.setProperty('--ch', `${Math.ceil(cell * (maxCol * 0.72 + 0.5))}px`);
    s.setProperty('--cf', `${Math.max(10, Math.round(cell * 0.5))}px`);
  }
  const observer = new ResizeObserver(layout);
  observer.observe(ui.boardWrap);

  function renderCell(i: number): void {
    const cl = cells[i].classList;
    cl.toggle('f', marks[i] === 1);
    cl.toggle('x', marks[i] === 0);
  }

  /** Число линии зачёркивается, когда закрашенные клетки уже совпадают с ним. */
  function renderClue(type: 'row' | 'col', index: number): void {
    const lineIdx = type === 'row' ? rowCells(size, index) : colCells(size, index);
    const clue = type === 'row' ? clues.rows[index] : clues.cols[index];
    const current = lineClue(lineIdx.map((i) => marks[i] === 1));
    const done = current.length === clue.length && current.every((n, j) => n === clue[j]);
    (type === 'row' ? rowClueEls : colClueEls)[index].classList.toggle('done', done);
  }

  function renderAll(): void {
    for (let i = 0; i < size * size; i++) renderCell(i);
    for (let k = 0; k < size; k++) {
      renderClue('row', k);
      renderClue('col', k);
    }
    renderControls();
  }

  function renderControls(): void {
    for (const button of ui.modeSwitch.querySelectorAll<HTMLElement>('[data-mode]')) {
      button.classList.toggle('active', button.dataset.mode === mode);
    }
    ui.undo.disabled = solved || undoStack.length === 0;
    ui.hint.disabled = solved;
    ui.reset.disabled = solved || marks.every((m) => m === -1);
  }

  // ---------- Рисование пальцем ----------

  let stroke: { action: Action; start: number; last: number; axis: 'row' | 'col' | null; changed: boolean } | null = null;

  function cellAt(x: number, y: number): number {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('.ncell');
    return el && el.dataset.i !== undefined ? Number(el.dataset.i) : -1;
  }

  function apply(i: number, action: Action): boolean {
    const before = marks[i];
    if (action === 'fill' && before !== 1) marks[i] = 1;
    else if (action === 'clear' && before === 1) marks[i] = -1;
    else if (action === 'cross' && before === -1) marks[i] = 0;
    else if (action === 'uncross' && before === 0) marks[i] = -1;
    if (marks[i] === before) return false;
    renderCell(i);
    renderClue('row', Math.floor(i / size));
    renderClue('col', i % size);
    return true;
  }

  function onPointerDown(e: PointerEvent): void {
    if (solved || !picture) return;
    const i = cellAt(e.clientX, e.clientY);
    if (i < 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    hideToast();
    const current = marks[i];
    const action: Action = mode === 'fill' ? (current === 1 ? 'clear' : 'fill') : current === 0 ? 'uncross' : 'cross';
    undoStack.push(marks.slice());
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    stroke = { action, start: i, last: i, axis: null, changed: apply(i, action) };
    platform.haptic('tap');
  }

  function onPointerMove(e: PointerEvent): void {
    if (!stroke) return;
    let i = cellAt(e.clientX, e.clientY);
    if (i < 0 || i === stroke.last) return;
    const startRow = Math.floor(stroke.start / size);
    const startCol = stroke.start % size;
    // Протяжка идёт строго по строке или по столбцу — как первым движением задали
    if (!stroke.axis) {
      if (Math.floor(i / size) === startRow) stroke.axis = 'row';
      else if (i % size === startCol) stroke.axis = 'col';
      else return;
    }
    i = stroke.axis === 'row' ? startRow * size + (i % size) : Math.floor(i / size) * size + startCol;
    const step = stroke.axis === 'row' ? 1 : size;
    const dir = i > stroke.last ? step : -step;
    for (let j = stroke.last + dir; dir > 0 ? j <= i : j >= i; j += dir) {
      if (apply(j, stroke.action)) stroke.changed = true;
    }
    stroke.last = i;
  }

  function endStroke(): void {
    if (!stroke) return;
    const { changed } = stroke;
    stroke = null;
    if (!changed) undoStack.pop();
    renderControls();
    if (changed) afterChange();
  }

  function afterChange(): void {
    if (!picture) return;
    changeHook?.();
    if (marks.every((m, i) => (m === 1) === solution[i])) {
      win();
      return;
    }
    progress.boards[picture.id] = encodeBoard(marks);
    void saveProgress(storage, progress);
  }

  // ---------- Инструменты ----------

  function undo(): void {
    const last = undoStack.pop();
    if (!last || solved) return;
    marks = last;
    renderAll();
    afterChange();
  }

  function resetBoard(): void {
    if (solved || marks.every((m) => m === -1)) return;
    undoStack.push(marks.slice());
    marks = marks.map(() => -1);
    renderAll();
    afterChange();
  }

  function showToast(text: string): void {
    ui.toast.textContent = text;
    ui.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(hideToast, 3500);
  }

  function hideToast(): void {
    ui.toast.hidden = true;
    for (const el of [...rowClueEls, ...colClueEls]) el.classList.remove('hl');
  }

  function flash(i: number, kind: 'good' | 'bad'): void {
    const cl = cells[i].classList;
    cl.remove('flash-good', 'flash-bad');
    void cells[i].offsetWidth; // перезапуск анимации
    cl.add(kind === 'good' ? 'flash-good' : 'flash-bad');
  }

  function useHint(): void {
    if (!picture || solved) return;
    const hint = findHint(solution, size, clues, marks);
    if (!hint) return;
    hideToast();
    undoStack.push(marks.slice());
    progress.hints[picture.id] = (progress.hints[picture.id] ?? 0) + 1;
    if (hint.kind === 'error') {
      marks[hint.cell] = -1;
      renderCell(hint.cell);
      renderClue('row', Math.floor(hint.cell / size));
      renderClue('col', hint.cell % size);
      flash(hint.cell, 'bad');
      platform.haptic('error');
      showToast('В отмеченной клетке была ошибка — убрал её.');
    } else {
      const { type, index } = hint.line;
      apply(hint.cell, hint.value === 1 ? 'fill' : 'cross');
      flash(hint.cell, 'good');
      (type === 'row' ? rowClueEls : colClueEls)[index].classList.add('hl');
      const where = type === 'row' ? `Строка ${index + 1}` : `Столбец ${index + 1}`;
      showToast(
        `${where}: при любой расстановке отрезков эта клетка ${hint.value === 1 ? 'закрашена' : 'пустая'}.`,
      );
      platform.haptic('tap');
    }
    renderControls();
    afterChange();
  }

  // ---------- Победа ----------

  function showRevealed(animate: boolean): void {
    if (!picture) return;
    const colors = pictureColors(picture);
    cells.forEach((cell, i) => {
      cell.style.setProperty('--pc', colors[i] ?? 'transparent');
      cell.style.setProperty('--d', String((Math.floor(i / size) + (i % size)) * (animate ? 30 : 0)));
    });
    ui.nono.classList.add('revealed');
    renderControls();
  }

  function win(): void {
    if (!picture) return;
    endCoach();
    const p = picture;
    solved = true;
    ui.help.hidden = true;
    stroke = null;
    hideToast();
    if (!progress.solved.includes(p.id)) progress.solved.push(p.id);
    delete progress.boards[p.id];
    void saveProgress(storage, progress);
    platform.haptic('success');
    showRevealed(true);
    ui.pictureNo.textContent = p.title;

    const hints = progress.hints[p.id] ?? 0;
    ui.revealTitle.textContent = `Это ${p.title.toLowerCase()}!`;
    ui.revealText.textContent =
      (hints ? `Подсказок: ${hints}. ` : 'Без единой подсказки! ') +
      `Разгадано ${progress.solved.length} из ${PICTURES.length}.`;
    const next = nextUnsolved(p);
    ui.nextPicture.hidden = !next;
    revealTimer = window.setTimeout(() => {
      if (picture === p) ui.reveal.hidden = false;
    }, 1200);
  }

  function nextUnsolved(after: Picture): Picture | null {
    const start = PICTURES.indexOf(after);
    for (let k = 1; k <= PICTURES.length; k++) {
      const p = PICTURES[(start + k) % PICTURES.length];
      if (!progress.solved.includes(p.id)) return p;
    }
    return null;
  }

  // ---------- События ----------

  ui.back.addEventListener('click', () => (picture ? showGallery() : ctx.exit()));
  ui.help.addEventListener('click', startTutorial);
  ui.modeSwitch.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
    if (!button) return;
    mode = button.dataset.mode as Mode;
    renderControls();
  });
  ui.undo.addEventListener('click', undo);
  ui.hint.addEventListener('click', useHint);
  ui.reset.addEventListener('click', resetBoard);
  ui.toGallery.addEventListener('click', showGallery);
  ui.share.addEventListener('click', () => {
    if (!picture) return;
    ctx.share(`🐾 Разгадал котограмму «${picture.title}»! Угадаешь, что спрятано в следующей? Играй в «Котоломки»:`);
  });
  ui.nextPicture.addEventListener('click', () => {
    const next = picture && nextUnsolved(picture);
    if (next) openPicture(next);
    else showGallery();
  });

  void loadProgress(storage).then((saved) => {
    if (destroyed) return;
    progress = saved;
    showGallery();
  });

  // Только при разработке: __nono.solve() — закрасить всё верно
  if (import.meta.env.DEV) {
    Object.assign(window, {
      __nono: {
        solve() {
          if (!picture || solved) return;
          marks = solution.map((s) => (s ? 1 : 0));
          renderAll();
          afterChange();
        },
      },
    });
  }

  return {
    destroy() {
      destroyed = true;
      stopCoach?.();
      observer.disconnect();
      window.clearTimeout(toastTimer);
      window.clearTimeout(revealTimer);
      if (import.meta.env.DEV) Reflect.deleteProperty(window, '__nono');
    },
  };
}

export const nonogram: GameInfo = {
  id: 'nonogram',
  title: 'Котограммы',
  tagline: 'Разгадай по числам, что спрятано на картинке',
  icon: '🐱',
  async progressLabel(storage) {
    const progress = await loadProgress(storage);
    return progress.solved.length ? `${progress.solved.length} из ${PICTURES.length}` : null;
  },
  mount,
};
