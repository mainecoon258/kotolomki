/**
 * Картинки по главам. Каждая строка рисунка — строка поля: «.» — пустая клетка, буква — закрашенная
 * клетка этого цвета (цвета видны, когда картинка разгадана). Во время решения все закрашенные
 * клетки одноцветные — поэтому глаза, нос и пятна рисуем «дырками» или учитываем в силуэте.
 *
 * Чтобы добавить картинку: дописать её в нужную главу ниже и прогнать `npm test` — тест проверит,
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
  e: '#7bd88f', // зелёный
  E: '#3f9a5a', // тёмно-зелёный
  v: '#b48cff', // фиолетовый
  s: '#f2d3a0', // бежевый
  R: '#c94a4a', // тёмно-красный
};

export const CHAPTERS = [
  { id: 'cats', title: 'Коты' },
  { id: 'nature', title: 'Природа' },
  { id: 'food', title: 'Вкусное' },
  { id: 'things', title: 'Вещи' },
  { id: 'animals', title: 'Звери' },
] as const;

export type ChapterId = (typeof CHAPTERS)[number]['id'];

export interface Picture {
  id: string;
  title: string;
  chapter: ChapterId;
  rows: string[];
}

type Drawing = Omit<Picture, 'chapter'>;

const CATS: Drawing[] = [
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

const NATURE: Drawing[] = [
  {
    id: 'fir',
    title: 'Ёлка',
    rows: ['...yy...', '...ee...', '..eeee..', '...EE...', '.eeeeee.', '..EEEE..', 'eeeeeeee', '...nn...'],
  },
  {
    id: 'mushroom',
    title: 'Гриб',
    rows: ['..rrrr..', '.rrwwrr.', 'rrrrrrrr', 'rwrrrrwr', '...ss...', '...ss...', '..ssss..', '........'],
  },
  {
    id: 'cactus',
    title: 'Кактус',
    rows: [
      '....pp....',
      '....ee....',
      '.e..ee....',
      '.e..ee..e.',
      '.eeeee..e.',
      '....eeeee.',
      '....ee....',
      '..nnnnnn..',
      '..nnnnnn..',
      '...nnnn...',
    ],
  },
  {
    id: 'flower',
    title: 'Цветок',
    rows: [
      '...vvvv...',
      '..vvyyvv..',
      '..vyyyyv..',
      '..vvyyvv..',
      '...vvvv...',
      '....ee....',
      '..eeee....',
      '....eeeee.',
      '....ee....',
      '...EEEE...',
    ],
  },
  {
    id: 'sun',
    title: 'Солнце',
    rows: [
      '....yy....',
      '.y..yy..y.',
      '...oooo...',
      '..oooooo..',
      'yyooooooyy',
      'yyooooooyy',
      '..oooooo..',
      '...oooo...',
      '.y..yy..y.',
      '....yy....',
    ],
  },
  {
    id: 'rain-cloud',
    title: 'Тучка',
    rows: [
      '............',
      '....ggg.....',
      '..gggggggg..',
      '.gggggggggg.',
      'gggggggggggg',
      'GGGGGGGGGGGG',
      '.GGGGGGGGGG.',
      '............',
      '..b..b..b.b.',
      '..b..b..b...',
      '..b..b......',
      '..b.........',
    ],
  },
];

const FOOD: Drawing[] = [
  {
    id: 'donut',
    title: 'Пончик',
    rows: ['..nnnn..', '.npypbn.', 'npppppwn', 'npp..ppn', 'nbp..pyn', 'nppwpppn', '.nppppn.', '..nnnn..'],
  },
  {
    id: 'apple',
    title: 'Яблоко',
    rows: ['....nee.', '.rrrnrr.', 'rwrrrrrr', 'rrrrrrrr', 'rrrrrrrr', 'rrrrrrrr', '.rrrrrr.', '..rr.rr.'],
  },
  {
    id: 'ice-cream',
    title: 'Мороженое',
    rows: [
      '....r.....',
      '...pppp...',
      '..pppppp..',
      '.pppppppp.',
      '.pppppppp.',
      '.nnnnnnnn.',
      '..nnnnnn..',
      '...nnnn...',
      '....nn....',
      '..........',
    ],
  },
  {
    id: 'watermelon',
    title: 'Арбуз',
    rows: [
      '..........',
      'rrrrrrrrrr',
      'rr.rrrr.rr',
      'errrr.rrre',
      'errrrrrrre',
      '.err.rrre.',
      '.eerrrree.',
      '..eeeeee..',
      '...eeee...',
      '..........',
    ],
  },
  {
    id: 'cupcake',
    title: 'Капкейк',
    rows: [
      '.....rr.....',
      '....pppp....',
      '..ppypppbp..',
      '.pppppppppp.',
      'ppbppppwpppp',
      '.pppppppppp.',
      '.nnnnnnnnnn.',
      '.nnn.nn.nnn.',
      '..nn.nn.nn..',
      '..nn.nn.nn..',
      '..nnnnnnnn..',
      '............',
    ],
  },
];

const THINGS: Drawing[] = [
  {
    id: 'key',
    title: 'Ключ',
    rows: ['.yyy....', 'yy.yy...', '.yyy....', '..y.....', '..yy....', '..y.....', '..yyy...', '..y.....'],
  },
  {
    id: 'mug',
    title: 'Кружка',
    rows: ['.w..w...', '..w..w..', 'bbbbbb..', 'bbbbbbbb', 'bbbbbb.b', 'bbbbbbbb', 'bbbbbb..', '.bbbb...'],
  },
  {
    id: 'umbrella',
    title: 'Зонтик',
    rows: [
      '....rr....',
      '..rrwwrr..',
      '.rrrwwrrr.',
      'rrrrwwrrrr',
      'rr..ww..rr',
      '....n.....',
      '....n.....',
      '....n.....',
      '....n.n...',
      '.....n....',
    ],
  },
  {
    id: 'house',
    title: 'Домик',
    rows: [
      '.......n..',
      '....rr.n..',
      '...rrrrn..',
      '..rrrrrr..',
      'RRRRRRRRRR',
      '.ssssssss.',
      '.s..ssNNs.',
      '.s..ssNNs.',
      '.sssssNNs.',
      'eeeeeeeeee',
    ],
  },
  {
    id: 'rocket',
    title: 'Ракета',
    rows: [
      '.....rr.....',
      '....rrrr....',
      '....wwww....',
      '....w..w....',
      '....w..w....',
      '....wwww....',
      '....wwww....',
      '...rwwwwr...',
      '..rrwwwwrr..',
      '..rr.oo.rr..',
      '.....oo.....',
      '.....yy.....',
    ],
  },
  {
    id: 'sailboat',
    title: 'Кораблик',
    rows: [
      '.....nrr....',
      '.....nw.....',
      '....wnww....',
      '...wwnwww...',
      '..wwwnwwww..',
      '.wwwwnwwwww.',
      '.....n......',
      'nnnnnnnnnnnn',
      '.nnnnnnnnnn.',
      '..nnnnnnnn..',
      'bbbbbbbbbbbb',
      '.b.b.b.b.b.b',
    ],
  },
];

const ANIMALS: Drawing[] = [
  {
    id: 'duckling',
    title: 'Утёнок',
    rows: [
      '..........',
      '...yyy....',
      '..yyyyy...',
      '..yy.yyoo.',
      '..yyyyyoo.',
      '...yyyy...',
      'y..yyyyy..',
      'yyyyyyyyyy',
      '.yyyyyyyy.',
      '..yyyyyy..',
    ],
  },
  {
    id: 'owl',
    title: 'Сова',
    rows: [
      '.n......n.',
      '.nn....nn.',
      '.nnnnnnnn.',
      'nwwwnnwwwn',
      'nw.wnnw.wn',
      'nwwwyywwwn',
      'nnnnyynnnn',
      '.nnnnnnnn.',
      '..nnnnnn..',
      '..y.yy.y..',
    ],
  },
  {
    id: 'butterfly',
    title: 'Бабочка',
    rows: [
      '...k..k...',
      'vv..kk..vv',
      'vvv.kk.vvv',
      'vvvvkkvvvv',
      'vvvvkkvvvv',
      '.vvvkkvvv.',
      '..ppkkpp..',
      '.pppkkppp.',
      '.pp.kk.pp.',
      '..........',
    ],
  },
];

const withChapter = (chapter: ChapterId, drawings: Drawing[]): Picture[] =>
  drawings.map((d) => ({ ...d, chapter }));

/** Все картинки по порядку глав (порядок внутри главы — от маленьких к большим). */
export const PICTURES: Picture[] = [
  ...withChapter('cats', CATS),
  ...withChapter('nature', NATURE),
  ...withChapter('food', FOOD),
  ...withChapter('things', THINGS),
  ...withChapter('animals', ANIMALS),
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
