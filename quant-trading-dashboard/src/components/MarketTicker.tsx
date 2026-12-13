'use client';

import { TrendingUp, TrendingDown } from 'lucide-react';
import { SymbolOption, TickerData } from '@/lib/types';

interface MarketTickerProps {
  symbol: SymbolOption;
  ticker: TickerData | null;
}

function formatNumber(value: number, decimals = 2): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export default function MarketTicker({ symbol, ticker }: MarketTickerProps) {
  const isUp = (ticker?.priceChangePercent ?? 0) >= 0;
  const priceDecimals = (ticker?.lastPrice ?? 0) >= 100 ? 2 : 4;

  return (
    <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#2B3139] bg-[#1E2329] p-4 md:grid-cols-5">
      <div className="col-span-2 md:col-span-1">
        <p className="text-xs text-gray-500">{symbol.label}</p>
        <p
          className={`text-xl font-bold md:text-2xl ${
            isUp ? 'text-[#0ECB81]' : 'text-[#F6465D]'
          }`}
        >
          {ticker ? formatNumber(ticker.lastPrice, priceDecimals) : '—'}
        </p>
      </div>

      <div>
        <p className="text-xs text-gray-500">Perubahan 24 Jam</p>
        <div
          className={`flex items-center gap-1 text-sm font-semibold ${
            isUp ? 'text-[#0ECB81]' : 'text-[#F6465D]'
          }`}
        >
          {isUp ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
          {ticker ? `${isUp ? '+' : ''}${formatNumber(ticker.priceChangePercent)}%` : '—'}
        </div>
      </div>

      <div>
        <p className="text-xs text-gray-500">High 24 Jam</p>
        <p className="text-sm font-medium text-white">
          {ticker ? formatNumber(ticker.highPrice, priceDecimals) : '—'}
        </p>
      </div>

      <div>
        <p className="text-xs text-gray-500">Low 24 Jam</p>
        <p className="text-sm font-medium text-white">
          {ticker ? formatNumber(ticker.lowPrice, priceDecimals) : '—'}
        </p>
      </div>

      <div>
        <p className="text-xs text-gray-500">Volume ({symbol.baseAsset})</p>
        <p className="text-sm font-medium text-white">
          {ticker ? formatNumber(ticker.volume, 2) : '—'}
        </p>
      </div>
    </div>
  );
}
