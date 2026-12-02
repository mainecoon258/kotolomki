import { expect, it } from 'vitest';
import { plural } from './plural';

it('склоняет слово после числа', () => {
  const forms: [string, string, string] = ['ход', 'хода', 'ходов'];
  expect([1, 2, 5, 11, 12, 21, 22, 25, 111, 104].map((n) => `${n} ${plural(n, forms)}`)).toEqual([
    '1 ход',
    '2 хода',
    '5 ходов',
    '11 ходов',
    '12 ходов',
    '21 ход',
    '22 хода',
    '25 ходов',
    '111 ходов',
    '104 хода',
  ]);
});
