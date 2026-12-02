/**
 * Геометрия поля 9×9. Клетки пронумерованы 0…80 построчно: индекс = строка * 9 + столбец.
 * Цифры в масках кандидатов и заметок хранятся битами (1 << цифра), цифры 1…9.
 */

export const SIZE = 9;
export const CELLS = 81;
/** Все цифры 1…9 в виде маски. */
export const ALL_DIGITS = 0b11_1111_1110;

export const ROW_OF: readonly number[] = Array.from({ length: CELLS }, (_, i) => Math.floor(i / SIZE));
export const COL_OF: readonly number[] = Array.from({ length: CELLS }, (_, i) => i % SIZE);
export const BOX_OF: readonly number[] = Array.from(
  { length: CELLS },
  (_, i) => Math.floor(ROW_OF[i] / 3) * 3 + Math.floor(COL_OF[i] / 3),
);

/** «Соседи» клетки — 20 клеток той же строки, столбца и квадрата 3×3. */
export const PEERS: readonly (readonly number[])[] = Array.from({ length: CELLS }, (_, i) => {
  const peers: number[] = [];
  for (let j = 0; j < CELLS; j++) {
    if (j !== i && (ROW_OF[j] === ROW_OF[i] || COL_OF[j] === COL_OF[i] || BOX_OF[j] === BOX_OF[i])) peers.push(j);
  }
  return peers;
});

/**
 * 27 групп, в каждой цифры 1–9 не повторяются: 0–8 — строки, 9–17 — столбцы, 18–26 — квадраты 3×3.
 * Внутри строки клетки идут слева направо, внутри столбца — сверху вниз.
 */
export const UNITS: readonly (readonly number[])[] = [
  ...Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => r * 9 + c)),
  ...Array.from({ length: 9 }, (_, c) => Array.from({ length: 9 }, (_, r) => r * 9 + c)),
  ...Array.from({ length: 9 }, (_, b) =>
    Array.from({ length: 9 }, (_, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3)),
  ),
];

/** Три группы клетки: её строка, столбец и квадрат. */
export const UNITS_OF: readonly (readonly number[])[] = Array.from({ length: CELLS }, (_, i) => [
  ROW_OF[i],
  9 + COL_OF[i],
  18 + BOX_OF[i],
]);

/** Название группы для подсказок: «в строке 3» (form = 'in') или «строки 3» (form = 'of'). */
export function unitLabel(unit: number, form: 'in' | 'of'): string {
  const n = (unit % 9) + 1;
  if (unit < 9) return form === 'in' ? `в строке ${n}` : `строки ${n}`;
  if (unit < 18) return form === 'in' ? `в столбце ${n}` : `столбца ${n}`;
  if (unit < 27) return form === 'in' ? `в квадрате ${n}` : `квадрата ${n}`;
  const arrow = unit === 27 ? '↘' : '↙';
  return form === 'in' ? `на диагонали ${arrow}` : `диагонали ${arrow}`;
}

export function isPeer(a: number, b: number): boolean {
  return a !== b && (ROW_OF[a] === ROW_OF[b] || COL_OF[a] === COL_OF[b] || BOX_OF[a] === BOX_OF[b]);
}

// ---------- Варианты судоку ----------

export const VARIANTS = ['classic', 'diagonal'] as const;
export type Variant = (typeof VARIANTS)[number];

/**
 * Геометрия варианта: какие группы клеток не должны содержать повторов.
 * В классике их 27; в диагональном судоку добавляются две диагонали (группы 27 и 28).
 */
export interface Geometry {
  variant: Variant;
  units: readonly (readonly number[])[];
  /** Группы, в которые входит клетка. */
  unitsOf: readonly (readonly number[])[];
  /** Клетки, которые «видят» данную (общая группа). */
  peers: readonly (readonly number[])[];
  isPeer(a: number, b: number): boolean;
}

function makeGeometry(variant: Variant, units: readonly (readonly number[])[]): Geometry {
  const unitsOf = Array.from({ length: CELLS }, () => [] as number[]);
  units.forEach((unit, u) => unit.forEach((c) => unitsOf[c].push(u)));
  const sees = new Uint8Array(CELLS * CELLS);
  for (const unit of units) for (const a of unit) for (const b of unit) if (a !== b) sees[a * CELLS + b] = 1;
  const peers = Array.from({ length: CELLS }, (_, a) => {
    const list: number[] = [];
    for (let b = 0; b < CELLS; b++) if (sees[a * CELLS + b]) list.push(b);
    return list;
  });
  return { variant, units, unitsOf, peers, isPeer: (a, b) => sees[a * CELLS + b] === 1 };
}

/** Главная (↘) и побочная (↙) диагонали. */
export const DIAGONALS: readonly (readonly number[])[] = [
  Array.from({ length: 9 }, (_, k) => k * 9 + k),
  Array.from({ length: 9 }, (_, k) => k * 9 + (8 - k)),
];

export const CLASSIC: Geometry = makeGeometry('classic', UNITS);
export const DIAGONAL: Geometry = makeGeometry('diagonal', [...UNITS, ...DIAGONALS]);

export const geometryFor = (variant: Variant): Geometry => (variant === 'diagonal' ? DIAGONAL : CLASSIC);

export function bitCount(mask: number): number {
  let count = 0;
  for (let m = mask; m; m &= m - 1) count++;
  return count;
}

/** Младшая цифра в маске. */
export const firstDigit = (mask: number) => 31 - Math.clz32(mask & -mask);

/** Все цифры маски по возрастанию. */
export function digitsOf(mask: number): number[] {
  const digits: number[] = [];
  for (let d = 1; d <= 9; d++) if (mask & (1 << d)) digits.push(d);
  return digits;
}
