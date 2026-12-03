import { plural } from '../../shell/plural';
import { MINE, OPEN, findDeduction, neighborsOf, type Deduction, type Field, type Knowledge } from './logic';

/**
 * Подсказка «Котосапёра»: сначала исправляем ошибку (лапку не на огурце), потом даём
 * ближайший логический ход с объяснением. Угадывать не придётся — поле так устроено.
 */
export type SweeperHint =
  | { kind: 'wrongFlag'; cell: number; text: string }
  | { kind: 'logic'; deduction: Deduction; text: string }
  | { kind: 'reveal'; cell: number; text: string };

const cucumbers = (n: number) => `${n} ${plural(n, ['огурец', 'огурца', 'огурцов'])}`;

/** Что известно игроку: открытые клетки и его лапки (верные — проверяем заранее). */
export function knowledgeFrom(opened: readonly boolean[], flags: readonly boolean[]): Knowledge {
  const know = new Uint8Array(opened.length);
  opened.forEach((o, i) => {
    if (o) know[i] = OPEN;
    else if (flags[i]) know[i] = MINE;
  });
  return know;
}

export function findHint(field: Field, opened: readonly boolean[], flags: readonly boolean[]): SweeperHint | null {
  const wrong = flags.findIndex((f, i) => f && !field.mines[i]);
  if (wrong >= 0) return { kind: 'wrongFlag', cell: wrong, text: 'Лапка стояла не там: под этой клеткой огурца нет. Убрал её.' };

  const know = knowledgeFrom(opened, flags);
  const step = findDeduction(field, know);
  if (step) return { kind: 'logic', deduction: step, text: explain(step, field, know) };

  // Логика не нашла хода (так бывает, только если поле вдруг оказалось с угадыванием) — просто открываем
  const nb = neighborsOf(field.w, field.h);
  const safe = field.mines.map((_, i) => i).filter((i) => !field.mines[i] && !opened[i]);
  if (!safe.length) return null;
  const cell = safe.find((i) => nb[i].some((n) => opened[n])) ?? safe[0];
  return { kind: 'reveal', cell, text: 'Эта клетка безопасна — открыл её.' };
}

/** Объяснение хода простыми словами. Подсказка применяет безопасные клетки, а если их нет — огурцы. */
export function explain(step: Deduction, field: Field, know: Knowledge): string {
  const opensCells = step.safe.length > 0;
  const many = (opensCells ? step.safe : step.mines).length > 1;
  const these = many ? 'эти клетки' : 'эта клетка';
  switch (step.technique) {
    case 'single': {
      const n = field.counts[step.clues[0]];
      if (opensCells) {
        return `Возле цифры ${n} уже ${plural(n, ['отмечен', 'отмечено', 'отмечено'])} ${cucumbers(n)} — больше огурцов рядом нет, ${these} безопасн${many ? 'ы' : 'а'}.`;
      }
      return many
        ? `Возле цифры ${n} закрытых клеток ровно столько, сколько не хватает огурцов, — во всех огурцы. Отметил их лапками.`
        : `Возле цифры ${n} не хватает огурца, а закрытая клетка рядом одна — в ней огурец. Отметил лапкой.`;
    }
    case 'pair': {
      const [a, b] = step.clues.map((c) => field.counts[c]);
      return opensCells
        ? `Сравни подсвеченные цифры ${a} и ${b}: все огурцы, которых не хватает цифре ${b}, лежат в общих с ${a} клетках. Значит, остальные клетки возле ${b} безопасны.`
        : `Сравни подсвеченные цифры ${a} и ${b}: в общих клетках огурцов не больше, чем нужно цифре ${b}. Значит, остальные огурцы цифры ${a} — в её отдельных клетках. Отметил их.`;
    }
    case 'search':
      return opensCells
        ? `Перебери все расстановки огурцов, которые подходят к подсвеченным цифрам: ${many ? 'в этих клетках' : 'в этой клетке'} огурца не оказывается ни разу.`
        : `Перебери все расстановки огурцов, которые подходят к подсвеченным цифрам: ${many ? 'в этих клетках' : 'в этой клетке'} огурец есть всегда. Отметил.`;
    case 'count': {
      let known = 0;
      for (const v of know) if (v === MINE) known++;
      const left = field.total - known;
      return opensCells
        ? `Неотмеченных огурцов осталось ${left}. Если расставить их так, чтобы сошлись все цифры, ${these} всегда остаётся без огурца.`
        : `Неотмеченных огурцов осталось ${left}. Если расставить их так, чтобы сошлись все цифры, ${many ? 'в этих клетках' : 'в этой клетке'} огурец есть всегда. Отметил.`;
    }
  }
}
