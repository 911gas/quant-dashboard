import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Quant Trading Dashboard',
    short_name: 'QuantDash',
    description:
      'Personal AI-Assisted Crypto Trading Dashboard: AI Signal, Panduan Eksekusi Futures, Jurnal Trade, dan Backtesting.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0B0E11',
    theme_color: '#0B0E11',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
