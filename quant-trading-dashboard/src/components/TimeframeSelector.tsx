'use client';

import { TIMEFRAMES } from '@/lib/binance';
import { useTradingStore } from '@/store/useTradingStore';

export default function TimeframeSelector() {
  const { timeframe, setTimeframe } = useTradingStore();

  return (
    <div className="flex items-center gap-1 rounded-md border border-[#2B3139] bg-[#1E2329] p-1">
      {TIMEFRAMES.map((tf) => (
        <button
          key={tf}
          onClick={() => setTimeframe(tf)}
          className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
            timeframe === tf
              ? 'bg-[#0ECB81] text-black'
              : 'text-gray-400 hover:bg-[#2B3139] hover:text-white'
          }`}
        >
          {tf}
        </button>
      ))}
    </div>
  );
}
