/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          '"Noto Sans Telugu"',
          '"Noto Sans Devanagari"',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
        display: [
          '"Sora"',
          '"Bricolage Grotesque"',
          '"Noto Sans Telugu"',
          '"Noto Sans Devanagari"',
          'system-ui',
          'sans-serif',
        ],
        serif: [
          '"Bricolage Grotesque"',
          '"Sora"',
          '"Noto Sans Telugu"',
          '"Noto Sans Devanagari"',
          'system-ui',
          'sans-serif',
        ],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        civic: {
          cream: 'rgb(var(--c-bg) / <alpha-value>)',
          paper: 'rgb(var(--c-surface) / <alpha-value>)',
          sand: 'rgb(var(--c-surface-muted) / <alpha-value>)',
          ink: 'rgb(var(--c-ink) / <alpha-value>)',
          navy: 'rgb(var(--c-navy) / <alpha-value>)',
          indigo: 'rgb(var(--c-indigo) / <alpha-value>)',
          saffron: 'rgb(var(--c-saffron) / <alpha-value>)',
          amber: '#F59E0B',
          emerald: 'rgb(var(--c-emerald) / <alpha-value>)',
          teal: 'rgb(var(--c-teal) / <alpha-value>)',
          ruby: 'rgb(var(--c-ruby) / <alpha-value>)',
          slate: 'rgb(var(--c-slate) / <alpha-value>)',
          border: 'rgb(var(--c-border) / <alpha-value>)',
        },
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        hover: 'var(--shadow-hover)',
        composer: 'var(--shadow-composer)',
        glow: '0 0 0 1px rgba(234, 88, 12, 0.2), 0 18px 48px -12px rgba(234, 88, 12, 0.28)',
        'glow-emerald': '0 0 0 1px rgba(16, 185, 129, 0.25), 0 14px 36px -10px rgba(16, 185, 129, 0.32)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
    },
  },
  plugins: [],
};
