import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, GROUP_TITLES, readGameData } from './achievements';
import { PICTURES } from './games/nonogram/pictures';
import type { Platform } from './platform';
import { AchievementTracker } from './shell/achievements';

const status = (raws: Record<string, string>) => {
  const data = readGameData(raws);
  return Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a.current(data) >= a.target]));
};

describe('список достижений', () => {
  it('у каждого свой id, понятная цель и известная группа', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) {
      expect(a.target).toBeGreaterThanOrEqual(1);
      expect(GROUP_TITLES[a.group]).toBeTruthy();
    }
  });

  it('без прогресса ничего не открыто', () => {
    expect(Object.values(status({})).some(Boolean)).toBe(false);
  });

  it('открываются по сохранениям игр', () => {
    const stars = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [String(i + 1), 3]));
    const best = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [String(i + 1), 5]));
    const stats = { started: 6, solved: 6, lost: 0, abandoned: 0, solveTime: 1800, playTime: 2000, mistakes: 0, hints: 0, clean: 6 };
    const cats = PICTURES.filter((p) => p.chapter === 'cats').map((p) => p.id);
    const raws = {
      iskra: JSON.stringify({ level: 21, best, stars, seen: [] }),
      sudoku: JSON.stringify({ version: 2, stats: { expert: stats }, streak: { current: 6, best: 6 }, bestTime: { expert: 540 } }),
      nonogram: JSON.stringify({ solved: cats, boards: {}, hints: { kitten: 2 } }),
      sweeper: JSON.stringify({
        version: 1,
        stats: { expert: { started: 2, solved: 1, abandoned: 1, clean: 1, cleanTime: 170 } },
        bestTime: { expert: 170 },
      }),
      tictactoe: JSON.stringify({
        version: 1,
        stats: { small: { wise: { drawn: 3, lost: 1 }, kitten: { won: 2 } } },
        friend: { big: { x: 1, o: 0, drawn: 0 } },
      }),
    };
    // Пять игр из шести — награды за весь сборник ещё нет
    expect(status(raws)['all.trio']).toBe(false);
    const s = status({
      ...raws,
      catrun: JSON.stringify({ version: 1, stats: { cat: { won: 2, lost: 1, noFences: 1 } }, friend: { blue: 0, red: 0 } }),
    });
    expect(s['run.first']).toBe(true);
    expect(s['run.cat']).toBe(true);
    expect(s['run.no-fences']).toBe(true);
    expect(s['run.wise']).toBe(false);
    expect(s['run.friend']).toBe(false);
    expect(s['run.wins']).toBe(false);
    expect(s['ttt.first']).toBe(true);
    expect(s['ttt.wise-draw']).toBe(true);
    expect(s['ttt.friend']).toBe(true);
    expect(s['ttt.big']).toBe(false);
    expect(s['ttt.wise-big']).toBe(false);
    expect(s['ttt.wins']).toBe(false);
    expect(s['sweeper.first']).toBe(true);
    expect(s['sweeper.clean']).toBe(true);
    expect(s['sweeper.expert']).toBe(true);
    expect(s['sweeper.fast']).toBe(true); // эксперт меньше чем за 3 минуты
    expect(s['sweeper.all-levels']).toBe(false);
    expect(s['sweeper.harvest']).toBe(false);
    expect(s['iskra.first']).toBe(true);
    expect(s['iskra.chapter-start']).toBe(true);
    expect(s['iskra.perfect']).toBe(true);
    expect(s['iskra.stars']).toBe(true); // 60 звёзд
    expect(s['iskra.chapter-holes']).toBe(false);
    expect(s['sudoku.expert']).toBe(true);
    expect(s['sudoku.hard']).toBe(false);
    expect(s['sudoku.streak']).toBe(true);
    expect(s['sudoku.fast']).toBe(true); // эксперт за 9 минут
    expect(s['sudoku.clean10']).toBe(false); // только 6 без подсказок
    expect(s['nonogram.cats']).toBe(true);
    expect(s['nonogram.clean']).toBe(true); // 12 котов без подсказок (котёнок — с подсказкой)
    expect(s['nonogram.all']).toBe(false);
    expect(s['all.trio']).toBe(true);
  });
});

describe('учёт открытых', () => {
  function fakePlatform(initial: Record<string, string>) {
    const store = new Map(Object.entries(initial));
    const platform = {
      load: async (key: string) => store.get(key) ?? null,
      save: async (key: string, value: string) => void store.set(key, value),
    } as unknown as Platform;
    return { platform, store };
  }

  it('заработанное раньше открывается тихо, новое — с баннером и только один раз', async () => {
    const { platform, store } = fakePlatform({ iskra_v1: JSON.stringify({ level: 2, stars: { 1: 3 } }) });
    const announced: string[] = [];
    const tracker = new AchievementTracker(platform, ['iskra', 'sudoku', 'nonogram'], (a) => announced.push(a.id));

    const before = await tracker.views();
    expect(before.find((v) => v.def.id === 'iskra.first')?.unlocked).toBe(true);
    expect(announced).toEqual([]);
    expect(JSON.parse(store.get('achievements_v1')!)).toHaveProperty(['iskra.first']);

    const solvedSudoku = JSON.stringify({ version: 2, stats: { easy: { solved: 1, clean: 1, started: 1 } } });
    await tracker.update('sudoku', solvedSudoku);
    expect(announced).toEqual(['sudoku.first', 'sudoku.clean']);
    await tracker.update('sudoku', solvedSudoku);
    expect(announced).toEqual(['sudoku.first', 'sudoku.clean']);
  });
});
