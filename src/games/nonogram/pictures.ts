/**
 * Картинки-коты. Каждая строка рисунка — строка поля: «.» — пустая клетка, буква — закрашенная
 * клетка этого цвета (цвета видны, когда картинка разгадана). Во время решения все закрашенные
 * клетки одноцветные — поэтому глаза, нос и пятна рисуем «дырками» или учитываем в силуэте.
 *
 * Чтобы добавить картинку: дописать её в PICTURES и прогнать `npm test` — тест проверит,
 * что она решается логикой (или скажет, сколько клеток придётся открыть заранее).
 */

const COLORS: Record<string, string> = {
  o: '#f4a259', // рыжий
  O: '#d9822b', // тёмно-рыжий
  g: '#a7b0c4', // серый
  G: '#7d879e', // тёмно-серый
  k: '#5d6886', // «чёрный» — светлее фона, чтобы был виден
  w: '#f1f3f8', // белый
  p: '#f4a3b4', // розовый
  y: '#ffd166', // жёлтый
  b: '#5eb3ff', // голубой
  B: '#3a7bd5', // синий
  r: '#ff6b6b', // красный
  n: '#a0714f', // коричневый
  N: '#6e4a30', // тёмно-коричневый
};

export interface Picture {
  id: string;
  title: string;
  rows: string[];
}

export const PICTURES: Picture[] = [
  {
    id: 'kitten',
    title: 'Котёнок',
    rows: ['o...o', 'oo.oo', 'ooooo', 'o.o.o', '.opo.'],
  },
  {
    id: 'paw',
    title: 'Лапка',
    rows: ['p.p.p', '.....', '.ppp.', 'ppppp', '.ppp.'],
  },
  {
    id: 'fishling',
    title: 'Рыбка',
    rows: ['.....', '.yy.y', 'yyyyy', '.yy.y', '.....'],
  },
  {
    id: 'gray-face',
    title: 'Серая мордочка',
    rows: ['gg....gg', 'ggg..ggg', 'gggggggg', 'gg.gg.gg', 'gggggggg', 'gggppggg', '.gggggg.', '..gggg..'],
  },
  {
    id: 'heart',
    title: 'Сердечко',
    rows: ['.rr..rr.', 'rwrrrrrr', 'rrrrrrrr', 'rrrrrrrr', '.rrrrrr.', '..rrrr..', '...rr...', '........'],
  },
  {
    id: 'mouse',
    title: 'Мышка',
    rows: ['pp....pp', 'ppg..gpp', '.gggggg.', '.g.gg.g.', '.gggggg.', '..gppg..', '...gg...', '........'],
  },
  {
    id: 'bowl',
    title: 'Миска с кормом',
    rows: ['........', '...yy...', '.yyyyyy.', 'BBBBBBBB', 'bbbbbbbb', '.bbbbbb.', '..bbbb..', '........'],
  },
  {
    id: 'fishbone',
    title: 'Рыбья косточка',
    rows: ['..w.w...', '..w.w.w.', 'w.w.w.ww', 'wwwwwwww', 'w.w.w.ww', '..w.w.w.', '..w.w...', '........'],
  },
  {
    id: 'black-cat',
    title: 'Чёрный кот',
    rows: [
      '..k...k...',
      '..kk.kk...',
      '..kkkkk...',
      '..k.k.k...',
      '..kkkkk...',
      '...kkk....',
      '..kkkkk...',
      '.kkkkkkk..',
      '.kkkkkkk.k',
      '.kkkkkkkkk',
    ],
  },
  {
    id: 'box-cat',
    title: 'Кот в коробке',
    rows: [
      '.o......o.',
      '.oo....oo.',
      '.oooooooo.',
      '.oo.oo.oo.',
      '.oooooooo.',
      '..oooooo..',
      'nnoonnoonn',
      'nn......nn',
      'nn......nn',
      'nnnnnnnnnn',
    ],
  },
  {
    id: 'big-fish',
    title: 'Большая рыба',
    rows: [
      '..........',
      '...BBB....',
      '.bbbbbb..B',
      'bb.bbbbbBB',
      'bbbbbbbbB.',
      'bbbbbbbbB.',
      '.bbbbbbbBB',
      '...bbbb..B',
      '....BB....',
      '..........',
    ],
  },
  {
    id: 'maine-coon',
    title: 'Мейн-кун',
    rows: [
      '.N........N.',
      '.nn......nn.',
      '.nnn....nnn.',
      '.nnnnnnnnnn.',
      'nnnnnnnnnnnn',
      'nnn..nn..nnn',
      'nnnnnnnnnnnn',
      'nnnnnwwnnnnn',
      'nnnwwppwwnnn',
      '.nnwwwwwwnn.',
      '.nnnwwwwnnn.',
      '...nnnnnn...',
    ],
  },
  {
    id: 'tail-up',
    title: 'Хвост трубой',
    rows: [
      '............',
      '..........o.',
      '.o.o......o.',
      '.ooo......o.',
      'oo.oo.....o.',
      'ooooo....oo.',
      '.oooooooooo.',
      '..ooOooOooo.',
      '..ooooooooo.',
      '..o.o..o.o..',
      '..o.o..o.o..',
      '.oo.oo.oo.oo',
    ],
  },
];

export function pictureSize(p: Picture): number {
  return p.rows.length;
}

/** Решение: какие клетки закрашены. */
export function pictureSolution(p: Picture): boolean[] {
  return p.rows.flatMap((row) => Array.from(row, (ch) => ch !== '.'));
}

/** Цвет каждой клетки для финального показа (null — пусто). */
export function pictureColors(p: Picture): (string | null)[] {
  return p.rows.flatMap((row) => Array.from(row, (ch) => (ch === '.' ? null : (COLORS[ch] ?? '#ffffff'))));
}
