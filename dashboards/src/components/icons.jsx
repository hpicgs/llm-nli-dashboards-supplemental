// Icons as used on the original pages (IBM Carbon icon paths).
const base = { focusable: 'false', fill: 'currentColor', 'aria-hidden': 'true', xmlns: 'http://www.w3.org/2000/svg' };

export const InfoIcon = () => (
  <svg {...base} width="20" height="20" viewBox="0 0 32 32">
    <path d="M17 22L17 14 13 14 13 16 15 16 15 22 12 22 12 24 20 24 20 22 17 22zM16 8a1.5 1.5 0 101.5 1.5A1.5 1.5 0 0016 8z" />
    <path d="M16,30A14,14,0,1,1,30,16,14,14,0,0,1,16,30ZM16,4A12,12,0,1,0,28,16,12,12,0,0,0,16,4Z" />
  </svg>
);

const ARROWS = {
  UP_RIGHT: 'M10 6L10 8 22.59 8 6 24.59 7.41 26 24 9.41 24 22 26 22 26 6 10 6z',
  DOWN_RIGHT: 'M10 26L10 24 22.59 24 6 7.41 7.41 6 24 22.59 24 10 26 10 26 26 10 26z',
  RIGHT: 'M18 6L16.57 7.39 24.15 15 4 15 4 17 24.15 17 16.57 24.57 18 26 28 16 18 6z',
  UP: 'M16 4L6 14 7.41 15.41 15 7.83 15 28 17 28 17 7.83 24.59 15.41 26 14 16 4z',
  DOWN: 'M24.59 16.59L17 24.17 17 4 15 4 15 24.17 7.41 16.59 6 18 16 28 26 18 24.59 16.59z',
};
const ARROW_LABEL = { UP_RIGHT: 'Tendenz steigend', DOWN_RIGHT: 'Tendenz fallend', RIGHT: 'Tendenz gleichbleibend', UP: 'Tendenz steigend', DOWN: 'Tendenz fallend' };

export const TrendArrow = ({ direction }) => (
  <svg {...base} aria-hidden={undefined} role="img" aria-label={ARROW_LABEL[direction] || ''} width="29" height="29" viewBox="0 0 32 32">
    <path d={ARROWS[direction] || ARROWS.RIGHT} />
  </svg>
);

export const MenuIcon = () => (
  <svg {...base} width="24" height="24" viewBox="0 0 24 24"><path d="M3 18H21V19.5H3zM3 13.5H21V15H3zM3 9H21V10.5H3zM3 4.5H21V6H3z" /></svg>
);

export const ArrowRight = () => (
  <svg {...base} width="24" height="24" viewBox="0 0 24 24"><path d="M14 4L12.9 5.1 18.9 11.2 2 11.2 2 12.8 18.9 12.8 12.9 18.9 14 20 22 12z" /></svg>
);

export const ChevronRight = () => (
  <svg {...base} width="14" height="14" viewBox="0 0 14 14"><path d="M4.38 12.06a.62.62 0 0 1-.44-1.06L8.13 6.8 3.94 2.6a.62.62 0 1 1 .88-.88l4.64 4.64a.62.62 0 0 1 0 .88l-4.64 4.64a.62.62 0 0 1-.44.18z" /></svg>
);
