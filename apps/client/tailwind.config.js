/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"Noto Sans Telugu"', '"Noto Sans Devanagari"', 'system-ui', 'sans-serif'],
        display: ['"Bricolage Grotesque"', '"Noto Sans Telugu"', '"Noto Sans Devanagari"', 'system-ui', 'sans-serif'],
        serif: ['"Bricolage Grotesque"', '"Noto Sans Telugu"', '"Noto Sans Devanagari"', 'system-ui', 'sans-serif'],
      },
      colors: {
        civic: {
          cream: '#F8F6F2',
          paper: '#FFFFFF',
          sand: '#EFECE5',
          ink: '#111C2D',
          navy: '#172B4D',
          indigo: '#244A7E',
          saffron: '#C2591A',
          amber: '#D97706',
          emerald: '#0F6B47',
          ruby: '#B42318',
          slate: '#4B5A6E',
          border: '#E3DED3',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(17, 28, 45, 0.04), 0 6px 20px -6px rgba(17, 28, 45, 0.07)',
        hover: '0 12px 32px -8px rgba(17, 28, 45, 0.13), 0 2px 6px rgba(17, 28, 45, 0.04)',
        composer: '0 10px 35px -10px rgba(17, 28, 45, 0.12), 0 1px 3px rgba(17, 28, 45, 0.05)',
      },
    },
  },
  plugins: [],
};
