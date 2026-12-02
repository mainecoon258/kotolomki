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

export function isPeer(a: number, b: number): boolean {
  return a !== b && (ROW_OF[a] === ROW_OF[b] || COL_OF[a] === COL_OF[b] || BOX_OF[a] === BOX_OF[b]);
}

export function bitCount(mask: number): number {
  let count = 0;
  for (let m = mask; m; m &= m - 1) count++;
  return count;
}
