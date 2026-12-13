'use client';

import { useEffect, useState } from 'react';
import { TickerData } from '@/lib/types';
import { fetchTicker24h, BINANCE_WS_BASE } from '@/lib/binance';

interface UseBinanceTickerResult {
  ticker: TickerData | null;
  isConnected: boolean;
}

// Menampilkan ringkasan harga 24 jam secara live lewat WebSocket publik Binance.
export function useBinanceTicker(symbol: string): UseBinanceTickerResult {
  const [ticker, setTicker] = useState<TickerData | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setTicker(null);

    fetchTicker24h(symbol)
      .then((data) => {
        if (isMounted) setTicker(data);
      })
      .catch(() => {
        // Biarkan WebSocket yang mengisi data apabila request REST awal gagal
      });

    return () => {
      isMounted = false;
    };
  }, [symbol]);

  useEffect(() => {
    const streamName = `${symbol.toLowerCase()}@ticker`;
    const ws = new WebSocket(`${BINANCE_WS_BASE}/${streamName}`);

    ws.onopen = () => setIsConnected(true);
    ws.onclose = () => setIsConnected(false);
    ws.onerror = () => setIsConnected(false);

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        setTicker({
          symbol: payload.s,
          lastPrice: parseFloat(payload.c),
          priceChangePercent: parseFloat(payload.P),
          highPrice: parseFloat(payload.h),
          lowPrice: parseFloat(payload.l),
          volume: parseFloat(payload.v),
          quoteVolume: parseFloat(payload.q),
        });
      } catch {
        // abaikan pesan yang tidak bisa diparse
      }
    };

    return () => {
      ws.close();
    };
  }, [symbol]);

  return { ticker, isConnected };
}
