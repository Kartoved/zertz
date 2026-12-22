import typography from '@tailwindcss/typography';

const accentBlue = {
  50: '#F2F6F8',
  100: '#E4EDF2',
  200: '#C6D8E2',
  300: '#9DB8C9',
  400: '#7397AE',
  500: '#527B96',
  600: '#426780',
  700: '#38546A',
  800: '#304557',
  900: '#2B3B49',
  950: '#18242E',
};

const accentGreen = {
  50: '#F1F7F4',
  100: '#E1EEE7',
  200: '#C4DED1',
  300: '#98C0AD',
  400: '#6DA18A',
  500: '#4F8271',
  600: '#426F60',
  700: '#385D51',
  800: '#304B43',
  900: '#2A4039',
  950: '#172923',
};

const accentRed = {
  50: '#FDF3F3',
  100: '#FBE7E8',
  200: '#F5C9CC',
  300: '#ECA3A8',
  400: '#E18A8F',
  500: '#D66A70',
  600: '#B9535B',
  700: '#9C444D',
  800: '#823B43',
  900: '#6E353C',
  950: '#3B1A1F',
};

// Preserve Tailwind opacity modifiers (e.g. bg-indigo-500/20) for seasonal accents.
const themedBlue = Object.fromEntries(Object.entries(accentBlue).map(([shade, hex]) => {
  const rgb = hex.slice(1).match(/../g).map(value => parseInt(value, 16)).join(' ');
  return [shade, `rgb(var(--accent-${shade}, ${rgb}) / <alpha-value>)`];
}));

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        blue: themedBlue,
        indigo: themedBlue,
        emerald: accentGreen,
        red: accentRed,
        light: {
          bg: '#F5F5F5',
          text: '#1A1A1A',
          ring: '#333333',
        },
        dark: {
          bg: '#0F172A',
          text: '#F1F5F9',
          ring: '#E5E7EB',
        }
      }
    },
  },
  plugins: [typography],
}
