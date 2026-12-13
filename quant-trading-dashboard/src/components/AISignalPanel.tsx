'use client';

import { useState } from 'react';
import { Sparkles, Loader2, TrendingUp, TrendingDown, Minus, Settings2 } from 'lucide-react';
import { useTradingStore } from '@/store/useTradingStore';
import {
  calculateEMA,
  calculateRSI,
  calculateMACD,
  calculateBollingerBands,
  calculateATR,
  calculateADX,
} from '@/lib/indicators';
import { AISignalResult, IndicatorSnapshot, SignalHistoryEntry } from '@/lib/types';

interface AISignalPanelProps {
  closes: number[];
  highs: number[];
  lows: number[];
}

const RR_PRESETS: Array<{ label: string; tp1: number; tp2: number }> = [
  { label: '1.5 / 2.5 (default)', tp1: 1.5, tp2: 2.5 },
  { label: '1 / 2', tp1: 1, tp2: 2 },
  { label: '2 / 3', tp1: 2, tp2: 3 },
];

const SIGNAL_STYLES: Record<string, string> = {
  BUY: 'bg-[#0ECB81]/15 text-[#0ECB81] border-[#0ECB81]/40',
  SELL: 'bg-[#F6465D]/15 text-[#F6465D] border-[#F6465D]/40',
  HOLD: 'bg-[#F0B90B]/15 text-[#F0B90B] border-[#F0B90B]/40',
};

export default function AISignalPanel({ closes, highs, lows }: AISignalPanelProps) {
  const {
    activeSymbol,
    timeframe,
    addHistoryEntry,
    setLatestSignal,
    minRrTp1,
    minRrTp2,
    setMinRrTp1,
    setMinRrTp2,
  } = useTradingStore();

  const [result, setResult] = useState<AISignalResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  function buildIndicatorSnapshot(): IndicatorSnapshot | null {
    if (closes.length < 51) return null;

    const price = closes[closes.length - 1];
    const ema20Arr = calculateEMA(closes, 20);
    const ema50Arr = calculateEMA(closes, 50);
    const rsiArr = calculateRSI(closes, 14);
    const macd = calculateMACD(closes);
    const bb = calculateBollingerBands(closes, 20, 2);
    const atrArr = calculateATR(highs, lows, closes, 14);
    const adxArr = calculateADX(highs, lows, closes, 14);

    const lastIdx = closes.length - 1;

    return {
      price,
      ema20: ema20Arr[lastIdx],
      ema50: ema50Arr[lastIdx],
      rsi: rsiArr[lastIdx],
      macdLine: macd.macdLine[lastIdx],
      macdSignal: macd.signalLine[lastIdx],
      macdHistogram: macd.histogram[lastIdx],
      bbUpper: bb.upper[lastIdx],
      bbMiddle: bb.middle[lastIdx],
      bbLower: bb.lower[lastIdx],
      atr: atrArr[lastIdx],
      adx: adxArr[lastIdx],
    };
  }

  async function handleAnalyze() {
    setErrorMsg(null);
    const snapshot = buildIndicatorSnapshot();

    if (!snapshot || Object.values(snapshot).some((v) => typeof v === 'number' && isNaN(v))) {
      setErrorMsg('Data historis belum cukup untuk menghitung indikator. Tunggu beberapa saat lalu coba lagi.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbolLabel: activeSymbol.label,
          symbol: activeSymbol.symbol,
          baseAsset: activeSymbol.baseAsset,
          timeframe,
          indicators: snapshot,
          minRrTp1,
          minRrTp2,
        }),
      });

      if (!res.ok) throw new Error('Permintaan analisis gagal');

      const data: AISignalResult = await res.json();
      setResult(data);

      const entry: SignalHistoryEntry = {
        ...data,
        id: `${Date.now()}`,
        timestamp: Date.now(),
        symbolLabel: activeSymbol.label,
        timeframe,
      };
      addHistoryEntry(entry);
      setLatestSignal(data);
    } catch (err) {
      console.error(err);
      setErrorMsg('Terjadi kesalahan saat menganalisis. Silakan coba lagi.');
    } finally {
      setIsLoading(false);
    }
  }

  const SignalIcon =
    result?.signal === 'BUY' ? TrendingUp : result?.signal === 'SELL' ? TrendingDown : Minus;

  return (
    <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <Sparkles size={16} className="text-[#0ECB81]" />
          AI Signal &amp; Analysis
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowSettings((v) => !v)}
            className={`rounded-md p-1.5 ${showSettings ? 'bg-[#2B3139] text-white' : 'text-gray-500 hover:text-white'}`}
            title="Atur target Risk:Reward"
          >
            <Settings2 size={14} />
          </button>
          <button
            onClick={handleAnalyze}
            disabled={isLoading}
            className="flex items-center gap-1.5 rounded-md bg-[#0ECB81] px-3 py-1.5 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            {isLoading ? 'Menganalisis...' : 'Analyze Now'}
          </button>
        </div>
      </div>

      {showSettings && (
        <div className="mb-4 rounded-md border border-[#2B3139] bg-[#0B0E11] p-3">
          <p className="mb-2 text-xs font-medium text-gray-300">Target Risk:Reward Minimum</p>
          <div className="mb-2 grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[10px] text-gray-500">TP1 (min. x jarak SL)</label>
              <input
                type="number"
                step="0.1"
                min={0.1}
                value={minRrTp1}
                onChange={(e) => setMinRrTp1(Number(e.target.value))}
                className="w-full rounded border border-[#2B3139] bg-[#1E2329] px-2 py-1.5 text-sm text-white outline-none focus:border-[#0ECB81]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] text-gray-500">TP2 (min. x jarak SL)</label>
              <input
                type="number"
                step="0.1"
                min={minRrTp1 + 0.1}
                value={minRrTp2}
                onChange={(e) => setMinRrTp2(Number(e.target.value))}
                className="w-full rounded border border-[#2B3139] bg-[#1E2329] px-2 py-1.5 text-sm text-white outline-none focus:border-[#0ECB81]"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {RR_PRESETS.map((preset) => (
              <button
                key={preset.label}
                onClick={() => {
                  setMinRrTp1(preset.tp1);
                  setMinRrTp2(preset.tp2);
                }}
                className={`rounded px-2 py-1 text-[11px] font-medium ${
                  minRrTp1 === preset.tp1 && minRrTp2 === preset.tp2
                    ? 'bg-[#0ECB81] text-black'
                    : 'bg-[#1E2329] text-gray-400 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-gray-600">
            Sinyal BUY/SELL baru akan lolos kalau struktur chart memenuhi rasio ini. Kalau
            tidak terpenuhi, sistem otomatis memberi sinyal HOLD. Berlaku untuk Mode Simulasi
            maupun hasil AI (LLM divalidasi ulang di server).
          </p>
        </div>
      )}

      {errorMsg && (
        <p className="mb-3 rounded-md border border-[#F6465D]/30 bg-[#F6465D]/10 p-2 text-xs text-[#F6465D]">
          {errorMsg}
        </p>
      )}

      {!result && !errorMsg && (
        <p className="text-sm text-gray-500">
          Klik &quot;Analyze Now&quot; untuk mendapatkan rekomendasi trading berbasis AI &amp; indikator teknikal
          (RSI, MACD, EMA 20/50, Bollinger Bands).
        </p>
      )}

      {result && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div
              className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-bold ${SIGNAL_STYLES[result.signal]}`}
            >
              <SignalIcon size={16} />
              {result.signal}
            </div>
            <div className="text-right">
              <p className="text-xs text-gray-500">Confidence Score</p>
              <p className="text-base font-bold text-white">{result.confidence}%</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
            <TradeParam label="Entry" value={result.entry} />
            <TradeParam label="TP 1" value={result.tp1} valueClassName="text-[#0ECB81]" />
            <TradeParam label="TP 2" value={result.tp2} valueClassName="text-[#0ECB81]" />
            <TradeParam label="Stop Loss" value={result.sl} valueClassName="text-[#F6465D]" />
            <TradeParam label="R:R" value={result.rr} isRatio />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-gray-400">Alasan Analisis</p>
            <ul className="space-y-1.5">
              {result.reasons.map((reason, idx) => (
                <li key={idx} className="flex gap-2 text-xs text-gray-300">
                  <span className="mt-0.5 text-[#0ECB81]">•</span>
                  {reason}
                </li>
              ))}
            </ul>
          </div>

          {result.marketContext && (
            <div className="rounded-md bg-[#0B0E11] p-3">
              <p className="mb-2 text-xs font-medium text-gray-400">
                Faktor Tambahan (Sentimen &amp; Fundamental)
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <ContextStat
                  label="Fear &amp; Greed"
                  value={
                    result.marketContext.fearGreedValue !== null
                      ? `${result.marketContext.fearGreedValue} (${result.marketContext.fearGreedClassification})`
                      : 'N/A'
                  }
                />
                <ContextStat
                  label="Funding Rate"
                  value={
                    result.marketContext.fundingRate !== null
                      ? `${(result.marketContext.fundingRate * 100).toFixed(3)}%`
                      : 'N/A'
                  }
                />
                <ContextStat
                  label="Open Interest"
                  value={
                    result.marketContext.openInterest !== null
                      ? result.marketContext.openInterest.toLocaleString('en-US', {
                          maximumFractionDigits: 0,
                        })
                      : 'N/A'
                  }
                />
                <ContextStat
                  label="Long:Short"
                  value={
                    result.marketContext.longShortRatio !== null
                      ? result.marketContext.longShortRatio.toFixed(2)
                      : 'N/A'
                  }
                />
              </div>

              {result.marketContext.newsHeadlines.length > 0 ? (
                <div className="mt-2">
                  <p className="mb-1 text-[10px] text-gray-500">
                    Judul Berita Terkait (baca sendiri, tidak diskor otomatis)
                  </p>
                  <ul className="space-y-1">
                    {result.marketContext.newsHeadlines.slice(0, 3).map((h, i) => (
                      <li key={i} className="text-[11px] text-gray-400">
                        • {h}
                      </li>
                    ))}
                  </ul>
                  {result.source === 'ai' && (
                    <p className="mt-1 text-[10px] text-gray-600">
                      Dibaca &amp; dipertimbangkan oleh AI secara kontekstual (bukan hitungan
                      kata kunci).
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-[10px] text-gray-600">
                  Berita tidak aktif (opsional -- isi CRYPTOCOMPARE_API_KEY di .env.local untuk
                  mengaktifkannya).
                </p>
              )}
            </div>
          )}

          <p className="text-right text-[10px] uppercase tracking-wide text-gray-600">
            Sumber: {result.source === 'ai' ? 'AI Model (LLM)' : 'Mode Simulasi (Rule-Based)'}
          </p>
        </div>
      )}
    </div>
  );
}

function ContextStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-[#1E2329] p-2">
      <p className="text-[10px] text-gray-500">{label}</p>
      <p className="text-xs font-semibold text-white">{value}</p>
    </div>
  );
}

function TradeParam({
  label,
  value,
  valueClassName = 'text-white',
  isRatio = false,
}: {
  label: string;
  value: number;
  valueClassName?: string;
  isRatio?: boolean;
}) {
  return (
    <div className="rounded-md bg-[#0B0E11] p-2">
      <p className="text-[10px] text-gray-500">{label}</p>
      <p className={`text-sm font-semibold ${valueClassName}`}>
        {isRatio ? `1:${value.toFixed(2)}` : value.toLocaleString('en-US', { maximumFractionDigits: 4 })}
      </p>
    </div>
  );
}
