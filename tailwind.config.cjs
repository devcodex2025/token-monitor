/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        terminal: {
          bg: 'rgb(var(--tm-bg) / <alpha-value>)',
          side: 'rgb(var(--tm-side) / <alpha-value>)',
          panel: 'rgb(var(--tm-panel) / <alpha-value>)',
          border: 'rgb(var(--tm-border) / <alpha-value>)',
          line: 'rgb(var(--tm-line) / <alpha-value>)',
          text: 'rgb(var(--tm-text) / <alpha-value>)',
          muted: 'rgb(var(--tm-muted) / <alpha-value>)',
          secondary: 'rgb(var(--tm-secondary) / <alpha-value>)',
          accent: 'rgb(var(--tm-accent) / <alpha-value>)',
          link: 'rgb(var(--tm-link) / <alpha-value>)',
          selected: 'rgb(var(--tm-selected) / <alpha-value>)',
          hover: 'rgb(var(--tm-hover) / <alpha-value>)',
          button: 'rgb(var(--tm-button) / <alpha-value>)',
          outline: 'rgb(var(--tm-outline) / <alpha-value>)',
          tint: 'rgb(var(--tm-tint) / <alpha-value>)',
          input: 'rgb(var(--tm-input) / <alpha-value>)',

          success: '#63df9c',
          danger: '#ef4444',
          warning: '#f59e0b',
        },
      },
      animation: {
        'slide-in': 'slideIn 0.3s ease-out',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      keyframes: {
        slideIn: {
          '0%': { transform: 'translateY(-10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
