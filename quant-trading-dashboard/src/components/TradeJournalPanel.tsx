'use client';

import { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Trash2,
  Download,
  Upload,
  Sparkles,
  Loader2,
  AlertTriangle,
  Info,
  TriangleAlert,
} from 'lucide-react';
import { useTradingStore } from '@/store/useTradingStore';
import { calculateJournalStats, generateDiagnosisCards } from '@/lib/tradeAnalytics';
import { DiagnosisCard, PostMortemResult, TradeJournalEntry } from '@/lib/types';

type ResultFilter = 'ALL' | 'WIN' | 'LOSS';

function formatUSD(value: number): string {
  const sign = value >= 0 ? '+' : '-';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

function formatRaw(value: number): string {
  const decimals = Math.abs(value) >= 100 ? 2 : 4;
  let str = value.toFixed(decimals);
  if (str.includes('.')) str = str.replace(/0+$/, '').replace(/\.$/, '');
  return str;
}

const SEVERITY_STYLES: Record<DiagnosisCard['severity'], string> = {
  warning: 'border-[#F0B90B]/40 bg-[#F0B90B]/10 text-[#F0B90B]',
  danger: 'border-[#F6465D]/40 bg-[#F6465D]/10 text-[#F6465D]',
  info: 'border-blue-500/40 bg-blue-500/10 text-blue-400',
};

export default function TradeJournalPanel() {
  const tradeJournal = useTradingStore((s) => s.tradeJournal);
  const deleteTradeJournalEntry = useTradingStore((s) => s.deleteTradeJournalEntry);
  const clearTradeJournal = useTradingStore((s) => s.clearTradeJournal);
  const replaceTradeJournal = useTradingStore((s) => s.replaceTradeJournal);

  const [resultFilter, setResultFilter] = useState<ResultFilter>('ALL');
  const [pairFilter, setPairFilter] = useState<string>('ALL');
  const [postMortem, setPostMortem] = useState<PostMortemResult | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stats = useMemo(() => calculateJournalStats(tradeJournal), [tradeJournal]);
  const diagnosisCards = useMemo(() => generateDiagnosisCards(tradeJournal), [tradeJournal]);

  const pairs = useMemo(() => {
    const unique = new Set(tradeJournal.map((e) => e.symbolLabel));
    return Array.from(unique);
  }, [tradeJournal]);

  const filteredEntries = useMemo(() => {
    return tradeJournal.filter((e) => {
      if (resultFilter !== 'ALL' && e.result !== resultFilter) return false;
      if (pairFilter !== 'ALL' && e.symbolLabel !== pairFilter) return false;
      return true;
    });
  }, [tradeJournal, resultFilter, pairFilter]);

  function handleExport() {
    const blob = new Blob([JSON.stringify(tradeJournal, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trade-journal-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportClick() {
    fileInputRef.current?.click();
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) throw new Error('Format file tidak sesuai');

        const existingIds = new Set(tradeJournal.map((e) => e.id));
        const imported: TradeJournalEntry[] = parsed.filter(
          (item): item is TradeJournalEntry =>
            item && typeof item === 'object' && typeof item.id === 'string' && !existingIds.has(item.id)
        );

        replaceTradeJournal([...imported, ...tradeJournal]);
      } catch {
        alert('Gagal mengimpor file. Pastikan file JSON yang dipilih adalah hasil export Jurnal Trade.');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  }

  async function handlePostMortem() {
    setIsEvaluating(true);
    setPostMortem(null);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'postmortem', journal: tradeJournal }),
      });
      const data: PostMortemResult = await res.json();
      setPostMortem(data);
    } catch (err) {
      console.error(err);
      setPostMortem({
        tips: ['Terjadi kesalahan saat menghubungi server. Coba lagi beberapa saat lagi.'],
        source: 'rule-based',
      });
    } finally {
      setIsEvaluating(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Statistik */}
      <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
          <BookOpen size={16} className="text-[#0ECB81]" />
          Jurnal Trade &amp; Evaluasi Kekalahan
        </h2>
        <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Total Trade" value={String(stats.totalTrades)} />
          <Stat label="Win Rate" value={`${stats.winRate.toFixed(1)}%`} />
          <Stat
            label="Net PnL"
            value={formatUSD(stats.netPnl)}
            valueClassName={stats.netPnl >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}
          />
          <Stat label="Avg Win" value={`$${stats.avgWin.toFixed(2)}`} valueClassName="text-[#0ECB81]" />
          <Stat label="Avg Loss" value={`$${stats.avgLoss.toFixed(2)}`} valueClassName="text-[#F6465D]" />
          <Stat label="Actual R:R" value={`1 : ${stats.actualRR.toFixed(2)}`} />
        </div>
      </div>

      {/* Diagnosis */}
      <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <TriangleAlert size={16} className="text-[#F0B90B]" />
            Diagnosis &amp; Tindakan Perbaikan Otomatis
          </h3>
          <button
            onClick={handlePostMortem}
            disabled={isEvaluating || tradeJournal.length === 0}
            className="flex items-center gap-1.5 rounded-md bg-[#0ECB81] px-3 py-1.5 text-xs font-semibold text-black hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isEvaluating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            Evaluasi AI Mendalam (Post-Mortem)
          </button>
        </div>

        {diagnosisCards.length === 0 && !postMortem && (
          <p className="text-xs text-gray-500">
            Belum ada diagnosis. Catat beberapa hasil trade lewat Panduan Eksekusi Order untuk
            mulai mendapat rekomendasi otomatis di sini.
          </p>
        )}

        <div className="space-y-2">
          {diagnosisCards.map((card) => (
            <div
              key={card.id}
              className={`flex gap-2 rounded-md border p-2.5 text-xs ${SEVERITY_STYLES[card.severity]}`}
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">{card.title}</p>
                <p className="mt-0.5 opacity-90">{card.message}</p>
              </div>
            </div>
          ))}
        </div>

        {postMortem && (
          <div className="mt-3 rounded-md border border-[#0ECB81]/30 bg-[#0ECB81]/5 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#0ECB81]">
              <Sparkles size={14} />
              Hasil Evaluasi Post-Mortem
            </p>
            <ul className="space-y-1.5">
              {postMortem.tips.map((tip, idx) => (
                <li key={idx} className="flex gap-2 text-xs text-gray-300">
                  <span className="mt-0.5 text-[#0ECB81]">{idx + 1}.</span>
                  {tip}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-right text-[10px] uppercase tracking-wide text-gray-600">
              Sumber: {postMortem.source === 'ai' ? 'AI Model (LLM)' : 'Mode Simulasi (Rule-Based)'}
            </p>
          </div>
        )}
      </div>

      {/* Tabel Riwayat */}
      <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'WIN', 'LOSS'] as ResultFilter[]).map((opt) => (
              <button
                key={opt}
                onClick={() => setResultFilter(opt)}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  resultFilter === opt
                    ? 'bg-[#0ECB81] text-black'
                    : 'bg-[#0B0E11] text-gray-400 hover:text-white'
                }`}
              >
                {opt === 'ALL' ? 'Semua' : opt === 'WIN' ? 'Hanya WIN' : 'Hanya LOSS'}
              </button>
            ))}
            {pairs.length > 0 && (
              <select
                value={pairFilter}
                onChange={(e) => setPairFilter(e.target.value)}
                className="rounded bg-[#0B0E11] px-2 py-1 text-xs text-gray-300 outline-none"
              >
                <option value="ALL">Semua Pair</option>
                {pairs.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={handleImportFile}
            />
            <button
              onClick={handleImportClick}
              className="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-400 hover:text-white"
            >
              <Upload size={12} /> Import
            </button>
            <button
              onClick={handleExport}
              disabled={tradeJournal.length === 0}
              className="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download size={12} /> Export
            </button>
            {tradeJournal.length > 0 && (
              <button
                onClick={() => {
                  if (confirm('Hapus seluruh Jurnal Trade? Tindakan ini tidak bisa dibatalkan.')) {
                    clearTradeJournal();
                  }
                }}
                className="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-500 hover:text-[#F6465D]"
              >
                <Trash2 size={12} /> Kosongkan Semua
              </button>
            )}
          </div>
        </div>

        <p className="mb-2 text-[11px] text-gray-500">
          Menampilkan {filteredEntries.length} dari {tradeJournal.length} trade · WIN{' '}
          {stats.wins} · LOSS {stats.losses}
        </p>

        {filteredEntries.length === 0 ? (
          <p className="text-xs text-gray-500">
            Belum ada entri jurnal yang cocok dengan filter ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#2B3139] text-gray-500">
                  <th className="py-2 pr-3 font-medium">Waktu</th>
                  <th className="py-2 pr-3 font-medium">Pair · TF</th>
                  <th className="py-2 pr-3 font-medium">Arah</th>
                  <th className="py-2 pr-3 font-medium">Jumlah</th>
                  <th className="py-2 pr-3 font-medium">Lev.</th>
                  <th className="py-2 pr-3 font-medium">Entry</th>
                  <th className="py-2 pr-3 font-medium">TP</th>
                  <th className="py-2 pr-3 font-medium">SL</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">PnL</th>
                  <th className="py-2 pr-3 font-medium">Catatan</th>
                  <th className="py-2 pr-3 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((e) => (
                  <tr key={e.id} className="border-b border-[#2B3139]/50 text-gray-300">
                    <td className="whitespace-nowrap py-2 pr-3">
                      {new Date(e.timestamp).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3">
                      {e.symbolLabel} · {e.timeframe}
                    </td>
                    <td className="py-2 pr-3">
                      <span className={e.direction === 'BUY' ? 'text-[#0ECB81]' : 'text-[#F6465D]'}>
                        {e.direction === 'BUY' ? 'LONG' : 'SHORT'}
                      </span>
                    </td>
                    <td className="py-2 pr-3">
                      {e.amountUsdt !== undefined ? `$${e.amountUsdt.toFixed(2)}` : '-'}
                    </td>
                    <td className="py-2 pr-3">{e.leverage !== undefined ? `${e.leverage}x` : '-'}</td>
                    <td className="py-2 pr-3">{formatRaw(e.entry)}</td>
                    <td className="py-2 pr-3">{formatRaw(e.tp)}</td>
                    <td className="py-2 pr-3">{formatRaw(e.sl)}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          e.result === 'WIN'
                            ? 'bg-[#0ECB81]/15 text-[#0ECB81]'
                            : 'bg-[#F6465D]/15 text-[#F6465D]'
                        }`}
                      >
                        {e.result}
                      </span>
                    </td>
                    <td
                      className={`py-2 pr-3 font-semibold ${
                        e.pnl >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'
                      }`}
                    >
                      {formatUSD(e.pnl)}
                    </td>
                    <td className="max-w-[160px] truncate py-2 pr-3" title={e.cause}>
                      {e.cause}
                    </td>
                    <td className="py-2 pr-3">
                      <button
                        onClick={() => deleteTradeJournalEntry(e.id)}
                        className="text-gray-600 hover:text-[#F6465D]"
                        title="Hapus"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="mt-3 flex items-start gap-1.5 text-[10px] text-gray-600">
          <Info size={12} className="mt-0.5 shrink-0" />
          Jurnal ini mencatat hasil trade nyata kamu di Binance secara manual -- data tersimpan di
          localStorage browser ini saja, tidak terhubung ke akun Binance.
        </p>
      </div>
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
