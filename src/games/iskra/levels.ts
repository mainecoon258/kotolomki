import { mulberry32 } from '../../lib/rng';
import { generate, type Puzzle, type PuzzleOptions } from './puzzle';

export interface Chapter {
  id: string;
  title: string;
  first: number;
  /** null — глава бесконечная. */
  last: number | null;
  /** Объяснение новой механики перед первым уровнем главы. */
  intro: string | null;
}

export const CHAPTERS: Chapter[] = [
  { id: 'start', title: 'Первые искры', first: 1, last: 20, intro: null },
  {
    id: 'holes',
    title: 'Фигурные поля',
    first: 21,
    last: 35,
    intro: 'В этих полях есть пустые клетки без плиток. Трубы не должны упираться ни в пустоту, ни в край поля.',
  },
  {
    id: 'cores',
    title: 'Несколько ядер',
    first: 36,
    last: 50,
    intro:
      'На поле два или три ядра, и у каждого своя сеть своего цвета. Сети не обязаны соединяться — но гореть должны все лампы.',
  },
  {
    id: 'wrap',
    title: 'Без краёв',
    first: 51,
    last: null,
    intro:
      'У этого поля нет краёв: труба, ушедшая за правый край, выходит слева, а ушедшая вниз — сверху. Ядро может оказаться где угодно.',
  },
];

export function chapterOf(level: number): Chapter {
  return CHAPTERS.find((c) => level >= c.first && (c.last === null || level <= c.last)) ?? CHAPTERS[0];
}

/** Первая глава — как в самой первой версии игры (уровни у игроков не должны поменяться). */
function classicSize(level: number): number {
  if (level <= 2) return 3;
  if (level <= 5) return 4;
  if (level <= 10) return 5;
  if (level <= 18) return 6;
  return 7;
}

export function configFor(level: number): PuzzleOptions {
  const chapter = chapterOf(level);
  const step = level - chapter.first; // номер уровня внутри главы, с нуля
  switch (chapter.id) {
    case 'holes': {
      const size = step < 7 ? 6 : 7;
      // От 15% до 25% клеток — дырки
      const share = 0.15 + 0.1 * (step / 14);
      return { size, holes: Math.round(size * size * share) };
    }
    case 'cores': {
      const size = step < 7 ? 6 : 7;
      return { size, sources: step < 10 ? 2 : 3 };
    }
    case 'wrap': {
      const size = step < 5 ? 4 : step < 15 ? 5 : step < 30 ? 6 : 7;
      return { size, wrap: true };
    }
    default:
      return { size: classicSize(level) };
  }
}

export function createLevel(level: number): Puzzle {
  const seed = Math.imul(level, 0x9e3779b1) ^ 0x2545f491;
  return generate(configFor(level), mulberry32(seed));
}
