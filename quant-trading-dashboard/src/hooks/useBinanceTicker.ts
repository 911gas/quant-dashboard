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

  // Auto-reconnect (exponential backoff) kalau koneksi putus -- misalnya
  // karena jaringan seluler yang kurang stabil atau Binance memutus koneksi
  // setelah 24 jam (perilaku yang memang terdokumentasi dari Binance).
  useEffect(() => {
    let isActive = true;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
    let reconnectDelay = 1000;
    let ws: WebSocket | null = null;

    function connect() {
      if (!isActive) return;

      const streamName = `${symbol.toLowerCase()}@ticker`;
      ws = new WebSocket(`${BINANCE_WS_BASE}/${streamName}`);

      ws.onopen = () => {
        if (!isActive) return;
        setIsConnected(true);
        reconnectDelay = 1000;
      };

      ws.onclose = () => {
        if (!isActive) return;
        setIsConnected(false);
        reconnectTimeout = setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 15000);
      };

      ws.onerror = () => {
        ws?.close();
      };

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
    }

    connect();

    return () => {
      isActive = false;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      ws?.close();
    };
  }, [symbol]);

  return { ticker, isConnected };
}
