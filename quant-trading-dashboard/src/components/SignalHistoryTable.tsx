'use client';

import { Fragment, useState } from 'react';
import { History, Trash2, Check, X } from 'lucide-react';
import { useTradingStore } from '@/store/useTradingStore';
import { TradeCause, TradeResult, TRADE_CAUSES } from '@/lib/types';

const SIGNAL_TEXT_COLOR: Record<string, string> = {
  BUY: 'text-[#0ECB81]',
  SELL: 'text-[#F6465D]',
  HOLD: 'text-[#F0B90B]',
};

type TpChoice = 'TP1' | 'TP2';

export default function SignalHistoryTable() {
  const { history, clearHistory, markHistoryEntryOutcome } = useTradingStore();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [tpChoice, setTpChoice] = useState<TpChoice>('TP1');
  const [result, setResult] = useState<TradeResult>('WIN');
  const [pnl, setPnl] = useState('');
  const [cause, setCause] = useState<TradeCause>(TRADE_CAUSES[0]);

  function startEditing(id: string) {
    setEditingId(id);
    setTpChoice('TP1');
    setResult('WIN');
    setPnl('');
    setCause(TRADE_CAUSES[0]);
  }

  function handleSave(historyId: string, tp1: number, tp2: number) {
    const pnlValue = Number(pnl);
    if (pnl.trim() === '' || isNaN(pnlValue)) return;

    markHistoryEntryOutcome({
      historyId,
      result,
      pnl: pnlValue,
      cause,
      tp: tpChoice === 'TP1' ? tp1 : tp2,
    });
    setEditingId(null);
  }

  return (
    <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <History size={16} className="text-[#0ECB81]" />
          Signal History Log
        </h2>
        {history.length > 0 && (
          <button
            onClick={clearHistory}
            className="flex items-center gap-1 text-xs text-gray-500 hover:text-[#F6465D]"
          >
            <Trash2 size={12} />
            Hapus Riwayat
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <p className="text-xs text-gray-500">
          Belum ada riwayat sinyal. Jalankan &quot;Analyze Now&quot; untuk mulai mencatat rekomendasi AI.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#2B3139] text-gray-500">
                <th className="py-2 pr-3 font-medium">Waktu</th>
                <th className="py-2 pr-3 font-medium">Aset</th>
                <th className="py-2 pr-3 font-medium">TF</th>
                <th className="py-2 pr-3 font-medium">Sinyal</th>
                <th className="py-2 pr-3 font-medium">Entry</th>
                <th className="py-2 pr-3 font-medium">TP1 / TP2</th>
                <th className="py-2 pr-3 font-medium">SL</th>
                <th className="py-2 pr-3 font-medium">Conf.</th>
                <th className="py-2 pr-3 font-medium">Hasil</th>
              </tr>
            </thead>
            <tbody>
              {history.map((entry) => (
                <Fragment key={entry.id}>
                  <tr className="border-b border-[#2B3139]/50 text-gray-300">
                    <td className="whitespace-nowrap py-2 pr-3">
                      {new Date(entry.timestamp).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2 pr-3">{entry.symbolLabel}</td>
                    <td className="py-2 pr-3">{entry.timeframe}</td>
                    <td className={`py-2 pr-3 font-semibold ${SIGNAL_TEXT_COLOR[entry.signal]}`}>
                      {entry.signal}
                    </td>
                    <td className="py-2 pr-3">{entry.entry}</td>
                    <td className="py-2 pr-3">
                      {entry.tp1} / {entry.tp2}
                    </td>
                    <td className="py-2 pr-3">{entry.sl}</td>
                    <td className="py-2 pr-3">{entry.confidence}%</td>
                    <td className="py-2 pr-3">
                      {entry.signal === 'HOLD' ? (
                        <span className="text-gray-600">-</span>
                      ) : entry.markedOutcome ? (
                        <span className="flex items-center gap-1.5 whitespace-nowrap">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              entry.markedOutcome.result === 'WIN'
                                ? 'bg-[#0ECB81]/15 text-[#0ECB81]'
                                : 'bg-[#F6465D]/15 text-[#F6465D]'
                            }`}
                          >
                            {entry.markedOutcome.result}
                          </span>
                          <span
                            className={
                              entry.markedOutcome.pnl >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'
                            }
                          >
                            {entry.markedOutcome.pnl >= 0 ? '+' : ''}
                            {entry.markedOutcome.pnl.toFixed(2)}
                          </span>
                        </span>
                      ) : editingId === entry.id ? (
                        <span className="text-gray-600">...</span>
                      ) : (
                        <button
                          onClick={() => startEditing(entry.id)}
                          className="whitespace-nowrap rounded bg-[#0B0E11] px-2 py-1 text-[11px] text-gray-400 hover:text-white"
                        >
                          Tandai Hasil
                        </button>
                      )}
                    </td>
                  </tr>

                  {editingId === entry.id && (
                    <tr className="border-b border-[#2B3139]/50 bg-[#0B0E11]/40">
                      <td colSpan={9} className="p-3">
                        <div className="flex flex-wrap items-end gap-3">
                          <div>
                            <p className="mb-1 text-[10px] text-gray-500">Target</p>
                            <div className="flex gap-1">
                              {(['TP1', 'TP2'] as TpChoice[]).map((opt) => (
                                <button
                                  key={opt}
                                  onClick={() => setTpChoice(opt)}
                                  className={`rounded px-2 py-1 text-[11px] font-medium ${
                                    tpChoice === opt
                                      ? 'bg-[#0ECB81] text-black'
                                      : 'bg-[#1E2329] text-gray-400'
                                  }`}
                                >
                                  {opt === 'TP1' ? `TP1 (${entry.tp1})` : `TP2 (${entry.tp2})`}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <p className="mb-1 text-[10px] text-gray-500">Hasil</p>
                            <div className="flex gap-1">
                              {(['WIN', 'LOSS'] as TradeResult[]).map((opt) => (
                                <button
                                  key={opt}
                                  onClick={() => setResult(opt)}
                                  className={`rounded px-2 py-1 text-[11px] font-bold ${
                                    result === opt
                                      ? opt === 'WIN'
                                        ? 'bg-[#0ECB81]/20 text-[#0ECB81]'
                                        : 'bg-[#F6465D]/20 text-[#F6465D]'
                                      : 'bg-[#1E2329] text-gray-400'
                                  }`}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <p className="mb-1 text-[10px] text-gray-500">PnL (USDT)</p>
                            <input
                              type="number"
                              step="0.01"
                              value={pnl}
                              onChange={(e) => setPnl(e.target.value)}
                              placeholder="mis. 0.27 atau -0.74"
                              className="w-32 rounded border border-[#2B3139] bg-[#1E2329] px-2 py-1 text-xs text-white outline-none focus:border-[#0ECB81]"
                            />
                          </div>

                          <div className="min-w-[200px] flex-1">
                            <p className="mb-1 text-[10px] text-gray-500">Penyebab</p>
                            <div className="flex flex-wrap gap-1">
                              {TRADE_CAUSES.map((opt) => (
                                <button
                                  key={opt}
                                  onClick={() => setCause(opt)}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    cause === opt
                                      ? 'bg-[#0ECB81] text-black'
                                      : 'bg-[#1E2329] text-gray-400'
                                  }`}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex gap-1.5">
                            <button
                              onClick={() => handleSave(entry.id, entry.tp1, entry.tp2)}
                              disabled={pnl.trim() === ''}
                              className="flex items-center gap-1 rounded bg-[#0ECB81] px-2.5 py-1.5 text-[11px] font-semibold text-black disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Check size={12} /> Simpan
                            </button>
                            <button
                              onClick={() => setEditingId(null)}
                              className="flex items-center gap-1 rounded bg-[#1E2329] px-2.5 py-1.5 text-[11px] text-gray-400 hover:text-white"
                            >
                              <X size={12} /> Batal
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-3 text-[10px] text-gray-600">
        Menandai hasil di sini otomatis tercatat juga ke tab Jurnal Trade, lengkap dengan
        statistik dan diagnosis performa.
      </p>
    </div>
  );
}
