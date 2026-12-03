import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../lib/rng';
import { findHint } from './hint';
import {
  DIFFICULTIES,
  FIELD,
  MAX_LEVEL_OF,
  MIN_LEVEL_OF,
  MINE,
  OPEN,
  TECHNIQUE_LEVEL,
  findDeduction,
  floodOpen,
  generateField,
  makeField,
  neighborsOf,
  solveFrom,
  type Difficulty,
  type Field,
  type Technique,
} from './logic';
import { decodeCells, encodeCells, parseProgress, totalStats } from './progress';

const cornersAndCenter = (d: Difficulty) => {
  const { w, h } = FIELD[d];
  return [0, w - 1, (h - 1) * w, w * h - 1, Math.floor(h / 2) * w + Math.floor(w / 2)];
};

describe('генератор полей', () => {
  const cases = DIFFICULTIES.flatMap((d) => [1, 2, 3].flatMap((n) => cornersAndCenter(d).map((f) => [d, n, f] as const)));

  it.each(cases)('%s №%i, первое касание %i: решается логикой, уровень в рамках', (difficulty, number, first) => {
    const { w, h, mines } = FIELD[difficulty];
    const { field, solved, level } = generateField(difficulty, number, first);
    expect(solved).toBe(true);
    expect(field.mines.filter(Boolean).length).toBe(mines);
    // Первая клетка и соседи чистые — первое касание открывает кусок поля
    for (const i of [first, ...neighborsOf(w, h)[first]]) expect(field.mines[i]).toBe(false);
    expect(field.counts[first]).toBe(0);
    expect(solveFrom(field, first, MAX_LEVEL_OF[difficulty])).toEqual({ solved: true, level });
    expect(level).toBeGreaterThanOrEqual(MIN_LEVEL_OF[difficulty]);
    expect(level).toBeLessThanOrEqual(MAX_LEVEL_OF[difficulty]);
  });

  it('одна и та же задача одинакова у всех', () => {
    expect(generateField('medium', 7, 40).field).toEqual(generateField('medium', 7, 40).field);
    expect(generateField('medium', 7, 40).field).not.toEqual(generateField('medium', 8, 40).field);
  });

  it('отпечаток полей не меняется (по нему восстанавливаются начатые партии)', () => {
    const parts: string[] = [];
    for (const d of DIFFICULTIES) {
      for (const n of [1, 2, 5]) {
        const first = cornersAndCenter(d)[n % 5];
        parts.push(`${d}${n}:${generateField(d, n, first).field.mines.map(Number).join('')}`);
      }
    }
    const text = parts.join('|');
    let hash = 0x811c9dc5;
    for (const ch of text) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    expect({ length: text.length, hash: hash.toString(16) }).toEqual({ length: 1859, hash: '4e7ad1d4' });
  });
});

/** Пройти решателем поле шаг за шагом и проверить каждый вывод по настоящей расстановке. */
function checkSteps(field: Field, first: number, seen: Set<Technique>): void {
  const know = new Uint8Array(field.w * field.h);
  floodOpen(field, know, first);
  for (;;) {
    const step = findDeduction(field, know);
    if (!step) return;
    seen.add(step.technique);
    expect(step.safe.length + step.mines.length).toBeGreaterThan(0);
    for (const s of step.safe) expect(field.mines[s]).toBe(false);
    for (const m of step.mines) expect(field.mines[m]).toBe(true);
    for (const c of step.clues) expect(know[c]).toBe(OPEN);
    for (const m of step.mines) know[m] = MINE;
    for (const s of step.safe) floodOpen(field, know, s);
  }
}

describe('решатель', () => {
  it('каждый вывод верен — и на полях без угадывания, и на случайных', () => {
    const seen = new Set<Technique>();
    for (const d of DIFFICULTIES) {
      for (let n = 1; n <= 12; n++) {
        const first = cornersAndCenter(d)[n % 5];
        checkSteps(generateField(d, n, first).field, first, seen);
      }
    }
    // Случайные поля погуще — решатель доходит до места, где нужно угадывать, и не ошибается
    const rng = mulberry32(12345);
    for (let k = 0; k < 150; k++) {
      const w = 10;
      const h = 14;
      const first = 65;
      const keep = new Set([first, ...neighborsOf(w, h)[first]]);
      const layout = Array.from({ length: w * h }, (_, i) => !keep.has(i) && rng() < 0.22);
      checkSteps(makeField(w, h, layout), first, seen);
    }
    expect([...seen].sort()).toEqual(['count', 'pair', 'search', 'single']);
    expect(TECHNIQUE_LEVEL.count).toBe(3);
  });

  it('открытие нуля раскрывает всю пустую область, огурцы не открываются', () => {
    const field = makeField(4, 4, [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, true]);
    const know = new Uint8Array(16);
    const opened = floodOpen(field, know, 0);
    expect(opened.length).toBe(15);
    expect(know[15]).toBe(0);
  });
});

describe('подсказка', () => {
  it('сначала убирает неверную лапку, потом даёт верный ход с объяснением', () => {
    const { field } = generateField('hard', 3, 70);
    const know = new Uint8Array(field.w * field.h);
    floodOpen(field, know, 70);
    const opened = Array.from(know, (v) => v === OPEN);
    const flags = new Array<boolean>(field.w * field.h).fill(false);
    const safeClosed = opened.findIndex((o, i) => !o && !field.mines[i]);
    flags[safeClosed] = true;
    const wrong = findHint(field, opened, flags);
    expect(wrong).toMatchObject({ kind: 'wrongFlag', cell: safeClosed });
    flags[safeClosed] = false;

    // Подсказки одна за другой доводят поле до конца
    const texts = new Set<string>();
    for (let guard = 0; guard < 500; guard++) {
      const hint = findHint(field, opened, flags);
      if (!hint) break;
      expect(hint.kind).toBe('logic');
      if (hint.kind !== 'logic') break;
      expect(hint.text).not.toMatch(/undefined|NaN/);
      texts.add(hint.deduction.technique);
      const { safe, mines } = hint.deduction;
      if (safe.length) {
        const k = Uint8Array.from(opened, (o, i) => (o ? OPEN : flags[i] ? MINE : 0));
        for (const s of safe) floodOpen(field, k, s);
        k.forEach((v, i) => (opened[i] = v === OPEN));
      } else for (const m of mines) flags[m] = true;
      if (opened.every((o, i) => o || field.mines[i])) break;
    }
    expect(opened.every((o, i) => o || field.mines[i])).toBe(true);
    expect(texts.has('single')).toBe(true);
  });
});

describe('сохранение', () => {
  it('клетки переживают запись и чтение', () => {
    const opened = [true, false, false, true];
    const flags = [false, true, false, false];
    expect(encodeCells(opened, flags)).toBe('of.o');
    expect(decodeCells('of.o', 4)).toEqual({ opened, flags });
    expect(decodeCells('of.', 4)).toBeNull();
    expect(decodeCells('ofxo', 4)).toBeNull();
  });

  it('прогресс читается, плохие значения отбрасываются', () => {
    const { w, h } = FIELD.easy;
    const progress = parseProgress(
      JSON.stringify({
        version: 1,
        next: { easy: 4, hard: -1 },
        stats: { easy: { started: 1, solved: 2, lost: 1, abandoned: 0, playTime: 50, hints: 1, mistakes: 0, clean: 1, cleanTime: 40 } },
        streak: { current: 2, best: 1 },
        bestTime: { easy: 40, medium: 'x' },
        difficulty: 'easy',
        current: { gen: 1, difficulty: 'easy', number: 3, first: 5, cells: '.'.repeat(w * h), time: 10, hints: 0, mistakes: 0 },
      }),
    );
    expect(progress.next.easy).toBe(4);
    expect(progress.next.hard).toBe(1);
    expect(progress.stats.easy.started).toBe(3);
    expect(progress.streak).toEqual({ current: 2, best: 2 });
    expect(progress.bestTime).toEqual({ easy: 40 });
    expect(progress.difficulty).toBe('easy');
    expect(progress.current?.number).toBe(3);
    expect(totalStats(progress).solved).toBe(2);
    const broken = parseProgress(JSON.stringify({ current: { gen: 1, difficulty: 'easy', number: 3, first: 5, cells: '..', time: 0, hints: 0, mistakes: 0 } }));
    expect(broken.current).toBeNull();
    expect(parseProgress('{oops').difficulty).toBe('beginner');
  });
});
