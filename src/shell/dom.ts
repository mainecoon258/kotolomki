/** Найти элемент с атрибутом data-ref="name" внутри root. */
export function ref<E extends HTMLElement = HTMLElement>(root: ParentNode, name: string): E {
  const el = root.querySelector<E>(`[data-ref="${name}"]`);
  if (!el) throw new Error(`Нет элемента [data-ref="${name}"]`);
  return el;
}
