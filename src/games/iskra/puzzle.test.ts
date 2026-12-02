import { describe, expect, it } from 'vitest';
import { CHAPTERS, chapterOf, configFor, createLevel } from './levels';
import {
  bitCount,
  hintTile,
  isSolved,
  maskAt,
  neighbor,
  networkDistances,
  owners,
  par,
  rotateMask,
  starsFor,
  turnsToSolve,
} from './puzzle';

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
  // Все главы: по нескольку уровней из начала, середины и конца
  const levels = [...Array.from({ length: 70 }, (_, i) => i + 1), 80, 90, 100];

  it.each(levels)('уровень %i: решаемый, перемешан, сеть покрывает всё поле', (n) => {
    const p = createLevel(n);
    const config = configFor(n);
    expect(p.size).toBe(config.size);
    expect(p.wrap).toBe(config.wrap ?? false);
    expect(p.blocked.filter(Boolean).length).toBe(config.holes ?? 0);
    expect(p.sources.length).toBe(config.sources ?? 1);
    expect(p.sources.every((s) => !p.blocked[s])).toBe(true);
    // У каждой свободной клетки есть трубы, у дырок — нет
    p.base.forEach((m, i) => expect(bitCount(m) >= 1).toBe(!p.blocked[i]));
    expect(isSolved(p)).toBe(false);
    expect(par(p)).toBeGreaterThan(0);

    // Повернём каждую плитку в решённое положение — уровень должен засчитаться
    p.turns = p.turns.map((t, i) => t + turnsToSolve(p.base[i], t));
    expect(p.turns.every((_, i) => maskAt(p, i) === p.base[i])).toBe(true);
    expect(isSolved(p)).toBe(true);
    // Каждое ядро питает свою отдельную сеть, и сети соразмерны: ни одна не меньше половины средней
    const owner = owners(p);
    p.sources.forEach((s, k) => expect(owner[s]).toBe(k));
    expect(new Set(owner.filter((o) => o >= 0)).size).toBe(p.sources.length);
    const sizes = p.sources.map((_, k) => owner.filter((o) => o === k).length);
    const average = sizes.reduce((a, b) => a + b, 0) / sizes.length;
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(average / 2);
  });

  it('один и тот же уровень одинаков при каждом запуске', () => {
    expect(createLevel(7)).toEqual(createLevel(7));
    expect(createLevel(7)).not.toEqual(createLevel(8));
    expect(createLevel(60)).toEqual(createLevel(60));
  });

  it('уровни 1–20 не изменились по сравнению с первой версией игры', () => {
    const parts: string[] = [];
    for (let n = 1; n <= 20; n++) {
      const p = createLevel(n);
      parts.push(`${n}:${p.size}:${p.base.map((m) => m.toString(16)).join('')}:${p.initialTurns.join('')}`);
    }
    const text = parts.join('|');
    let hash = 0x811c9dc5;
    for (const ch of text) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    expect(text.length).toBe(1284);
    expect(hash.toString(16)).toBe('fa7fd87e');
  });

  it('главы идут подряд, без пропусков', () => {
    for (let i = 1; i < CHAPTERS.length; i++) expect(CHAPTERS[i].first).toBe((CHAPTERS[i - 1].last ?? 0) + 1);
    expect(chapterOf(1).id).toBe('start');
    expect(chapterOf(25).id).toBe('holes');
    expect(chapterOf(40).id).toBe('cores');
    expect(chapterOf(500).id).toBe('wrap');
  });
});

describe('поле без краёв', () => {
  it('сосед за правым краем — первая клетка той же строки', () => {
    const p = createLevel(51);
    const n = p.size;
    expect(neighbor(p, n - 1, 1)).toBe(0);
    expect(neighbor(p, 0, 0)).toBe((n - 1) * n);
  });
});

describe('подсказка', () => {
  it.each([1, 15, 30, 45, 60])('уровень %i проходится одними подсказками, начиная от ядра', (n) => {
    const p = createLevel(n);
    const used = new Set<number>();
    let previous = -1;
    for (let guard = 0; guard < p.size * p.size && !isSolved(p); guard++) {
      const i = hintTile(p, used);
      expect(i).toBeGreaterThanOrEqual(0);
      // Подсказки идут от ядра наружу: каждая не ближе предыдущей
      const dist = networkDistances(p)[i];
      expect(dist).toBeGreaterThanOrEqual(previous);
      previous = dist;
      p.turns[i] += turnsToSolve(p.base[i], p.turns[i]);
      used.add(i);
    }
    expect(isSolved(p)).toBe(true);
    expect(hintTile(p, used)).toBe(-1);
  });
});

describe('звёзды', () => {
  it('3 — в пределах цели, 2 — до полутора целей, иначе 1', () => {
    expect(starsFor(10, 10)).toBe(3);
    expect(starsFor(15, 10)).toBe(2);
    expect(starsFor(16, 10)).toBe(1);
  });
});
