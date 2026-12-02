import { unitLabel } from './grid';
import type { Step, Technique } from './solver';

const NAMES: Record<Technique, string> = {
  lastDigit: 'Последняя цифра',
  hiddenSingleBox: 'Единственное место',
  hiddenSingleLine: 'Единственное место',
  nakedSingle: 'Единственная цифра',
  pointing: 'Указывающая пара',
  claiming: 'Линия и квадрат',
  nakedPair: 'Открытая пара',
  hiddenPair: 'Скрытая пара',
  nakedTriple: 'Открытая тройка',
  hiddenTriple: 'Скрытая тройка',
  xWing: 'X-крыло',
  xyWing: 'XY-крыло',
};

export function techniqueName(step: Step): string {
  if (step.technique === 'pointing' && step.pattern.length === 3) return 'Указывающая тройка';
  return NAMES[step.technique];
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const listDigits = (digits: number[]) =>
  digits.length < 2 ? String(digits[0]) : `${digits.slice(0, -1).join(', ')} и ${digits[digits.length - 1]}`;

/** Почему этот ход верен — простыми словами. */
export function explainStep(step: Step): string {
  const [u0, u1] = step.units;
  const d = step.digits[0];
  switch (step.technique) {
    case 'lastDigit':
      return `${capitalize(unitLabel(u0, 'in'))} осталась одна пустая клетка — в ней не хватает только цифры ${d}.`;
    case 'hiddenSingleBox':
    case 'hiddenSingleLine':
      return (
        `${capitalize(unitLabel(u0, 'in'))} цифре ${d} осталось одно место: в остальные клетки она не встаёт, ` +
        `потому что ${d} уже есть в их строках, столбцах или квадратах.`
      );
    case 'nakedSingle':
      return `В отмеченную клетку подходит только ${d}: остальные цифры уже есть в её строке, столбце или квадрате.`;
    case 'pointing':
      return (
        `${capitalize(unitLabel(u0, 'in'))} цифра ${d} может стоять только ${unitLabel(u1, 'in')}. ` +
        `Значит, в остальных клетках ${unitLabel(u1, 'of')} цифры ${d} быть не может.`
      );
    case 'claiming':
      return (
        `${capitalize(unitLabel(u0, 'in'))} цифра ${d} может стоять только внутри ${unitLabel(u1, 'of')}. ` +
        `Значит, в остальных клетках ${unitLabel(u1, 'of')} цифры ${d} быть не может.`
      );
    case 'nakedPair':
    case 'nakedTriple': {
      const count = step.technique === 'nakedPair' ? 'Две отмеченные клетки' : 'Три отмеченные клетки';
      return (
        `${count} ${unitLabel(u0, 'in')} вместе могут содержать только ${listDigits(step.digits)}. ` +
        `Эти цифры займут их, поэтому в других клетках ${unitLabel(u0, 'of')} их быть не может.`
      );
    }
    case 'hiddenPair':
    case 'hiddenTriple': {
      const count = step.technique === 'hiddenPair' ? 'две отмеченные клетки' : 'три отмеченные клетки';
      return (
        `${capitalize(unitLabel(u0, 'in'))} цифры ${listDigits(step.digits)} помещаются только в ${count}. ` +
        `Значит, других цифр в этих клетках быть не может.`
      );
    }
    case 'xWing': {
      const byRows = step.units[0] < 9;
      const base = step.units.slice(0, 2).map((u) => (u % 9) + 1);
      const cross = step.units.slice(2).map((u) => (u % 9) + 1);
      const [baseName, crossName, crossOf] = byRows
        ? ['строках', 'столбцах', 'столбцов']
        : ['столбцах', 'строках', 'строк'];
      return (
        `В ${baseName} ${base[0]} и ${base[1]} цифра ${d} может стоять только в ${crossName} ${cross[0]} и ${cross[1]}. ` +
        `Как ни расставь, она займёт оба этих места по разу — значит, в остальных клетках ${crossOf} ` +
        `${cross[0]} и ${cross[1]} цифры ${d} быть не может.`
      );
    }
    case 'xyWing': {
      const [a, b, c] = step.digits;
      return (
        `Центральная клетка может быть только ${a} или ${b}. Если там ${a} — цифра ${c} окажется в одной ` +
        `«клешне», если ${b} — в другой. В любом случае клетки, которые видят обе «клешни», не могут содержать ${c}.`
      );
    }
  }
}

/** Где искать следующий ход — первая, самая мягкая ступень подсказки. */
export function whereText(step: Step): string {
  if (step.technique === 'nakedSingle') return 'Посмотри на отмеченную клетку — в неё подходит только одна цифра.';
  return `Следующую цифру можно поставить ${unitLabel(step.units[0], 'in')}.`;
}
