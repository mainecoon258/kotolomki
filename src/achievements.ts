import {
  friendGames as runFriendGames,
  parseProgress as parseCatRun,
  totalStats as runTotals,
  type CatRunProgress,
} from './games/catrun/progress';
import { parseProgress as parseIskra, totalStars, type IskraProgress } from './games/iskra/progress';
import { PICTURES, pictureSize } from './games/nonogram/pictures';
import { parseProgress as parseNonogram, type NonogramProgress } from './games/nonogram/progress';
import { DIFFICULTIES } from './games/sudoku/generator';
import { parseProgress as parseSudoku, totalStats, type SudokuProgress } from './games/sudoku/progress';
import { DIFFICULTIES as SWEEPER_LEVELS } from './games/sweeper/logic';
import {
  parseProgress as parseSweeper,
  totalStats as sweeperTotals,
  type SweeperProgress,
} from './games/sweeper/progress';
import {
  friendGames,
  parseProgress as parseTicTacToe,
  totalStats as tttTotals,
  wonOn,
  type TicTacToeProgress,
} from './games/tictactoe/progress';

/**
 * Достижения сборника. Каждое вычисляется из сохранений игр — во время игры ничего
 * дополнительно записывать не нужно: оболочка пересчитывает их после каждого сохранения.
 *
 * Чтобы добавить достижение: дописать его в ACHIEVEMENTS (id не меняются — по ним хранится,
 * что уже открыто).
 */

export interface GameData {
  iskra: IskraProgress;
  sudoku: SudokuProgress;
  nonogram: NonogramProgress;
  sweeper: SweeperProgress;
  tictactoe: TicTacToeProgress;
  catrun: CatRunProgress;
}

export type AchievementGroup = 'iskra' | 'sudoku' | 'nonogram' | 'sweeper' | 'tictactoe' | 'catrun' | 'all';

export interface Achievement {
  id: string;
  group: AchievementGroup;
  icon: string;
  title: string;
  description: string;
  /** Сколько нужно сделать. */
  target: number;
  /** Сколько уже сделано (может быть больше target). */
  current(data: GameData): number;
}

export const GROUP_TITLES: Record<AchievementGroup, string> = {
  iskra: 'Искра',
  sudoku: 'Судоку',
  nonogram: 'Котограммы',
  sweeper: 'Котосапёр',
  tictactoe: 'Крестики-нолики',
  catrun: 'Котобег',
  all: 'Сборник',
};

/** Разобрать сохранения всех игр (ключ — id игры, значение — сохранённая строка). */
export function readGameData(raws: Record<string, string | null | undefined>): GameData {
  return {
    iskra: parseIskra(raws.iskra ?? null),
    sudoku: parseSudoku(raws.sudoku ?? null),
    nonogram: parseNonogram(raws.nonogram ?? null),
    sweeper: parseSweeper(raws.sweeper ?? null),
    tictactoe: parseTicTacToe(raws.tictactoe ?? null),
    catrun: parseCatRun(raws.catrun ?? null),
  };
}

// ---------- Помощники ----------

const passedLevels = (d: GameData) => Object.keys(d.iskra.stars).map(Number);
const passedBetween = (d: GameData, from: number, to: number) =>
  passedLevels(d).filter((n) => n >= from && n <= to).length;
const pictureIds = new Set(PICTURES.map((p) => p.id));
const solvedPictures = (d: GameData) => d.nonogram.solved.filter((id) => pictureIds.has(id));
const cats = PICTURES.filter((p) => p.chapter === 'cats').map((p) => p.id);
const bigPictures = PICTURES.filter((p) => pictureSize(p) >= 12).map((p) => p.id);

export const ACHIEVEMENTS: Achievement[] = [
  // ---------- Искра ----------
  {
    id: 'iskra.first',
    group: 'iskra',
    icon: '⚡',
    title: 'Первая искра',
    description: 'Пройди первый уровень «Искры»',
    target: 1,
    current: (d) => passedLevels(d).length,
  },
  {
    id: 'iskra.ten',
    group: 'iskra',
    icon: '🔌',
    title: 'Электрик',
    description: 'Пройди 10 уровней',
    target: 10,
    current: (d) => passedLevels(d).length,
  },
  {
    id: 'iskra.chapter-start',
    group: 'iskra',
    icon: '💡',
    title: 'Все лампы горят',
    description: 'Пройди главу «Первые искры» (уровни 1–20)',
    target: 20,
    current: (d) => passedBetween(d, 1, 20),
  },
  {
    id: 'iskra.chapter-holes',
    group: 'iskra',
    icon: '🧩',
    title: 'Фигурист',
    description: 'Пройди главу «Фигурные поля» (уровни 21–35)',
    target: 15,
    current: (d) => passedBetween(d, 21, 35),
  },
  {
    id: 'iskra.chapter-cores',
    group: 'iskra',
    icon: '🌈',
    title: 'Энергосеть',
    description: 'Пройди главу «Несколько ядер» (уровни 36–50)',
    target: 15,
    current: (d) => passedBetween(d, 36, 50),
  },
  {
    id: 'iskra.wrap',
    group: 'iskra',
    icon: '🌀',
    title: 'Без краёв',
    description: 'Пройди 10 уровней главы «Без краёв»',
    target: 10,
    current: (d) => passedBetween(d, 51, Infinity),
  },
  {
    id: 'iskra.stars',
    group: 'iskra',
    icon: '⭐',
    title: 'Звездочёт',
    description: 'Собери 50 звёзд',
    target: 50,
    current: (d) => totalStars(d.iskra),
  },
  {
    id: 'iskra.perfect',
    group: 'iskra',
    icon: '🌟',
    title: 'Перфекционист',
    description: 'Пройди 20 уровней на три звезды',
    target: 20,
    current: (d) => Object.values(d.iskra.stars).filter((s) => s === 3).length,
  },

  // ---------- Судоку ----------
  {
    id: 'sudoku.first',
    group: 'sudoku',
    icon: '🔢',
    title: 'Первое судоку',
    description: 'Реши любое судоку',
    target: 1,
    current: (d) => totalStats(d.sudoku).solved,
  },
  {
    id: 'sudoku.clean',
    group: 'sudoku',
    icon: '🧠',
    title: 'Сам справился',
    description: 'Реши судоку без подсказок',
    target: 1,
    current: (d) => totalStats(d.sudoku).clean,
  },
  {
    id: 'sudoku.clean10',
    group: 'sudoku',
    icon: '🎓',
    title: 'Без шпаргалок',
    description: 'Реши 10 судоку без подсказок',
    target: 10,
    current: (d) => totalStats(d.sudoku).clean,
  },
  {
    id: 'sudoku.hard',
    group: 'sudoku',
    icon: '🥜',
    title: 'Крепкий орешек',
    description: 'Реши судоку уровня «Сложный»',
    target: 1,
    current: (d) => d.sudoku.stats.hard.solved,
  },
  {
    id: 'sudoku.expert',
    group: 'sudoku',
    icon: '🎖️',
    title: 'Эксперт',
    description: 'Реши судоку уровня «Эксперт»',
    target: 1,
    current: (d) => d.sudoku.stats.expert.solved,
  },
  {
    id: 'sudoku.all-levels',
    group: 'sudoku',
    icon: '🪜',
    title: 'Все ступени',
    description: 'Реши судоку на каждом из пяти уровней',
    target: DIFFICULTIES.length,
    current: (d) => DIFFICULTIES.filter((level) => d.sudoku.stats[level].solved > 0).length,
  },
  {
    id: 'sudoku.streak',
    group: 'sudoku',
    icon: '🔥',
    title: 'В ударе',
    description: 'Выиграй 5 судоку подряд',
    target: 6,
    current: (d) => d.sudoku.streak.best,
  },
  {
    id: 'sudoku.fast',
    group: 'sudoku',
    icon: '⏱️',
    title: 'Быстрые лапы',
    description: 'Реши «Средний» или сложнее быстрее 10 минут без подсказок',
    target: 1,
    current: (d) =>
      (['medium', 'hard', 'expert'] as const).some((level) => (d.sudoku.bestTime[level] ?? Infinity) <= 600) ? 1 : 0,
  },
  {
    id: 'sudoku.marathon',
    group: 'sudoku',
    icon: '🏃',
    title: 'Марафон',
    description: 'Реши 50 судоку',
    target: 50,
    current: (d) => totalStats(d.sudoku).solved,
  },

  // ---------- Котограммы ----------
  {
    id: 'nonogram.first',
    group: 'nonogram',
    icon: '🐾',
    title: 'Первая картинка',
    description: 'Разгадай любую котограмму',
    target: 1,
    current: (d) => solvedPictures(d).length,
  },
  {
    id: 'nonogram.cats',
    group: 'nonogram',
    icon: '🐱',
    title: 'Котовед',
    description: 'Разгадай все картинки главы «Коты»',
    target: cats.length,
    current: (d) => cats.filter((id) => d.nonogram.solved.includes(id)).length,
  },
  {
    id: 'nonogram.clean',
    group: 'nonogram',
    icon: '👁️',
    title: 'Зоркий глаз',
    description: 'Разгадай 10 картинок без подсказок',
    target: 10,
    current: (d) => solvedPictures(d).filter((id) => !d.nonogram.hints[id]).length,
  },
  {
    id: 'nonogram.big',
    group: 'nonogram',
    icon: '🖼️',
    title: 'Большая картина',
    description: 'Разгадай картинку 12×12',
    target: 1,
    current: (d) => bigPictures.filter((id) => d.nonogram.solved.includes(id)).length,
  },
  {
    id: 'nonogram.all',
    group: 'nonogram',
    icon: '🏛️',
    title: 'Галерея собрана',
    description: 'Разгадай все картинки',
    target: PICTURES.length,
    current: (d) => solvedPictures(d).length,
  },

  // ---------- Котосапёр ----------
  {
    id: 'sweeper.first',
    group: 'sweeper',
    icon: '🥒',
    title: 'Первая грядка',
    description: 'Расчисти любое поле в «Котосапёре»',
    target: 1,
    current: (d) => sweeperTotals(d.sweeper).solved,
  },
  {
    id: 'sweeper.clean',
    group: 'sweeper',
    icon: '🐾',
    title: 'Чистые лапки',
    description: 'Расчисти поле без подсказок и ни разу не наступив на огурец',
    target: 1,
    current: (d) => sweeperTotals(d.sweeper).clean,
  },
  {
    id: 'sweeper.all-levels',
    group: 'sweeper',
    icon: '🪴',
    title: 'Все грядки',
    description: 'Расчисти поле на каждом из пяти уровней',
    target: SWEEPER_LEVELS.length,
    current: (d) => SWEEPER_LEVELS.filter((level) => d.sweeper.stats[level].solved > 0).length,
  },
  {
    id: 'sweeper.expert',
    group: 'sweeper',
    icon: '🦁',
    title: 'Огуречный эксперт',
    description: 'Расчисти поле уровня «Эксперт»',
    target: 1,
    current: (d) => d.sweeper.stats.expert.solved,
  },
  {
    id: 'sweeper.fast',
    group: 'sweeper',
    icon: '⚡',
    title: 'Молния',
    description: 'Расчисти «Средний» или сложнее быстрее 3 минут без подсказок и ошибок',
    target: 1,
    current: (d) =>
      (['medium', 'hard', 'expert'] as const).some((level) => (d.sweeper.bestTime[level] ?? Infinity) <= 180) ? 1 : 0,
  },
  {
    id: 'sweeper.harvest',
    group: 'sweeper',
    icon: '🧺',
    title: 'Урожай',
    description: 'Расчисти 25 полей',
    target: 25,
    current: (d) => sweeperTotals(d.sweeper).solved,
  },

  // ---------- Крестики-нолики ----------
  {
    id: 'ttt.first',
    group: 'tictactoe',
    icon: '❌',
    title: 'Первая победа',
    description: 'Обыграй кота в крестики-нолики',
    target: 1,
    current: (d) => tttTotals(d.tictactoe).won,
  },
  {
    id: 'ttt.wise-draw',
    group: 'tictactoe',
    icon: '🤝',
    title: 'Ничья с мудрецом',
    description: 'Сыграй вничью с Мудрым котом на поле 3×3 — обыграть его там нельзя',
    target: 1,
    current: (d) => d.tictactoe.stats.small.wise.drawn,
  },
  {
    id: 'ttt.big',
    group: 'tictactoe',
    icon: '🖐️',
    title: 'Пять в ряд',
    description: 'Обыграй кота на большом поле 10×10',
    target: 1,
    current: (d) => wonOn(d.tictactoe, 'big'),
  },
  {
    id: 'ttt.wise-big',
    group: 'tictactoe',
    icon: '🦉',
    title: 'Мудрее мудрого',
    description: 'Обыграй Мудрого кота на поле 10×10',
    target: 1,
    current: (d) => d.tictactoe.stats.big.wise.won,
  },
  {
    id: 'ttt.friend',
    group: 'tictactoe',
    icon: '👫',
    title: 'Вдвоём веселее',
    description: 'Сыграй партию с другом на одном телефоне',
    target: 1,
    current: (d) => friendGames(d.tictactoe),
  },
  {
    id: 'ttt.wins',
    group: 'tictactoe',
    icon: '🏅',
    title: 'Гроза котов',
    description: 'Обыграй котов 25 раз',
    target: 25,
    current: (d) => tttTotals(d.tictactoe).won,
  },

  // ---------- Котобег ----------
  {
    id: 'run.first',
    group: 'catrun',
    icon: '🏁',
    title: 'Первый забег',
    description: 'Обгони любого кота в «Котобеге»',
    target: 1,
    current: (d) => runTotals(d.catrun).won,
  },
  {
    id: 'run.cat',
    group: 'catrun',
    icon: '🐈',
    title: 'Резвые лапки',
    description: 'Обгони Кота',
    target: 1,
    current: (d) => d.catrun.stats.cat.won,
  },
  {
    id: 'run.wise',
    group: 'catrun',
    icon: '🦊',
    title: 'Хитрее мудреца',
    description: 'Обгони Мудрого кота',
    target: 1,
    current: (d) => d.catrun.stats.wise.won,
  },
  {
    id: 'run.no-fences',
    group: 'catrun',
    icon: '💨',
    title: 'Чистый бег',
    description: 'Обгони кота, не поставив ни одного забора',
    target: 1,
    current: (d) => runTotals(d.catrun).noFences,
  },
  {
    id: 'run.friend',
    group: 'catrun',
    icon: '🎽',
    title: 'Наперегонки',
    description: 'Сыграй партию с другом на одном телефоне',
    target: 1,
    current: (d) => runFriendGames(d.catrun),
  },
  {
    id: 'run.wins',
    group: 'catrun',
    icon: '🥇',
    title: 'Чемпион забегов',
    description: 'Обгони котов 25 раз',
    target: 25,
    current: (d) => runTotals(d.catrun).won,
  },

  // ---------- Сборник ----------
  {
    // id прежний: кто уже получил награду за три игры, сохраняет её
    id: 'all.trio',
    group: 'all',
    icon: '🏆',
    title: 'Знаток Котоломок',
    description: 'Победи хотя бы раз в каждой игре сборника',
    target: 6,
    current: (d) =>
      Number(passedLevels(d).length > 0) +
      Number(totalStats(d.sudoku).solved > 0) +
      Number(solvedPictures(d).length > 0) +
      Number(sweeperTotals(d.sweeper).solved > 0) +
      Number(tttTotals(d.tictactoe).won > 0) +
      Number(runTotals(d.catrun).won > 0),
  },
];
