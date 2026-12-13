import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        background: '#0B0E11',
        surface: '#1E2329',
        border: '#2B3139',
        buy: '#0ECB81',
        sell: '#F6465D',
        warning: '#F0B90B',
      },
    },
  },
  plugins: [],
};

export default config;
