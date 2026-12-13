import { Kline, SymbolOption, TickerData } from './types';

// Dashboard ini seluruhnya berorientasi Binance FUTURES (leverage, margin
// mode, funding rate, open interest, dll di Panduan Eksekusi), jadi data
// harga/candle juga diambil dari Futures API (fapi.binance.com), bukan Spot
// (api.binance.com). Ini juga diperlukan karena beberapa pair -- seperti
// XAUUSDT (emas) -- adalah kontrak TradFi Perpetual yang HANYA ada di
// Futures, tidak ada versi Spot-nya sama sekali.
export const BINANCE_REST_BASE = 'https://fapi.binance.com';
export const BINANCE_WS_BASE = 'wss://fstream.binance.com/ws';

export const SUPPORTED_SYMBOLS: SymbolOption[] = [
  { label: 'BTC/USDT', symbol: 'BTCUSDT', baseAsset: 'BTC', quoteAsset: 'USDT' },
  { label: 'ETH/USDT', symbol: 'ETHUSDT', baseAsset: 'ETH', quoteAsset: 'USDT' },
  { label: 'BNB/USDT', symbol: 'BNBUSDT', baseAsset: 'BNB', quoteAsset: 'USDT' },
  { label: 'SOL/USDT', symbol: 'SOLUSDT', baseAsset: 'SOL', quoteAsset: 'USDT' },
  { label: 'XRP/USDT', symbol: 'XRPUSDT', baseAsset: 'XRP', quoteAsset: 'USDT' },
  { label: 'DOGE/USDT', symbol: 'DOGEUSDT', baseAsset: 'DOGE', quoteAsset: 'USDT' },
  // Kontrak TradFi Perpetual (settlement USDT, melacak harga emas spot dunia).
  { label: 'XAU/USDT', symbol: 'XAUUSDT', baseAsset: 'XAU', quoteAsset: 'USDT' },
];

export const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

type RawKline = [
  number,
  string,
  string,
  string,
  string,
  string,
  number,
  string,
  number,
  string,
  string,
  string
];

export async function fetchKlines(
  symbol: string,
  interval: string,
  limit = 300
): Promise<Kline[]> {
  const url = `${BINANCE_REST_BASE}/fapi/v1/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Gagal mengambil data candlestick (status ${res.status})`);
  }
  const raw: RawKline[] = await res.json();
  return raw.map((k) => ({
    openTime: k[0],
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
    closeTime: k[6],
    isClosed: true,
  }));
}

// Mengambil data historis lebih dari 1000 candle dengan paginasi mundur
// (Binance membatasi maksimal 1000 candle per request). Dipakai untuk Backtesting.
export async function fetchHistoricalKlines(
  symbol: string,
  interval: string,
  totalCount: number
): Promise<Kline[]> {
  const maxPerRequest = 1000;
  let collected: Kline[] = [];
  let endTime: number | undefined = undefined;

  while (collected.length < totalCount) {
    const remaining = totalCount - collected.length;
    const limit = Math.min(maxPerRequest, remaining);

    const params = new URLSearchParams({
      symbol,
      interval,
      limit: String(limit),
    });
    if (endTime !== undefined) {
      params.set('endTime', String(endTime));
    }

    const url = `${BINANCE_REST_BASE}/fapi/v1/klines?${params.toString()}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Gagal mengambil data historis (status ${res.status})`);
    }

    const raw: RawKline[] = await res.json();
    if (raw.length === 0) break;

    const batch: Kline[] = raw.map((k) => ({
      openTime: k[0],
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
      volume: parseFloat(k[5]),
      closeTime: k[6],
      isClosed: true,
    }));

    collected = [...batch, ...collected];
    endTime = batch[0].openTime - 1;

    if (raw.length < limit) break; // sudah mentok ke data paling awal yang tersedia
  }

  return collected;
}

export async function fetchTicker24h(symbol: string): Promise<TickerData> {
  const url = `${BINANCE_REST_BASE}/fapi/v1/ticker/24hr?symbol=${symbol}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Gagal mengambil data ticker (status ${res.status})`);
  }
  const raw = await res.json();
  return {
    symbol: raw.symbol,
    lastPrice: parseFloat(raw.lastPrice),
    priceChangePercent: parseFloat(raw.priceChangePercent),
    highPrice: parseFloat(raw.highPrice),
    lowPrice: parseFloat(raw.lowPrice),
    volume: parseFloat(raw.volume),
    quoteVolume: parseFloat(raw.quoteVolume),
  };
}
