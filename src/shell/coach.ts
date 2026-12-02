/**
 * Обучение по шагам: карточка с текстом и подсветка нужного места на экране (остальное затемнено).
 * Шаг может ждать действия игрока (waitFor) — тогда кнопки «Дальше» нет, а игра под подсветкой
 * остаётся живой: можно касаться плиток, клеток и кнопок.
 */
export interface CoachStep {
  text: string;
  /** Что подсветить. Функция — потому что место может сдвинуться (поворот экрана, анимации). */
  target?: () => Element | DOMRect | null;
  /** Ждать действия: вызвать done(), когда игрок его сделал. Возвращает функцию отписки. */
  waitFor?: (done: () => void) => () => void;
}

/** Прямоугольник, охватывающий несколько элементов. */
export function unionRect(...elements: (Element | null | undefined)[]): DOMRect | null {
  const rects = elements.filter((e): e is Element => !!e).map((e) => e.getBoundingClientRect());
  if (!rects.length) return null;
  const left = Math.min(...rects.map((r) => r.left));
  const top = Math.min(...rects.map((r) => r.top));
  const right = Math.max(...rects.map((r) => r.right));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  return new DOMRect(left, top, right - left, bottom - top);
}

/** Запустить обучение. Возвращает функцию, которая молча его остановит (например, при выходе из игры). */
export function startCoach(steps: CoachStep[], onFinish: () => void): () => void {
  const root = document.createElement('div');
  root.className = 'coach';
  root.innerHTML = `
    <div class="coach-spot"></div>
    <div class="coach-card" role="dialog" aria-live="polite">
      <div class="coach-progress"></div>
      <p class="coach-text"></p>
      <div class="coach-actions">
        <button type="button" class="btn link coach-skip">Пропустить</button>
        <button type="button" class="btn primary coach-next">Дальше</button>
      </div>
    </div>`;
  document.body.append(root);
  const spot = root.querySelector<HTMLElement>('.coach-spot')!;
  const card = root.querySelector<HTMLElement>('.coach-card')!;
  const progress = root.querySelector<HTMLElement>('.coach-progress')!;
  const text = root.querySelector<HTMLElement>('.coach-text')!;
  const next = root.querySelector<HTMLButtonElement>('.coach-next')!;
  const skip = root.querySelector<HTMLButtonElement>('.coach-skip')!;

  let index = -1;
  let unsubscribe: (() => void) | null = null;
  let raf = 0;
  let stopped = false;

  function stop(): void {
    if (stopped) return;
    stopped = true;
    unsubscribe?.();
    cancelAnimationFrame(raf);
    root.remove();
  }

  function finish(): void {
    stop();
    onFinish();
  }

  function show(i: number): void {
    unsubscribe?.();
    unsubscribe = null;
    if (i >= steps.length) return finish();
    index = i;
    const step = steps[i];
    progress.textContent = `Обучение · ${i + 1} из ${steps.length}`;
    text.textContent = step.text;
    next.textContent = i === steps.length - 1 ? 'Понятно' : 'Дальше';
    next.hidden = !!step.waitFor;
    root.classList.toggle('waiting', !!step.waitFor);
    if (step.waitFor) {
      // Небольшая пауза, чтобы игрок успел увидеть результат своего действия
      unsubscribe = step.waitFor(() => window.setTimeout(() => !stopped && index === i && show(i + 1), 500));
    }
  }

  /** Каждый кадр подстраиваем подсветку и карточку под текущее положение цели. */
  function place(): void {
    const target = steps[index]?.target?.();
    const rect = target instanceof Element ? target.getBoundingClientRect() : target;
    const vh = window.innerHeight;
    const cardHeight = card.offsetHeight;
    if (rect && rect.width > 0 && rect.height > 0) {
      const pad = 6;
      root.classList.remove('dim');
      spot.hidden = false;
      spot.style.left = `${rect.left - pad}px`;
      spot.style.top = `${rect.top - pad}px`;
      spot.style.width = `${rect.width + pad * 2}px`;
      spot.style.height = `${rect.height + pad * 2}px`;
      // Карточку — туда, где больше места: под целью или над ней
      const spaceBelow = vh - rect.bottom - pad;
      const spaceAbove = rect.top - pad;
      const top =
        spaceBelow >= cardHeight + 20 || spaceBelow > spaceAbove
          ? Math.min(rect.bottom + pad + 12, vh - cardHeight - 8)
          : Math.max(8, rect.top - pad - 12 - cardHeight);
      card.style.top = `${top}px`;
    } else {
      root.classList.add('dim');
      spot.hidden = true;
      card.style.top = `${Math.max(8, vh - cardHeight - 24)}px`;
    }
    raf = requestAnimationFrame(place);
  }

  next.addEventListener('click', () => show(index + 1));
  skip.addEventListener('click', finish);
  show(0);
  raf = requestAnimationFrame(place);
  return stop;
}
