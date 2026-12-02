import { describe, expect, it } from 'vitest';
import { createLevel, sizeForLevel } from './levels';
import { bitCount, isSolved, maskAt, par, poweredCells, rotateMask, turnsToSolve } from './puzzle';

describe('rotateMask', () => {
  it('поворачивает выходы по часовой стрелке', () => {
    expect(rotateMask(0b0001, 1)).toBe(0b0010); // вверх → вправо
    expect(rotateMask(0b1000, 1)).toBe(0b0001); // влево → вверх
    expect(rotateMask(0b0011, 2)).toBe(0b1100);
  });

  it('четыре поворота возвращают плитку на место', () => {
    for (let m = 0; m < 16; m++) expect(rotateMask(m, 4)).toBe(m);
  });
});

describe('уровни', () => {
  const levels = Array.from({ length: 60 }, (_, i) => i + 1);

  it.each(levels)('уровень %i: решаемый, перемешан, у каждой плитки есть трубы', (n) => {
    const p = createLevel(n);
    expect(p.size).toBe(sizeForLevel(n));
    expect(p.base.every((m) => bitCount(m) >= 1)).toBe(true);
    expect(isSolved(p)).toBe(false);
    expect(par(p)).toBeGreaterThan(0);

    // Повернём каждую плитку в решённое положение — уровень должен засчитаться
    p.turns = p.turns.map((t, i) => t + turnsToSolve(p.base[i], t));
    expect(p.turns.every((_, i) => maskAt(p, i) === p.base[i])).toBe(true);
    expect(isSolved(p)).toBe(true);
    expect(poweredCells(p).every(Boolean)).toBe(true);
  });

  it('один и тот же уровень одинаков при каждом запуске', () => {
    expect(createLevel(7)).toEqual(createLevel(7));
    expect(createLevel(7)).not.toEqual(createLevel(8));
  });
});
