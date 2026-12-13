'use client';

import { useMemo, useState } from 'react';
import { Target, Timer, Sparkles, Loader2, ArrowUpCircle, ArrowDownCircle, Info } from 'lucide-react';
import { SUPPORTED_SYMBOLS } from '@/lib/binance';
import { useBinanceKlines } from '@/hooks/useBinanceKlines';
import {
  calculateEMA,
  calculateRSI,
  calculateMACD,
  calculateBollingerBands,
  calculateATR,
  calculateADX,
} from '@/lib/indicators';
import { BinaryPredictionResult, IndicatorSnapshot, SymbolOption } from '@/lib/types';

const DURATIONS = ['1m', '5m', '15m'] as const;
type Duration = (typeof DURATIONS)[number];

const DIRECTION_STYLES: Record<string, string> = {
  UP: 'bg-[#0ECB81]/15 text-[#0ECB81] border-[#0ECB81]/40',
  DOWN: 'bg-[#F6465D]/15 text-[#F6465D] border-[#F6465D]/40',
};

export default function BinaryOptionsPanel() {
  const [symbol, setSymbol] = useState<SymbolOption>(SUPPORTED_SYMBOLS[0]);
  const [duration, setDuration] = useState<Duration>('1m');

  const { klines, isLoading: isLoadingKlines } = useBinanceKlines(symbol.symbol, duration);

  const [result, setResult] = useState<BinaryPredictionResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [stake, setStake] = useState(5);
  const [payoutPercent, setPayoutPercent] = useState(80);

  const currentPrice = klines.length > 0 ? klines[klines.length - 1].close : 0;

  const priceSeries = useMemo(
    () => ({
      closes: klines.map((k) => k.close),
      highs: klines.map((k) => k.high),
      lows: klines.map((k) => k.low),
    }),
    [klines]
  );

  function buildIndicatorSnapshot(): IndicatorSnapshot | null {
    const { closes, highs, lows } = priceSeries;
    if (closes.length < 51) return null;

    const ema20Arr = calculateEMA(closes, 20);
    const ema50Arr = calculateEMA(closes, 50);
    const rsiArr = calculateRSI(closes, 14);
    const macd = calculateMACD(closes);
    const bb = calculateBollingerBands(closes, 20, 2);
    const atrArr = calculateATR(highs, lows, closes, 14);
    const adxArr = calculateADX(highs, lows, closes, 14);
    const lastIdx = closes.length - 1;

    return {
      price: closes[lastIdx],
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

    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'binary',
          symbolLabel: symbol.label,
          duration,
          indicators: snapshot,
        }),
      });

      if (!res.ok) throw new Error('Permintaan prediksi gagal');
      const data: BinaryPredictionResult = await res.json();
      setResult(data);
    } catch (err) {
      console.error(err);
      setErrorMsg('Terjadi kesalahan saat memprediksi. Silakan coba lagi.');
    } finally {
      setIsAnalyzing(false);
    }
  }

  const payoutIfWin = stake * (payoutPercent / 100);
  const lossIfLose = stake;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
          <Target size={16} className="text-[#0ECB81]" />
          Binary Options -- Prediksi Arah
        </h2>
        <p className="mb-4 text-xs text-gray-500">
          Prediksi apakah harga akan lebih tinggi (UP) atau lebih rendah (DOWN) dibanding harga
          saat ini setelah durasi tetap berakhir. Tidak ada Stop Loss/Take Profit -- payout
          tetap jika benar, kehilangan stake penuh jika salah.
        </p>

        <div className="mb-4 grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-gray-500">Pair</label>
            <select
              value={symbol.symbol}
              onChange={(e) => {
                setSymbol(SUPPORTED_SYMBOLS.find((s) => s.symbol === e.target.value) ?? SUPPORTED_SYMBOLS[0]);
                setResult(null);
              }}
              className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-2 py-2 text-sm text-white outline-none focus:border-[#0ECB81]"
            >
              {SUPPORTED_SYMBOLS.map((s) => (
                <option key={s.symbol} value={s.symbol}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-gray-500">Durasi</label>
            <div className="flex gap-1.5">
              {DURATIONS.map((d) => (
                <button
                  key={d}
                  onClick={() => {
                    setDuration(d);
                    setResult(null);
                  }}
                  className={`flex-1 rounded-md border px-2 py-2 text-xs font-semibold ${
                    duration === d
                      ? 'border-[#0ECB81] bg-[#0ECB81]/15 text-[#0ECB81]'
                      : 'border-[#2B3139] text-gray-400 hover:text-white'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mb-4 flex items-center justify-between rounded-md bg-[#0B0E11] p-2.5 text-xs">
          <span className="flex items-center gap-1.5 text-gray-400">
            <Timer size={13} />
            Harga saat ini
          </span>
          <span className="font-semibold text-white">
            {isLoadingKlines || !currentPrice
              ? 'Memuat...'
              : currentPrice.toLocaleString('en-US', { maximumFractionDigits: currentPrice >= 100 ? 2 : 4 })}
          </span>
        </div>

        <button
          onClick={handleAnalyze}
          disabled={isAnalyzing || isLoadingKlines}
          className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#0ECB81] px-3 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isAnalyzing ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
          {isAnalyzing ? 'Memprediksi...' : 'Analyze Now'}
        </button>

        {errorMsg && (
          <p className="mt-3 rounded-md border border-[#F6465D]/30 bg-[#F6465D]/10 p-2 text-xs text-[#F6465D]">
            {errorMsg}
          </p>
        )}

        {result && (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between">
              <div
                className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-bold ${DIRECTION_STYLES[result.direction]}`}
              >
                {result.direction === 'UP' ? (
                  <ArrowUpCircle size={16} />
                ) : (
                  <ArrowDownCircle size={16} />
                )}
                {result.direction === 'UP' ? 'NAIK (UP)' : 'TURUN (DOWN)'}
              </div>
              <div className="text-right">
                <p className="text-xs text-gray-500">Confidence Score</p>
                <p className="text-base font-bold text-white">{result.confidence}%</p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-gray-400">Alasan Prediksi</p>
              <ul className="space-y-1.5">
                {result.reasons.map((reason, idx) => (
                  <li key={idx} className="flex gap-2 text-xs text-gray-300">
                    <span className="mt-0.5 text-[#0ECB81]">•</span>
                    {reason}
                  </li>
                ))}
              </ul>
            </div>

            <p className="text-right text-[10px] uppercase tracking-wide text-gray-600">
              Sumber: {result.source === 'ai' ? 'AI Model (LLM)' : 'Mode Simulasi (Rule-Based)'} ·
              Durasi {duration}
            </p>
          </div>
        )}
      </div>

      {/* Simulator Payout */}
      <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
        <h3 className="mb-3 text-xs font-semibold text-gray-300">Simulator Payout</h3>
        <div className="mb-3 grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-gray-500">Stake (USDT)</label>
            <input
              type="number"
              value={stake}
              min={0}
              onChange={(e) => setStake(Number(e.target.value))}
              className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-3 py-2 text-sm text-white outline-none focus:border-[#0ECB81]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-gray-500">Payout Platform (%)</label>
            <input
              type="number"
              value={payoutPercent}
              min={0}
              max={200}
              onChange={(e) => setPayoutPercent(Number(e.target.value))}
              className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-3 py-2 text-sm text-white outline-none focus:border-[#0ECB81]"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-md bg-[#0B0E11] p-2">
            <p className="text-[10px] text-gray-500">Jika Benar</p>
            <p className="font-semibold text-[#0ECB81]">+${payoutIfWin.toFixed(2)}</p>
          </div>
          <div className="rounded-md bg-[#0B0E11] p-2">
            <p className="text-[10px] text-gray-500">Jika Salah</p>
            <p className="font-semibold text-[#F6465D]">-${lossIfLose.toFixed(2)}</p>
          </div>
        </div>
        <p className="mt-2 text-[10px] text-gray-600">
          Persentase payout bervariasi tergantung platform/broker Binary Options yang kamu
          pakai -- sesuaikan angka di atas dengan yang tertera di platformmu.
        </p>
      </div>

      <p className="flex items-start gap-1.5 text-[10px] text-gray-600">
        <Info size={12} className="mt-0.5 shrink-0" />
        Binary Options adalah instrumen high-risk: kehilangan stake penuh jika prediksi salah,
        tanpa mekanisme Stop Loss parsial. Prediksi ini alat bantu analisis pribadi, bukan
        jaminan hasil.
      </p>
    </div>
  );
}
