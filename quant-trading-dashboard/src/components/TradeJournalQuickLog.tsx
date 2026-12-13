'use client';

import { useState } from 'react';
import { NotebookPen, Check } from 'lucide-react';
import { SymbolOption, TradeCause, TradeJournalEntry, TradeResult, TRADE_CAUSES } from '@/lib/types';
import { useTradingStore } from '@/store/useTradingStore';
import { toDatetimeLocalValue, fromDatetimeLocalValue } from '@/lib/datetime';

interface TradeJournalQuickLogProps {
  symbol: SymbolOption;
  timeframe: string;
  direction: 'BUY' | 'SELL';
  entry: number;
  tp: number;
  sl: number;
  leverage: number;
  amountUsdt: number;
  confidence: number;
}

export default function TradeJournalQuickLog({
  symbol,
  timeframe,
  direction,
  entry,
  tp,
  sl,
  leverage,
  amountUsdt,
  confidence,
}: TradeJournalQuickLogProps) {
  const addTradeJournalEntry = useTradingStore((s) => s.addTradeJournalEntry);

  const [result, setResult] = useState<TradeResult>('WIN');
  const [pnl, setPnl] = useState('');
  const [cause, setCause] = useState<TradeCause>(TRADE_CAUSES[0]);
  const [entryTimeValue, setEntryTimeValue] = useState(() => toDatetimeLocalValue(new Date()));
  const [justSaved, setJustSaved] = useState(false);

  function handleSave() {
    const pnlValue = Number(pnl);
    if (pnl.trim() === '' || isNaN(pnlValue)) return;

    const entryRecord: TradeJournalEntry = {
      id: `${Date.now()}`,
      timestamp: fromDatetimeLocalValue(entryTimeValue),
      symbol: symbol.symbol,
      symbolLabel: symbol.label,
      timeframe,
      direction,
      entry,
      tp,
      sl,
      leverage,
      amountUsdt,
      confidence,
      result,
      pnl: pnlValue,
      cause,
    };

    addTradeJournalEntry(entryRecord);
    setPnl('');
    setEntryTimeValue(toDatetimeLocalValue(new Date()));
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2000);
  }

  return (
    <div className="rounded-md border border-dashed border-[#2B3139] p-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-gray-300">
        <NotebookPen size={14} className="text-[#0ECB81]" />
        Catat Hasil Trade Ini
      </p>

      <div className="mb-2">
        <label className="mb-1 block text-[11px] text-gray-500">
          Waktu Entry (tanggal, jam &amp; menit -- bisa diedit manual)
        </label>
        <input
          type="datetime-local"
          value={entryTimeValue}
          onChange={(e) => setEntryTimeValue(e.target.value)}
          className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-3 py-2 text-sm text-white outline-none focus:border-[#0ECB81] [color-scheme:dark]"
        />
        <p className="mt-1 text-[10px] text-gray-600">
          Default jam saat ini. Ubah ke jam &amp; menit sebenarnya kamu entry, supaya gampang
          dicocokkan ke candle chart saat review nanti.
        </p>
      </div>

      <div className="mb-2 flex gap-1.5">
        {(['WIN', 'LOSS'] as TradeResult[]).map((opt) => (
          <button
            key={opt}
            onClick={() => setResult(opt)}
            className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-bold ${
              result === opt
                ? opt === 'WIN'
                  ? 'border-[#0ECB81]/40 bg-[#0ECB81]/15 text-[#0ECB81]'
                  : 'border-[#F6465D]/40 bg-[#F6465D]/15 text-[#F6465D]'
                : 'border-[#2B3139] text-gray-400 hover:text-white'
            }`}
          >
            {opt}
          </button>
        ))}
      </div>

      <div className="mb-2">
        <label className="mb-1 block text-[11px] text-gray-500">PnL Bersih (USDT)</label>
        <input
          type="number"
          step="0.01"
          value={pnl}
          onChange={(e) => setPnl(e.target.value)}
          placeholder="mis. 0.27 atau -0.74"
          className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-3 py-2 text-sm text-white outline-none focus:border-[#0ECB81]"
        />
      </div>

      <div className="mb-3">
        <label className="mb-1 block text-[11px] text-gray-500">Penyebab / Catatan</label>
        <div className="flex flex-wrap gap-1.5">
          {TRADE_CAUSES.map((opt) => (
            <button
              key={opt}
              onClick={() => setCause(opt)}
              className={`rounded px-2 py-1 text-[10px] font-medium ${
                cause === opt
                  ? 'bg-[#0ECB81] text-black'
                  : 'bg-[#0B0E11] text-gray-400 hover:text-white'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      <button
        onClick={handleSave}
        disabled={pnl.trim() === ''}
        className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#0ECB81] px-3 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {justSaved ? (
          <>
            <Check size={14} /> Tersimpan ke Jurnal Trade
          </>
        ) : (
          'Simpan ke Jurnal Trade'
        )}
      </button>
    </div>
  );
}
