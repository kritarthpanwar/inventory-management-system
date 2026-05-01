/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef4ff',
          100: '#dbe6ff',
          500: '#3b6cf2',
          600: '#2f57d4',
          700: '#2746ab',
        },
      },
    },
  },
  plugins: [],
};
