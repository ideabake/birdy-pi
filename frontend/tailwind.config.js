/** @type {import('tailwindcss').Config} */

// Every colour is a design token from src/styles/tokens.css (see docs/DESIGN_SYSTEM.md).
// Tokens are RGB channels, so opacity modifiers work: bg-accent/10, border-ink/20.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const tokens = (names) => Object.fromEntries(names.map((n) => [n, token(n)]));

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    // Replace (not extend) the palette: only tokens, plus white/black for photo overlays
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      white: '#ffffff',
      black: '#000000',
      ...tokens(['page', 'surface', 'sunken', 'line', 'grid', 'axis', 'on-accent', 'sun', 'live', 'field', 'player', 'on-player', 'usual']),
      ink: { DEFAULT: token('ink'), 2: token('ink-2'), 3: token('ink-3') },
      accent: { DEFAULT: token('accent'), strong: token('accent-strong'), soft: token('accent-soft') },
      seq: Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i, token(`seq-${i}`)])),
      below: { 1: token('below-1'), 2: token('below-2'), 3: token('below-3') },
      above: { 1: token('above-1'), 2: token('above-2'), 3: token('above-3') },
      status: {
        resident: token('status-resident'),
        summer: token('status-summer'),
        winter: token('status-winter'),
        passage: token('status-passage'),
        other: token('status-other'),
      },
    },
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)'],
        display: ['var(--font-serif)'],
        serif: ['var(--font-serif)'],
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-md)',
        xl: 'var(--radius-md)',
        '2xl': 'var(--radius-lg)',
        '3xl': 'var(--radius-lg)',
        card: 'var(--radius-lg)',
        'card-sm': 'var(--radius-md)',
      },
      boxShadow: {
        // Three levels only: page (none), cards (1), things that float (2)
        sm: 'var(--shadow-1)',
        card: 'var(--shadow-1)',
        'card-hover': 'var(--shadow-1)',
        md: 'var(--shadow-2)',
        lg: 'var(--shadow-2)',
        xl: 'var(--shadow-2)',
        '2xl': 'var(--shadow-2)',
        elevated: 'var(--shadow-2)',
      },
      transitionDuration: {
        DEFAULT: 'var(--motion-fast)',
        fast: 'var(--motion-fast)',
        base: 'var(--motion-base)',
        slow: 'var(--motion-slow)',
      },
      spacing: {
        section: '2.75rem',    // 44px between sections
        'card-gap': '0.75rem', // 12px between cards
        'content-gap': '1rem',
      },
      keyframes: {
        'fade-in': { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        'slide-up': {
          '0%': { opacity: '0', transform: 'translateY(100%)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } },
      },
      animation: {
        'fade-in': 'fade-in var(--motion-base) ease-out both',
        'fade-up': 'fade-in var(--motion-base) ease-out both',
        'slide-up': 'slide-up var(--motion-slow) cubic-bezier(.2,.8,.2,1) both',
        shimmer: 'shimmer 1.6s linear infinite',
      },
    },
  },
  plugins: [],
}
