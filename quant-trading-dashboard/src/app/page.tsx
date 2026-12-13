'use client';

import { useMemo, useState } from 'react';
import Header from '@/components/Header';
import MarketTicker from '@/components/MarketTicker';
import TimeframeSelector from '@/components/TimeframeSelector';
import ChartPanel from '@/components/ChartPanel';
import AISignalPanel from '@/components/AISignalPanel';
import OrderExecutionGuide from '@/components/OrderExecutionGuide';
import SignalHistoryTable from '@/components/SignalHistoryTable';
import TradeJournalPanel from '@/components/TradeJournalPanel';
import ResearchLogPanel from '@/components/ResearchLogPanel';
import BacktestPanel from '@/components/BacktestPanel';
import BinaryOptionsPanel from '@/components/BinaryOptionsPanel';
import TabNav, { TabKey } from '@/components/TabNav';
import Footer from '@/components/Footer';
import { useTradingStore } from '@/store/useTradingStore';
import { useBinanceKlines } from '@/hooks/useBinanceKlines';
import { useBinanceTicker } from '@/hooks/useBinanceTicker';

export default function Home() {
  const { activeSymbol, timeframe } = useTradingStore();
  const { klines, isLoading, error, isConnected } = useBinanceKlines(
    activeSymbol.symbol,
    timeframe
  );
  const { ticker } = useBinanceTicker(activeSymbol.symbol);
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');

  // closes/highs/lows dipakai bersama oleh ChartPanel (overlay EMA) dan
  // AISignalPanel (kalkulasi RSI, MACD, EMA, Bollinger Bands)
  const priceSeries = useMemo(
    () => ({
      closes: klines.map((k) => k.close),
      highs: klines.map((k) => k.high),
      lows: klines.map((k) => k.low),
    }),
    [klines]
  );

  // Harga live diutamakan dari stream ticker; fallback ke close candle terakhir
  // apabila ticker belum sempat termuat.
  const livePrice = ticker?.lastPrice ?? priceSeries.closes[priceSeries.closes.length - 1] ?? 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0E11]">
      <Header isConnected={isConnected} />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-4 p-4 md:p-6">
        <TabNav active={activeTab} onChange={setActiveTab} />

        {activeTab === 'dashboard' && (
          <div className="space-y-4">
            <MarketTicker symbol={activeSymbol} ticker={ticker} />

            <div className="flex items-center justify-between">
              <TimeframeSelector />
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <div className="xl:col-span-2">
                <ChartPanel klines={klines} isLoading={isLoading} error={error} />
              </div>

              <div className="space-y-4">
                <AISignalPanel
                  closes={priceSeries.closes}
                  highs={priceSeries.highs}
                  lows={priceSeries.lows}
                />
                <OrderExecutionGuide livePrice={livePrice} />
              </div>
            </div>

            <SignalHistoryTable />
          </div>
        )}

        {activeTab === 'journal' && <TradeJournalPanel />}

        {activeTab === 'research' && <ResearchLogPanel />}

        {activeTab === 'backtest' && <BacktestPanel />}

        {activeTab === 'binary' && <BinaryOptionsPanel />}
      </main>

      <Footer />
    </div>
  );
}
