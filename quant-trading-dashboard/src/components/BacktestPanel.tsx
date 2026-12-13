'use client';

import { useState } from 'react';
import { Activity, PlayCircle, Loader2, Info, AlertTriangle } from 'lucide-react';
import { SUPPORTED_SYMBOLS, TIMEFRAMES, fetchHistoricalKlines } from '@/lib/binance';
import { runBacktest, calculateBacktestStats } from '@/lib/backtestEngine';
import { BacktestResult, BacktestStats, SymbolOption } from '@/lib/types';
import { useTradingStore } from '@/store/useTradingStore';

type TpChoice = 'TP1' | 'TP2';
const LOOKBACK_OPTIONS = [500, 1000, 2000] as const;

function formatRaw(value: number): string {
  const decimals = Math.abs(value) >= 100 ? 2 : 4;
  let str = value.toFixed(decimals);
  if (str.includes('.')) str = str.replace(/0+$/, '').replace(/\.$/, '');
  return str;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function EquityCurveSVG({ data }: { data: number[] }) {
  if (data.length === 0) return null;

  const width = 600;
  const height = 160;
  const padding = 8;

  const min = Math.min(0, ...data);
  const max = Math.max(0, ...data);
  const range = max - min || 1;

  const toX = (i: number) =>
    data.length === 1 ? width / 2 : (i / (data.length - 1)) * (width - padding * 2) + padding;
  const toY = (value: number) => height - padding - ((value - min) / range) * (height - padding * 2);

  const points = data.map((value, i) => `${toX(i)},${toY(value)}`).join(' ');
  const zeroY = toY(0);
  const isPositive = data[data.length - 1] >= 0;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-32 w-full" preserveAspectRatio="none">
      <line x1={0} y1={zeroY} x2={width} y2={zeroY} stroke="#2B3139" strokeDasharray="4 4" />
      <polyline points={points} fill="none" stroke={isPositive ? '#0ECB81' : '#F6465D'} strokeWidth={2} />
    </svg>
  );
}

export default function BacktestPanel() {
  const { minRrTp1, minRrTp2 } = useTradingStore();
  const [symbol, setSymbol] = useState<SymbolOption>(SUPPORTED_SYMBOLS[0]);
  const [timeframe, setTimeframe] = useState<string>('15m');
  const [lookback, setLookback] = useState<number>(1000);
  const [tpChoice, setTpChoice] = useState<TpChoice>('TP1');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [stats, setStats] = useState<BacktestStats | null>(null);

  async function handleRun() {
    setIsLoading(true);
    setError(null);
    setResult(null);
    setStats(null);

    try {
      const klines = await fetchHistoricalKlines(symbol.symbol, timeframe, lookback);
      if (klines.length < 60) {
        throw new Error('Data historis terlalu sedikit untuk dianalisis. Coba lookback lebih besar.');
      }
      const backtestResult = runBacktest(klines, tpChoice, minRrTp1, minRrTp2);
      setResult(backtestResult);
      setStats(calculateBacktestStats(backtestResult.trades));
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : 'Gagal menjalankan backtest.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
          <Activity size={16} className="text-[#0ECB81]" />
          Backtesting Strategi
        </h2>
        <p className="mb-1 text-xs text-gray-500">
          Uji logika Mode Simulasi (Rule-Based) ke data historis Binance -- supaya tahu performa
          hipotetis strategi sebelum dipakai dengan modal sungguhan.
        </p>
        <p className="mb-4 text-[11px] text-gray-600">
          Target R:R yang diuji saat ini: <strong className="text-gray-400">TP1 1:{minRrTp1}</strong>{' '}
          · <strong className="text-gray-400">TP2 1:{minRrTp2}</strong> (ubah lewat ikon ⚙ di
          panel AI Signal &amp; Analysis pada tab Dashboard).
        </p>

        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs text-gray-500">Pair</label>
            <select
              value={symbol.symbol}
              onChange={(e) =>
                setSymbol(SUPPORTED_SYMBOLS.find((s) => s.symbol === e.target.value) ?? SUPPORTED_SYMBOLS[0])
              }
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
            <label className="mb-1 block text-xs text-gray-500">Timeframe</label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-2 py-2 text-sm text-white outline-none focus:border-[#0ECB81]"
            >
              {TIMEFRAMES.map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-gray-500">Lookback (candle)</label>
            <select
              value={lookback}
              onChange={(e) => setLookback(Number(e.target.value))}
              className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-2 py-2 text-sm text-white outline-none focus:border-[#0ECB81]"
            >
              {LOOKBACK_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString('en-US')}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-gray-500">Target Profit</label>
            <div className="flex gap-1.5">
              {(['TP1', 'TP2'] as TpChoice[]).map((opt) => (
                <button
                  key={opt}
                  onClick={() => setTpChoice(opt)}
                  className={`flex-1 rounded-md border px-2 py-2 text-xs font-semibold ${
                    tpChoice === opt
                      ? 'border-[#0ECB81] bg-[#0ECB81]/15 text-[#0ECB81]'
                      : 'border-[#2B3139] text-gray-400 hover:text-white'
                  }`}
                >
                  {opt === 'TP1' ? 'TP 1' : 'TP 2'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          onClick={handleRun}
          disabled={isLoading}
          className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#0ECB81] px-3 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {isLoading ? <Loader2 size={16} className="animate-spin" /> : <PlayCircle size={16} />}
          {isLoading ? 'Menjalankan Backtest...' : 'Jalankan Backtest'}
        </button>

        {error && (
          <div className="mt-3 flex gap-2 rounded-md border border-[#F6465D]/40 bg-[#F6465D]/10 p-2.5 text-xs text-[#F6465D]">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}
      </div>

      {result && stats && (
        <>
          <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
            <p className="mb-3 text-xs text-gray-500">
              Periode data: {formatDate(result.dataStart)} - {formatDate(result.dataEnd)} ·{' '}
              {result.candleCount.toLocaleString('en-US')} candle · {symbol.label} · {timeframe}
            </p>

            <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Total Trade" value={String(stats.totalTrades)} />
              <Stat label="Win Rate" value={`${stats.winRate.toFixed(1)}%`} />
              <Stat
                label="Total R"
                value={`${stats.totalR >= 0 ? '+' : ''}${stats.totalR.toFixed(2)}R`}
                valueClassName={stats.totalR >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}
              />
              <Stat label="Avg R / Trade" value={`${stats.avgR >= 0 ? '+' : ''}${stats.avgR.toFixed(2)}R`} />
              <Stat label="Max Losing Streak" value={String(stats.maxConsecutiveLosses)} valueClassName="text-[#F6465D]" />
              <Stat label="Max Drawdown" value={`${stats.maxDrawdownR.toFixed(2)}R`} valueClassName="text-[#F6465D]" />
            </div>

            <p className="mt-2 text-[11px] text-gray-500">
              WIN {stats.wins} · LOSS {stats.losses} · EXPIRED {stats.expired} (belum sempat
              menyentuh TP/SL dalam 150 candle)
            </p>
          </div>

          {result.equityCurve.length > 0 && (
            <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
              <h3 className="mb-2 text-xs font-semibold text-gray-300">
                Kurva Ekuitas (kumulatif R per trade)
              </h3>
              <EquityCurveSVG data={result.equityCurve} />
            </div>
          )}

          <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
            <h3 className="mb-2 text-xs font-semibold text-gray-300">Daftar Trade Simulasi</h3>
            {result.trades.length === 0 ? (
              <p className="text-xs text-gray-500">
                Tidak ada sinyal BUY/SELL yang muncul pada periode ini (semua HOLD).
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#2B3139] text-gray-500">
                      <th className="py-2 pr-3 font-medium">#</th>
                      <th className="py-2 pr-3 font-medium">Waktu Buka</th>
                      <th className="py-2 pr-3 font-medium">Arah</th>
                      <th className="py-2 pr-3 font-medium">Entry</th>
                      <th className="py-2 pr-3 font-medium">TP</th>
                      <th className="py-2 pr-3 font-medium">SL</th>
                      <th className="py-2 pr-3 font-medium">Hasil</th>
                      <th className="py-2 pr-3 font-medium">R</th>
                      <th className="py-2 pr-3 font-medium">Bars</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.trades.map((t, idx) => (
                      <tr key={idx} className="border-b border-[#2B3139]/50 text-gray-300">
                        <td className="py-2 pr-3">{idx + 1}</td>
                        <td className="whitespace-nowrap py-2 pr-3">
                          {new Date(t.openTime).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className={t.signal === 'BUY' ? 'text-[#0ECB81]' : 'text-[#F6465D]'}>
                          {t.signal}
                        </td>
                        <td className="py-2 pr-3">{formatRaw(t.entry)}</td>
                        <td className="py-2 pr-3">{formatRaw(t.tp)}</td>
                        <td className="py-2 pr-3">{formatRaw(t.sl)}</td>
                        <td className="py-2 pr-3">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              t.outcome === 'WIN'
                                ? 'bg-[#0ECB81]/15 text-[#0ECB81]'
                                : t.outcome === 'LOSS'
                                  ? 'bg-[#F6465D]/15 text-[#F6465D]'
                                  : 'bg-gray-500/15 text-gray-400'
                            }`}
                          >
                            {t.outcome}
                          </span>
                        </td>
                        <td
                          className={`py-2 pr-3 font-semibold ${
                            t.rMultiple > 0
                              ? 'text-[#0ECB81]'
                              : t.rMultiple < 0
                                ? 'text-[#F6465D]'
                                : 'text-gray-400'
                          }`}
                        >
                          {t.rMultiple >= 0 ? '+' : ''}
                          {t.rMultiple.toFixed(2)}R
                        </td>
                        <td className="py-2 pr-3">{t.barsHeld}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <p className="flex items-start gap-1.5 text-[10px] text-gray-600">
        <Info size={12} className="mt-0.5 shrink-0" />
        Backtest hanya menguji logika Mode Simulasi (Rule-Based), bukan hasil model LLM (AI
        eksternal terlalu lambat/mahal diuji per-candle). Hasil masa lalu tidak menjamin hasil
        di masa depan.
      </p>
    </div>
  );
}

function Stat({
  label,
  value,
  valueClassName = 'text-white',
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-md bg-[#0B0E11] p-2">
      <p className="text-[10px] text-gray-500">{label}</p>
      <p className={`text-sm font-semibold ${valueClassName}`}>{value}</p>
    </div>
  );
}
