import { TradeJournalEntry, JournalStats, DiagnosisCard } from './types';

export function calculateJournalStats(entries: TradeJournalEntry[]): JournalStats {
  const totalTrades = entries.length;
  const wins = entries.filter((e) => e.result === 'WIN');
  const losses = entries.filter((e) => e.result === 'LOSS');
  const winRate = totalTrades > 0 ? (wins.length / totalTrades) * 100 : 0;
  const netPnl = entries.reduce((sum, e) => sum + e.pnl, 0);
  const avgWin = wins.length > 0 ? wins.reduce((s, e) => s + e.pnl, 0) / wins.length : 0;
  const avgLoss =
    losses.length > 0 ? Math.abs(losses.reduce((s, e) => s + e.pnl, 0) / losses.length) : 0;
  const actualRR = avgLoss > 0 ? avgWin / avgLoss : 0;

  return {
    totalTrades,
    wins: wins.length,
    losses: losses.length,
    winRate,
    netPnl,
    avgWin,
    avgLoss,
    actualRR,
  };
}

// Diagnosis berbasis aturan -- selalu tersedia tanpa API key, dipakai sebagai
// kartu rekomendasi instan setiap kali jurnal berubah.
export function generateDiagnosisCards(entries: TradeJournalEntry[]): DiagnosisCard[] {
  const cards: DiagnosisCard[] = [];
  if (entries.length === 0) return cards;

  const stats = calculateJournalStats(entries);

  // 1. Win rate tinggi tapi PnL bersih negatif / rata-rata loss lebih besar dari rata-rata win
  if (stats.winRate >= 60 && (stats.netPnl <= 0 || stats.avgLoss > stats.avgWin)) {
    cards.push({
      id: 'winrate-high-pnl-bad',
      severity: 'warning',
      title: 'Akurasi Bagus, Manajemen Risiko Lemah',
      message:
        'Akurasi sinyal sudah bagus, tapi kerugian per loss terlalu besar dibanding profit per win. Tindakan: wajib gunakan target minimal R:R 1:1.5 dan hindari pair dengan minimal order besar (seperti BTCUSDT pada modal kecil).',
    });
  }

  // 2. Mayoritas loss terjadi pada confidence score di bawah 70%
  const lossEntries = entries.filter((e) => e.result === 'LOSS');
  if (lossEntries.length > 0) {
    const lowConfidenceLosses = lossEntries.filter((e) => e.confidence < 70);
    if (lowConfidenceLosses.length / lossEntries.length > 0.5) {
      cards.push({
        id: 'low-confidence-losses',
        severity: 'warning',
        title: 'Banyak Kalah di Confidence Rendah',
        message: 'Naikkan standar eksekusi: hanya ambil sinyal dengan Confidence >= 70%.',
      });
    }
  }

  // 3. Losing streak >= 2 berturut-turut (urutan kronologis)
  const chronological = [...entries].sort((a, b) => a.timestamp - b.timestamp);
  let streak = 0;
  let maxStreak = 0;
  for (const e of chronological) {
    if (e.result === 'LOSS') {
      streak += 1;
      maxStreak = Math.max(maxStreak, streak);
    } else {
      streak = 0;
    }
  }
  if (maxStreak >= 2) {
    cards.push({
      id: 'losing-streak',
      severity: 'danger',
      title: 'Terdeteksi Losing Streak',
      message: `Ada ${maxStreak} kekalahan berturut-turut dalam riwayat. Pertimbangkan jeda trading sejenak dan evaluasi ulang strategi sebelum lanjut.`,
    });
  }

  // 4. Pair/timeframe tertentu dengan mayoritas loss -> ditandai "Perlu Evaluasi"
  const groupKey = (e: TradeJournalEntry) => `${e.symbolLabel} · ${e.timeframe}`;
  const groups = new Map<string, { win: number; loss: number }>();
  for (const e of entries) {
    const key = groupKey(e);
    const g = groups.get(key) ?? { win: 0, loss: 0 };
    if (e.result === 'WIN') g.win += 1;
    else g.loss += 1;
    groups.set(key, g);
  }
  for (const [key, g] of groups) {
    const total = g.win + g.loss;
    if (total >= 3 && g.loss / total >= 0.66) {
      cards.push({
        id: `needs-review-${key}`,
        severity: 'danger',
        title: `${key}: Perlu Evaluasi`,
        message: `${g.loss} dari ${total} trade di ${key} berakhir LOSS. Pertimbangkan jeda atau pindah timeframe untuk kombinasi ini.`,
      });
    }
  }

  return cards;
}

// Fallback Mode Simulasi untuk tombol "Evaluasi AI Mendalam (Post-Mortem)" --
// tetap memberi 3 tindakan perbaikan meski tanpa API key LLM.
export function generateRuleBasedPostMortem(entries: TradeJournalEntry[]): string[] {
  if (entries.length === 0) {
    return [
      'Belum ada data jurnal trade untuk dievaluasi. Catat beberapa hasil trade terlebih dahulu lewat tombol "Catat Hasil Trade Ini".',
    ];
  }

  const stats = calculateJournalStats(entries);
  const tips: string[] = [];

  if (stats.avgLoss > stats.avgWin || stats.netPnl <= 0) {
    tips.push(
      `Rata-rata loss ($${stats.avgLoss.toFixed(2)}) lebih besar dari rata-rata win ($${stats.avgWin.toFixed(2)}). Terapkan R:R minimal 1:1.5 secara konsisten dan hindari menutup posisi profit terlalu cepat.`
    );
  } else {
    tips.push(
      `Rasio rata-rata win terhadap loss saat ini sekitar 1:${stats.actualRR.toFixed(2)}, sudah di jalur yang sehat -- pertahankan disiplin R:R ini.`
    );
  }

  const lossEntries = entries.filter((e) => e.result === 'LOSS');
  const avgLossConfidence =
    lossEntries.length > 0
      ? lossEntries.reduce((s, e) => s + e.confidence, 0) / lossEntries.length
      : 0;
  if (lossEntries.length > 0 && avgLossConfidence < 70) {
    tips.push(
      `Rata-rata confidence score pada trade yang LOSS hanya ${avgLossConfidence.toFixed(0)}%. Pertimbangkan hanya eksekusi sinyal dengan confidence >= 70% ke depannya.`
    );
  } else {
    tips.push(
      'Confidence score pada trade yang kalah masih tergolong wajar; fokus evaluasi lebih ke ukuran posisi dan timing eksekusi.'
    );
  }

  const causeCounts = new Map<string, number>();
  for (const e of lossEntries) {
    causeCounts.set(e.cause, (causeCounts.get(e.cause) ?? 0) + 1);
  }
  let topCause: string | null = null;
  let topCount = 0;
  for (const [cause, count] of causeCounts) {
    if (count > topCount) {
      topCount = count;
      topCause = cause;
    }
  }
  if (topCause) {
    tips.push(
      `Penyebab loss paling sering: "${topCause}" (${topCount}x). Buat aturan khusus untuk mengurangi penyebab ini pada trade berikutnya.`
    );
  } else {
    tips.push(
      'Teruskan konsistensi mencatat setiap trade agar pola kesalahan lebih mudah terdeteksi ke depannya.'
    );
  }

  return tips.slice(0, 3);
}
