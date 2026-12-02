/** Логотип сборника: голова мейн-куна с кисточками на ушах. Тот же рисунок — в public/icon.svg. */
export const LOGO_SVG = `
<svg class="logo" viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <linearGradient id="logo-gradient" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#5eeaff" />
      <stop offset="1" stop-color="#ffd166" />
    </linearGradient>
  </defs>
  <path d="M12 10 L26 21 Q32 19 38 21 L52 10 L50 32 Q54 39 50 47 Q44 57 32 57 Q20 57 14 47 Q10 39 14 32 Z"
        fill="#141c33" stroke="url(#logo-gradient)" stroke-width="3" stroke-linejoin="round" />
  <path d="M12 10 L9 3 M52 10 L55 3" stroke="url(#logo-gradient)" stroke-width="3" stroke-linecap="round" />
  <ellipse cx="24" cy="39" rx="3.5" ry="4.5" fill="#5eeaff" />
  <ellipse cx="40" cy="39" rx="3.5" ry="4.5" fill="#5eeaff" />
  <path d="M29 47 L32 49.5 L35 47" fill="none" stroke="#ffd166" stroke-width="2.5"
        stroke-linecap="round" stroke-linejoin="round" />
</svg>`;
