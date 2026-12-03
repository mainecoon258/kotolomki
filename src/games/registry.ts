import { catrun } from './catrun';
import { iskra } from './iskra';
import { nonogram } from './nonogram';
import { sudoku } from './sudoku';
import { sweeper } from './sweeper';
import { tictactoe } from './tictactoe';
import type { GameInfo } from './types';

/** Все головоломки сборника — в том порядке, в каком они стоят в меню. */
export const GAMES: GameInfo[] = [iskra, sudoku, nonogram, sweeper, tictactoe, catrun];
