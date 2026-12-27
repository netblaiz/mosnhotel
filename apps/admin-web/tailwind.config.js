/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F3F2F9', // page background: a very light lavender grey
        card: '#FFFFFF',
        fg: '#1A1833', // text: deep indigo-black, never pure black
        accent: { DEFAULT: '#6B58E8', dark: '#5846D4', soft: '#EFECFE' },
        success: { DEFAULT: '#178A5C', soft: '#E4F5EC' },
        warning: { DEFAULT: '#B7791F', soft: '#FDF3E1' },
        danger: { DEFAULT: '#C93B3B', soft: '#FBEAEA' },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        body: ['"DM Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: { card: '20px' },
      boxShadow: {
        card: '0 1px 2px rgba(26,24,51,0.04), 0 10px 30px -14px rgba(26,24,51,0.14)',
        popover: '0 12px 40px -8px rgba(26,24,51,0.22), 0 2px 6px rgba(26,24,51,0.06)',
      },
    },
  },
  plugins: [],
};