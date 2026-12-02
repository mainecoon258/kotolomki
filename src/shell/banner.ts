/** Баннер «Новое достижение» сверху экрана. Если открылось сразу несколько — показываем по очереди. */

const queue: { icon: string; title: string }[] = [];
let showing = false;

export function announceAchievement(achievement: { icon: string; title: string }): void {
  queue.push(achievement);
  if (!showing) showNext();
}

function showNext(): void {
  const next = queue.shift();
  if (!next) {
    showing = false;
    return;
  }
  showing = true;
  const banner = document.createElement('div');
  banner.className = 'achievement-banner';
  banner.setAttribute('role', 'status');
  banner.innerHTML = `
    <span class="ab-icon"></span>
    <span class="ab-text">
      <span class="ab-label">Новое достижение</span>
      <span class="ab-title"></span>
    </span>`;
  banner.querySelector('.ab-icon')!.textContent = next.icon;
  banner.querySelector('.ab-title')!.textContent = next.title;
  document.body.append(banner);
  window.setTimeout(() => {
    banner.classList.add('leaving');
    window.setTimeout(() => {
      banner.remove();
      showNext();
    }, 300);
  }, 3200);
}
