'use client';

import { useMemo, useState } from 'react';
import { FlaskConical, Trash2, Info } from 'lucide-react';
import { useTradingStore } from '@/store/useTradingStore';
import { RESEARCH_STATUSES, ResearchLogEntry, ResearchStatus } from '@/lib/types';
import { toDatetimeLocalValue, fromDatetimeLocalValue } from '@/lib/datetime';

type StatusFilter = 'ALL' | ResearchStatus;
type TpChoice = 'TP1' | 'TP2';

function formatRaw(value: number): string {
  const decimals = Math.abs(value) >= 100 ? 2 : 4;
  let str = value.toFixed(decimals);
  if (str.includes('.')) str = str.replace(/0+$/, '').replace(/\.$/, '');
  return str;
}

const STATUS_STYLES: Record<ResearchStatus, string> = {
  'TP Hit': 'bg-[#0ECB81]/15 text-[#0ECB81]',
  'SL Hit': 'bg-[#F6465D]/15 text-[#F6465D]',
  'Invalidated / Expired': 'bg-gray-500/15 text-gray-400',
  'Open / Pantau': 'bg-[#F0B90B]/15 text-[#F0B90B]',
};

export default function ResearchLogPanel() {
  const { activeSymbol, timeframe, latestSignal, researchLog, addResearchLogEntry, deleteResearchLogEntry, clearResearchLog } =
    useTradingStore();

  const [tpChoice, setTpChoice] = useState<TpChoice>('TP1');
  const [status, setStatus] = useState<ResearchStatus>('Open / Pantau');
  const [note, setNote] = useState('');
  const [entryTimeValue, setEntryTimeValue] = useState(() => toDatetimeLocalValue(new Date()));

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [pairFilter, setPairFilter] = useState<string>('ALL');

  const canLog = !!latestSignal && latestSignal.signal !== 'HOLD';

  function handleSave() {
    if (!latestSignal || latestSignal.signal === 'HOLD') return;

    const tp = tpChoice === 'TP1' ? latestSignal.tp1 : latestSignal.tp2;

    const entry: ResearchLogEntry = {
      id: `${Date.now()}`,
      timestamp: fromDatetimeLocalValue(entryTimeValue),
      symbol: activeSymbol.symbol,
      symbolLabel: activeSymbol.label,
      timeframe,
      direction: latestSignal.signal,
      entry: latestSignal.entry,
      tp,
      sl: latestSignal.sl,
      confidence: latestSignal.confidence,
      status,
      note: note.trim(),
    };

    addResearchLogEntry(entry);
    setNote('');
    setEntryTimeValue(toDatetimeLocalValue(new Date()));
  }

  const pairs = useMemo(() => {
    const unique = new Set(researchLog.map((e) => e.symbolLabel));
    return Array.from(unique);
  }, [researchLog]);

  const filteredEntries = useMemo(() => {
    return researchLog.filter((e) => {
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (pairFilter !== 'ALL' && e.symbolLabel !== pairFilter) return false;
      return true;
    });
  }, [researchLog, statusFilter, pairFilter]);

  const ratio = useMemo(() => {
    const tpHit = researchLog.filter((e) => e.status === 'TP Hit').length;
    const slHit = researchLog.filter((e) => e.status === 'SL Hit').length;
    return { tpHit, slHit };
  }, [researchLog]);

  return (
    <div className="space-y-4">
      {/* Form Catat Research */}
      <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
          <FlaskConical size={16} className="text-[#0ECB81]" />
          Research Log (Jurnal Riset &amp; Pengujian Sinyal)
        </h2>

        {!canLog ? (
          <p className="text-xs text-gray-500">
            Jalankan &quot;Analyze Now&quot; di tab Dashboard dan dapatkan sinyal BUY/SELL untuk
            mencatat observasi riset di sini.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="rounded-md bg-[#0B0E11] p-2.5 text-xs text-gray-400">
              Mengambil dari sinyal AI saat ini: <strong className="text-white">{activeSymbol.label}</strong> ·{' '}
              <strong className="text-white">{timeframe}</strong> ·{' '}
              <span className={latestSignal!.signal === 'BUY' ? 'text-[#0ECB81]' : 'text-[#F6465D]'}>
                {latestSignal!.signal}
              </span>{' '}
              · Entry {formatRaw(latestSignal!.entry)} · SL {formatRaw(latestSignal!.sl)} · Confidence{' '}
              {latestSignal!.confidence}%
            </div>

            <div>
              <label className="mb-1 block text-xs text-gray-500">
                Waktu Entry (tanggal, jam &amp; menit -- bisa diedit manual)
              </label>
              <input
                type="datetime-local"
                value={entryTimeValue}
                onChange={(e) => setEntryTimeValue(e.target.value)}
                className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-3 py-2 text-sm text-white outline-none focus:border-[#0ECB81] [color-scheme:dark]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-gray-500">Target Profit yang Dipantau</label>
              <div className="flex gap-1.5">
                {(['TP1', 'TP2'] as TpChoice[]).map((opt) => (
                  <button
                    key={opt}
                    onClick={() => setTpChoice(opt)}
                    className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-semibold ${
                      tpChoice === opt
                        ? 'border-[#0ECB81] bg-[#0ECB81]/15 text-[#0ECB81]'
                        : 'border-[#2B3139] text-gray-400 hover:text-white'
                    }`}
                  >
                    {opt === 'TP1' ? `TP 1 (${formatRaw(latestSignal!.tp1)})` : `TP 2 (${formatRaw(latestSignal!.tp2)})`}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-gray-500">Status Observasi</label>
              <div className="flex flex-wrap gap-1.5">
                {RESEARCH_STATUSES.map((opt) => (
                  <button
                    key={opt}
                    onClick={() => setStatus(opt)}
                    className={`rounded px-2.5 py-1 text-xs font-medium ${
                      status === opt
                        ? 'bg-[#0ECB81] text-black'
                        : 'bg-[#0B0E11] text-gray-400 hover:text-white'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-gray-500">Catatan Observasi</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder='mis. "Breakout palsu di jam sepi"'
                className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-3 py-2 text-sm text-white outline-none focus:border-[#0ECB81]"
              />
            </div>

            <button
              onClick={handleSave}
              className="w-full rounded-md bg-[#0ECB81] px-3 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90"
            >
              Catat ke Research Log
            </button>
          </div>
        )}
      </div>

      {/* Tabel Research Log */}
      <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                statusFilter === 'ALL' ? 'bg-[#0ECB81] text-black' : 'bg-[#0B0E11] text-gray-400 hover:text-white'
              }`}
            >
              Semua
            </button>
            {RESEARCH_STATUSES.map((opt) => (
              <button
                key={opt}
                onClick={() => setStatusFilter(opt)}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  statusFilter === opt
                    ? 'bg-[#0ECB81] text-black'
                    : 'bg-[#0B0E11] text-gray-400 hover:text-white'
                }`}
              >
                {opt}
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

          {researchLog.length > 0 && (
            <button
              onClick={() => {
                if (confirm('Hapus seluruh Research Log? Tindakan ini tidak bisa dibatalkan.')) {
                  clearResearchLog();
                }
              }}
              className="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-500 hover:text-[#F6465D]"
            >
              <Trash2 size={12} /> Kosongkan Semua
            </button>
          )}
        </div>

        <p className="mb-2 text-[11px] text-gray-500">
          Rasio observasi: <span className="text-[#0ECB81]">TP Hit {ratio.tpHit}</span> ·{' '}
          <span className="text-[#F6465D]">SL Hit {ratio.slHit}</span> · Total {researchLog.length}
        </p>

        {filteredEntries.length === 0 ? (
          <p className="text-xs text-gray-500">Belum ada entri research log yang cocok dengan filter ini.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#2B3139] text-gray-500">
                  <th className="py-2 pr-3 font-medium">Waktu</th>
                  <th className="py-2 pr-3 font-medium">Pair · TF</th>
                  <th className="py-2 pr-3 font-medium">Arah</th>
                  <th className="py-2 pr-3 font-medium">Entry</th>
                  <th className="py-2 pr-3 font-medium">TP</th>
                  <th className="py-2 pr-3 font-medium">SL</th>
                  <th className="py-2 pr-3 font-medium">Conf.</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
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
                        {e.direction}
                      </span>
                    </td>
                    <td className="py-2 pr-3">{formatRaw(e.entry)}</td>
                    <td className="py-2 pr-3">{formatRaw(e.tp)}</td>
                    <td className="py-2 pr-3">{formatRaw(e.sl)}</td>
                    <td className="py-2 pr-3">{e.confidence}%</td>
                    <td className="py-2 pr-3">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${STATUS_STYLES[e.status]}`}>
                        {e.status}
                      </span>
                    </td>
                    <td className="max-w-[200px] truncate py-2 pr-3" title={e.note}>
                      {e.note || '-'}
                    </td>
                    <td className="py-2 pr-3">
                      <button
                        onClick={() => deleteResearchLogEntry(e.id)}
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
          Research Log untuk mencatat pengujian/observasi sinyal tanpa modal asli -- terpisah dari
          Jurnal Trade agar tidak mencampuri statistik performa modal sungguhan.
        </p>
      </div>
    </div>
  );
}
