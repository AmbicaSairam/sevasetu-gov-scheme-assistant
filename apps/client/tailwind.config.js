/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Noto Sans Telugu"', '"Noto Sans Devanagari"', 'system-ui', 'sans-serif'],
        serif: ['"Newsreader"', 'Georgia', 'serif'],
      },
      colors: {
        civic: {
          cream: '#FAF8F4',
          paper: '#FFFFFF',
          sand: '#F2EDE4',
          ink: '#132238',
          navy: '#1B365D',
          indigo: '#244A7E',
          saffron: '#C2591A',
          amber: '#D97706',
          emerald: '#146C43',
          ruby: '#B42318',
          slate: '#475569',
          border: '#E5DFD3',
        },
      },
      boxShadow: {
        card: '0 1px 3px rgba(19, 34, 56, 0.04), 0 8px 24px -8px rgba(19, 34, 56, 0.08)',
        hover: '0 8px 30px -6px rgba(27, 54, 93, 0.14), 0 2px 8px rgba(19, 34, 56, 0.05)',
        glow: '0 0 0 3px rgba(194, 89, 26, 0.16)',
      },
    },
  },
  plugins: [],
};
