import { iskra } from './iskra';
import { sudoku } from './sudoku';
import type { GameInfo } from './types';

/** Все головоломки сборника — в том порядке, в каком они стоят в меню. */
export const GAMES: GameInfo[] = [iskra, sudoku];
