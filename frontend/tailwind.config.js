/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Light theme tokens
        surface: {
          DEFAULT: '#ffffff',
          muted: '#f8fafc',
          subtle: '#f1f5f9',
        },
        content: {
          DEFAULT: '#0f172a',
          muted: '#475569',
          subtle: '#64748b',
        },
        border: {
          DEFAULT: '#e2e8f0',
          strong: '#cbd5e1',
        },
        // Dark theme tokens (used via dark: variants)
        'dark-surface': {
          DEFAULT: '#0f172a',
          muted: '#1e293b',
          subtle: '#334155',
        },
        'dark-content': {
          DEFAULT: '#f8fafc',
          muted: '#cbd5e1',
          subtle: '#94a3b8',
        },
        'dark-border': {
          DEFAULT: '#334155',
          strong: '#475569',
        },
      },
    },
  },
  plugins: [],
};
