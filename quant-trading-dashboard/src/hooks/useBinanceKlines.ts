'use client';

import { useEffect, useRef, useState } from 'react';
import { Kline } from '@/lib/types';
import { fetchKlines, BINANCE_WS_BASE } from '@/lib/binance';

interface UseBinanceKlinesResult {
  klines: Kline[];
  isLoading: boolean;
  error: string | null;
  isConnected: boolean;
}

// Mengambil data historis candlestick lewat REST API, lalu menjaganya tetap
// live lewat koneksi WebSocket publik Binance (tanpa API key).
export function useBinanceKlines(symbol: string, interval: string): UseBinanceKlinesResult {
  const [klines, setKlines] = useState<Kline[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  // 1. Ambil data historis via REST setiap kali simbol/timeframe berubah
  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setError(null);

    fetchKlines(symbol, interval, 300)
      .then((data) => {
        if (isMounted) {
          setKlines(data);
          setIsLoading(false);
        }
      })
      .catch((err: Error) => {
        if (isMounted) {
          setError(err.message ?? 'Gagal memuat data candlestick');
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [symbol, interval]);

  // 2. Buka koneksi WebSocket untuk update candle secara real-time, dengan
  // auto-reconnect (exponential backoff) kalau koneksi putus -- misalnya
  // karena jaringan seluler yang kurang stabil atau Binance memutus koneksi
  // setelah 24 jam (perilaku yang memang terdokumentasi dari Binance).
  useEffect(() => {
    let isActive = true;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
    let reconnectDelay = 1000;
    let ws: WebSocket | null = null;

    function connect() {
      if (!isActive) return;

      const streamName = `${symbol.toLowerCase()}@kline_${interval}`;
      ws = new WebSocket(`${BINANCE_WS_BASE}/${streamName}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isActive) return;
        setIsConnected(true);
        reconnectDelay = 1000; // reset jeda setelah berhasil konek lagi
      };

      ws.onclose = () => {
        if (!isActive) return;
        setIsConnected(false);
        reconnectTimeout = setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 15000);
      };

      ws.onerror = () => {
        // onerror biasanya langsung diikuti onclose, yang menangani reconnect-nya.
        ws?.close();
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          const k = payload.k;
          if (!k) return;

          const updatedKline: Kline = {
            openTime: k.t,
            open: parseFloat(k.o),
            high: parseFloat(k.h),
            low: parseFloat(k.l),
            close: parseFloat(k.c),
            volume: parseFloat(k.v),
            closeTime: k.T,
            isClosed: k.x,
          };

          setKlines((prev) => {
            if (prev.length === 0) return [updatedKline];
            const last = prev[prev.length - 1];

            if (last.openTime === updatedKline.openTime) {
              // Update candle yang sedang berjalan (belum closed)
              const next = [...prev];
              next[next.length - 1] = updatedKline;
              return next;
            }

            if (updatedKline.openTime > last.openTime) {
              // Candle baru terbentuk
              const next = [...prev, updatedKline];
              if (next.length > 500) next.shift();
              return next;
            }

            return prev;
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
      wsRef.current = null;
    };
  }, [symbol, interval]);

  return { klines, isLoading, error, isConnected };
}
