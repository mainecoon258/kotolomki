// Простые линейные иконки 24×24; цвет берут из CSS (currentColor).

const icon = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const ICONS = {
  back: icon('<path d="M15 5l-7 7 7 7" />'),
  plus: icon('<path d="M12 5v14M5 12h14" />'),
  trophy: icon(
    '<path d="M8 4h8v5a4 4 0 0 1-8 0V4z" /><path d="M8 6H5a3 3 0 0 0 3 4.5M16 6h3a3 3 0 0 1-3 4.5" /><path d="M12 13v4M8.5 20h7M10 17h4v3h-4z" />',
  ),
  help: icon('<path d="M9.2 9.3a2.9 2.9 0 0 1 5.6 1c0 1.9-2.8 2.5-2.8 4.2" /><path d="M12 18.2v.1" />'),
  gear: icon(
    '<circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2.4" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />',
  ),
  share: icon('<path d="M4 13v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6" /><path d="M12 3v12" /><path d="M7.5 7.5L12 3l4.5 4.5" />'),
  chart: icon('<path d="M3 21h18" /><path d="M6 17v-5M11 17V6M16 17v-8M21 17V3" />'),
  undo: icon('<path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />'),
  restart: icon('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" /><path d="M4.5 4.5v4h4" />'),
  erase: icon('<path d="M21 5H8l-6 7 6 7h13a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" /><path d="M12 9l6 6M18 9l-6 6" />'),
  pencil: icon('<path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />'),
  grid: icon('<rect x="3" y="3" width="18" height="18" rx="3" /><path d="M9 3v18M15 3v18M3 9h18M3 15h18" />'),
  bulb: icon(
    '<path d="M9 18h6M10 22h4" /><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z" />',
  ),
};
