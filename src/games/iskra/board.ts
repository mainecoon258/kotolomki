import { bitCount, DX, DY, networkDistances, owners, type Puzzle } from './puzzle';

const COLORS = {
  tile: '#121a2e',
  tileOn: '#17243f',
  pipe: '#2e3b5a',
  lampOff: '#1b2540',
  lampOffRing: '#3a4a6e',
  lampOn: '#ffd166',
  lampCore: '#fffbe8',
  lampGlow: 'rgba(255, 209, 102, 0.28)',
  sourceCore: '#fff3c4',
  wrapEdge: 'rgba(94, 234, 255, 0.45)',
  lock: '#ffd166',
};

/** Сколько светится кольцо вокруг подсказанной плитки, мс. */
const FLASH_MS = 1400;

/** У каждого ядра своя сеть своего цвета (на обычных уровнях ядро одно — голубая сеть). */
const NETWORKS = [
  { pipe: '#5eeaff', glow: 'rgba(94, 234, 255, 0.22)', ring: '#ffb703', halo: 'rgba(255, 183, 3, 0.2)' },
  { pipe: '#ff8fd6', glow: 'rgba(255, 143, 214, 0.22)', ring: '#ff5fb7', halo: 'rgba(255, 95, 183, 0.2)' },
  { pipe: '#a6ff7a', glow: 'rgba(166, 255, 122, 0.2)', ring: '#57d957', halo: 'rgba(87, 217, 87, 0.2)' },
];

/** Скорость «волны» света при победе, клеток в секунду. */
const WAVE_SPEED = 9;
/** Насколько быстро плитка догоняет нужный угол (больше — быстрее). */
const TURN_SPEED = 22;

/**
 * Рисует поле на canvas и превращает касания в номер плитки.
 * Перерисовывает только когда что-то меняется — бережём батарею телефона.
 */
export class Board {
  onTap: ((index: number) => void) | null = null;

  private readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement;
  private readonly ctx: CanvasRenderingContext2D;
  private puzzle: Puzzle | null = null;
  /** Видимый угол каждой плитки в четвертях оборота — плавно догоняет puzzle.turns. */
  private angles: number[] = [];
  /** Номер сети (ядра), до которой дошла энергия, или -1. */
  private owner: number[] = [];
  private distances: number[] = [];
  private sizePx = 0;
  private dpr = 1;
  private dirty = true;
  private lastFrame = 0;
  private winStart = -1;
  private winDuration = 0;
  private rafId = 0;
  private readonly observer: ResizeObserver;
  /** Плитки, закреплённые подсказкой. */
  private locked: ReadonlySet<number> = new Set();
  private flashIndex = -1;
  private flashStart = 0;

  constructor(canvas: HTMLCanvasElement, container: HTMLElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D недоступен');
    this.canvas = canvas;
    this.container = container;
    this.ctx = ctx;

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    canvas.addEventListener('pointerdown', (e) => this.handlePointer(e));
    this.rafId = requestAnimationFrame(this.frame);
  }

  /** Остановить анимацию и слежение за размером — при выходе из игры в меню. */
  destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.observer.disconnect();
    this.onTap = null;
  }

  /** Показать новый уровень. intro — плитки эффектно докручиваются на место. */
  setPuzzle(puzzle: Puzzle, intro: boolean): void {
    this.puzzle = puzzle;
    this.angles = puzzle.turns.map((t, i) => (intro && !puzzle.blocked[i] ? t - 1 : t));
    this.distances = networkDistances(puzzle);
    this.winStart = -1;
    this.refresh();
  }

  /** Вызывать после каждого поворота: пересчитывает, куда дошла энергия. */
  refresh(): void {
    if (this.puzzle) this.owner = owners(this.puzzle);
    this.dirty = true;
  }

  setLocked(locked: ReadonlySet<number>): void {
    this.locked = locked;
    this.dirty = true;
  }

  /** Золотое кольцо вокруг плитки на секунду — «вот эту подсказали». */
  flash(index: number): void {
    this.flashIndex = index;
    this.flashStart = performance.now();
    this.dirty = true;
  }

  /** Где на экране находится клетка — для подсветки в обучении. */
  cellRect(index: number): DOMRect | null {
    const p = this.puzzle;
    if (!p) return null;
    const rect = this.canvas.getBoundingClientRect();
    const cell = rect.width / p.size;
    return new DOMRect(rect.left + (index % p.size) * cell, rect.top + Math.floor(index / p.size) * cell, cell, cell);
  }

  playWin(): void {
    this.winStart = performance.now();
    this.winDuration = ((Math.max(...this.distances) + 2) / WAVE_SPEED) * 1000;
    this.dirty = true;
  }

  private resize(): void {
    const rect = this.container.getBoundingClientRect();
    const size = Math.max(0, Math.floor(Math.min(rect.width, rect.height)));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (size === this.sizePx && dpr === this.dpr) return;
    this.sizePx = size;
    this.dpr = dpr;
    this.canvas.style.width = `${size}px`;
    this.canvas.style.height = `${size}px`;
    this.canvas.width = Math.round(size * dpr);
    this.canvas.height = Math.round(size * dpr);
    this.dirty = true;
  }

  private handlePointer(e: PointerEvent): void {
    const p = this.puzzle;
    if (!p || this.sizePx === 0) return;
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * p.size);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * p.size);
    if (x < 0 || y < 0 || x >= p.size || y >= p.size) return;
    const index = y * p.size + x;
    if (!p.blocked[index]) this.onTap?.(index);
  }

  private frame = (now: number): void => {
    const dt = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, 0.05) : 1 / 60;
    this.lastFrame = now;

    let animating = false;
    const p = this.puzzle;
    if (p) {
      const k = 1 - Math.exp(-dt * TURN_SPEED);
      for (let i = 0; i < this.angles.length; i++) {
        const diff = p.turns[i] - this.angles[i];
        if (Math.abs(diff) > 0.002) {
          this.angles[i] += diff * k;
          animating = true;
        } else if (diff !== 0) {
          this.angles[i] = p.turns[i];
          animating = true;
        }
      }
    }

    let waving = false;
    if (this.winStart >= 0) {
      waving = now - this.winStart < this.winDuration;
      if (!waving) {
        this.winStart = -1;
        this.dirty = true; // последний кадр — без вспышки
      }
    }

    const flashing = this.flashIndex >= 0 && now - this.flashStart < FLASH_MS + 50;
    if (animating || waving || flashing || this.dirty) {
      this.draw(now);
      this.dirty = false;
    }
    this.rafId = requestAnimationFrame(this.frame);
  };

  private draw(now: number): void {
    const { ctx, puzzle } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.sizePx, this.sizePx);
    if (!puzzle || this.sizePx === 0) return;

    const n = puzzle.size;
    const cell = this.sizePx / n;
    const gap = Math.max(2, cell * 0.06);
    const pipeWidth = cell * 0.14;
    const waveT = this.winStart >= 0 ? (now - this.winStart) / 1000 : -1;

    for (let i = 0; i < n * n; i++) {
      const x0 = (i % n) * cell;
      const y0 = Math.floor(i / n) * cell;
      const cx = x0 + cell / 2;
      const cy = y0 + cell / 2;

      // Дырка фигурного поля — только едва заметная точка
      if (puzzle.blocked[i]) {
        circle(ctx, cx, cy, Math.max(1.5, cell * 0.04), '#1a2340');
        continue;
      }

      const net = this.owner[i] >= 0 ? NETWORKS[this.owner[i] % NETWORKS.length] : null;
      const flash = waveT >= 0 ? Math.max(0, 1 - Math.abs(waveT * WAVE_SPEED - this.distances[i]) / 1.3) : 0;

      // Плитка
      roundRect(ctx, x0 + gap / 2, y0 + gap / 2, cell - gap, cell - gap, cell * 0.16);
      ctx.fillStyle = net ? COLORS.tileOn : COLORS.tile;
      ctx.fill();
      if (flash > 0 && net) {
        ctx.fillStyle = net.glow.replace(/[\d.]+\)$/, `${0.5 * flash})`);
        ctx.fill();
      }

      // Трубы (поворачиваются вместе с плиткой)
      const mask = puzzle.base[i];
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((this.angles[i] * Math.PI) / 2);
      if (net) strokeArms(ctx, mask, cell / 2, pipeWidth * 2.6, net.glow);
      strokeArms(ctx, mask, cell / 2, pipeWidth, net ? net.pipe : COLORS.pipe);
      ctx.restore();

      const sourceIndex = puzzle.sources.indexOf(i);
      if (sourceIndex >= 0) drawSource(ctx, cx, cy, cell, NETWORKS[sourceIndex % NETWORKS.length]);
      else if (bitCount(mask) === 1) drawLamp(ctx, cx, cy, cell, net !== null, flash);

      // Закреплённая подсказкой плитка — золотая точка в углу
      if (this.locked.has(i)) circle(ctx, x0 + cell - gap - cell * 0.1, y0 + gap + cell * 0.1, cell * 0.055, COLORS.lock);
      // Только что подсказанная — золотое кольцо, которое гаснет
      const sinceFlash = now - this.flashStart;
      if (i === this.flashIndex && sinceFlash < FLASH_MS) {
        roundRect(ctx, x0 + gap / 2 + 1, y0 + gap / 2 + 1, cell - gap - 2, cell - gap - 2, cell * 0.16);
        ctx.lineWidth = Math.max(2, cell * 0.05);
        ctx.strokeStyle = `rgba(255, 209, 102, ${1 - sinceFlash / FLASH_MS})`;
        ctx.stroke();
      }
    }

    // Поле без краёв: пунктирная рамка — «края склеены»
    if (puzzle.wrap) {
      ctx.save();
      ctx.setLineDash([cell * 0.18, cell * 0.14]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = COLORS.wrapEdge;
      ctx.strokeRect(1, 1, this.sizePx - 2, this.sizePx - 2);
      ctx.restore();
    }
  }
}

function strokeArms(ctx: CanvasRenderingContext2D, mask: number, length: number, width: number, color: string): void {
  // Все «руки» — один путь: полупрозрачное свечение не накладывается само на себя.
  // Каждая рука чуть заходит за центр, чтобы на изгибе не было «выкуса».
  const back = width / 2;
  ctx.beginPath();
  for (let d = 0; d < 4; d++) {
    if (!(mask & (1 << d))) continue;
    ctx.moveTo(-DX[d] * back, -DY[d] * back);
    ctx.lineTo(DX[d] * length, DY[d] * length);
  }
  ctx.lineCap = 'butt';
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function drawSource(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cell: number,
  net: (typeof NETWORKS)[number],
): void {
  circle(ctx, cx, cy, cell * 0.32, net.halo);
  circle(ctx, cx, cy, cell * 0.21, net.ring);
  circle(ctx, cx, cy, cell * 0.12, COLORS.sourceCore);
}

function drawLamp(ctx: CanvasRenderingContext2D, cx: number, cy: number, cell: number, on: boolean, flash: number): void {
  if (on) {
    circle(ctx, cx, cy, cell * (0.3 + 0.08 * flash), COLORS.lampGlow);
    circle(ctx, cx, cy, cell * 0.17, COLORS.lampOn);
    circle(ctx, cx, cy, cell * 0.07, COLORS.lampCore);
    return;
  }
  circle(ctx, cx, cy, cell * 0.17, COLORS.lampOff);
  ctx.lineWidth = Math.max(1.5, cell * 0.03);
  ctx.strokeStyle = COLORS.lampOffRing;
  ctx.stroke();
}

function circle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

// ctx.roundRect есть не во всех встроенных браузерах телефонов — рисуем сами
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
