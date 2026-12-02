/** Найти элемент с атрибутом data-ref="name" внутри root. */
export function ref<E extends HTMLElement = HTMLElement>(root: ParentNode, name: string): E {
  const el = root.querySelector<E>(`[data-ref="${name}"]`);
  if (!el) throw new Error(`Нет элемента [data-ref="${name}"]`);
  return el;
}

/**
 * Держит элемент квадратным и как можно больше внутри контейнера (поле игры на любом экране).
 * Возвращает функцию, которая перестаёт следить за размером.
 */
export function fitSquare(container: HTMLElement, el: HTMLElement, onSize?: (size: number) => void): () => void {
  const observer = new ResizeObserver(() => {
    const rect = container.getBoundingClientRect();
    const size = Math.max(0, Math.floor(Math.min(rect.width, rect.height)));
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    onSize?.(size);
  });
  observer.observe(container);
  return () => observer.disconnect();
}
