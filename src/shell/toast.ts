let timer = 0;

/** Короткое сообщение внизу экрана поверх всего. */
export function showToast(text: string): void {
  let toast = document.querySelector<HTMLElement>('.app-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'app-toast';
    toast.setAttribute('role', 'status');
    document.body.append(toast);
  }
  toast.textContent = text;
  toast.hidden = false;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (toast) toast.hidden = true;
  }, 2600);
}

/** Убрать сообщение сразу — например, когда открывается окно победы. */
export function hideToast(): void {
  window.clearTimeout(timer);
  const toast = document.querySelector<HTMLElement>('.app-toast');
  if (toast) toast.hidden = true;
}
