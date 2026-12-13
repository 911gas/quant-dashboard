import { IndicatorSnapshot, AISignalResult, MarketContextSnapshot } from './types';
import { scoreMarketContext } from './marketContext';

// Nilai default Risk:Reward minimum yang WAJIB dipenuhi setiap sinyal BUY/SELL,
// dipakai jika pengguna belum pernah mengubah setelan R:R (lihat useTradingStore
// minRrTp1/minRrTp2 -- nilai itu bisa diatur sendiri lewat panel AI Signal).
export const DEFAULT_MIN_RR_TP1 = 1.5;
export const DEFAULT_MIN_RR_TP2 = 2.5;

// ADX >= ini dianggap "tren kuat" -- di atas ambang ini, sinyal mean-reversion
// (RSI overbought/oversold, sentuhan Bollinger Band) dan faktor sentimen
// kontrarian (Fear & Greed, funding rate, long/short ratio) DIABAIKAN, karena
// justru rawan melawan tren yang sedang valid alih-alih menangkap pembalikan
// beneran. Ini perbaikan langsung dari kasus nyata: 4 sinyal SELL yang salah
// arah saat market justru lagi uptrend kuat.
const STRONG_TREND_ADX = 25;

// Mode Simulasi / Rule-Based Fallback.
// Fungsi ini SELALU bisa dijalankan tanpa API key apa pun, sehingga fitur
// AI Signal & Analysis tetap bisa dites langsung begitu aplikasi dijalankan.
// minRrTp1/minRrTp2 opsional -- default ke nilai standar jika tidak diisi,
// tapi pemanggil (API route, Backtest) bisa mengoper nilai custom dari pengguna.
// marketContext opsional -- jika diisi, dipakai sebagai lapisan KONFIRMASI di
// atas skor teknikal (bisa menurunkan/menaikkan confidence, atau membatalkan
// sinyal jadi HOLD kalau berlawanan kuat) -- KECUALI saat tren sedang kuat
// (lihat STRONG_TREND_ADX), karena faktor kontrarian rawan salah di kondisi itu.
// Backtest sengaja TIDAK mengisi marketContext karena data sentimen/funding
// historis per-candle di luar scope saat ini.
export function generateRuleBasedSignal(
  indicators: IndicatorSnapshot,
  minRrTp1: number = DEFAULT_MIN_RR_TP1,
  minRrTp2: number = DEFAULT_MIN_RR_TP2,
  marketContext?: MarketContextSnapshot
): AISignalResult {
  const { price, ema20, ema50, rsi, macdLine, macdSignal, bbUpper, bbLower, atr, adx } = indicators;

  const isStrongTrend = !isNaN(adx) && adx >= STRONG_TREND_ADX;

  let score = 0;
  const reasons: string[] = [];

  // --- EMA & MACD: trend-following -- TETAP dihitung penuh di kondisi apa pun,
  // karena ini justru yang paling valid saat tren sedang kuat. ---
  if (ema20 > ema50) {
    score += 1;
    reasons.push(
      `EMA 20 (${ema20.toFixed(2)}) berada di atas EMA 50 (${ema50.toFixed(2)}), mengindikasikan tren jangka pendek sedang bullish.`
    );
  } else {
    score -= 1;
    reasons.push(
      `EMA 20 (${ema20.toFixed(2)}) berada di bawah EMA 50 (${ema50.toFixed(2)}), mengindikasikan tren jangka pendek sedang bearish.`
    );
  }

  if (macdLine > macdSignal) {
    score += 1;
    reasons.push('Garis MACD berada di atas garis sinyal, momentum harga condong bullish.');
  } else {
    score -= 1;
    reasons.push('Garis MACD berada di bawah garis sinyal, momentum harga condong bearish.');
  }

  // --- RSI & Bollinger Band: mean-reversion -- DITEKAN saat tren kuat. ---
  if (isStrongTrend) {
    reasons.push(
      `ADX ${adx.toFixed(1)} menunjukkan tren sedang KUAT -- sinyal overbought/oversold RSI dan sentuhan Bollinger Band diabaikan karena rawan melawan tren yang justru valid.`
    );
  } else {
    if (rsi < 30) {
      score += 1;
      reasons.push(
        `RSI 14 berada di level ${rsi.toFixed(1)} (area oversold), berpotensi terjadi pembalikan harga ke atas.`
      );
    } else if (rsi > 70) {
      score -= 1;
      reasons.push(
        `RSI 14 berada di level ${rsi.toFixed(1)} (area overbought), berpotensi terjadi koreksi harga ke bawah.`
      );
    } else {
      reasons.push(`RSI 14 berada di level netral (${rsi.toFixed(1)}), belum menunjukkan kondisi ekstrem.`);
    }

    if (price <= bbLower) {
      score += 1;
      reasons.push('Harga menyentuh atau menembus Bollinger Band bawah, berpotensi oversold secara volatilitas.');
    } else if (price >= bbUpper) {
      score -= 1;
      reasons.push('Harga menyentuh atau menembus Bollinger Band atas, berpotensi overbought secara volatilitas.');
    }
  }

  let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
  if (score >= 2) signal = 'BUY';
  else if (score <= -2) signal = 'SELL';

  let confidence = Math.min(95, 50 + Math.abs(score) * 11);

  // --- Lapisan konfirmasi dari faktor di luar chart (sentimen, funding, dll) ---
  // Dilewati sepenuhnya saat tren sedang kuat -- lihat alasan di atas.
  if (marketContext && signal !== 'HOLD' && !isStrongTrend) {
    const { score: contextScore, reasons: contextReasons } = scoreMarketContext(marketContext);
    const direction = signal === 'BUY' ? 1 : -1;
    const agreement = contextScore * direction; // positif = searah, negatif = berlawanan

    if (agreement <= -2) {
      // Konteks pasar berlawanan kuat dengan sinyal teknikal -> batalkan jadi HOLD
      // daripada memaksakan posisi melawan sentimen/positioning yang kuat.
      signal = 'HOLD';
      reasons.push(
        ...contextReasons,
        'Sinyal teknikal diubah menjadi HOLD karena kondisi sentimen/positioning pasar berlawanan kuat dengan arah sinyal.'
      );
    } else {
      confidence = Math.max(30, Math.min(95, confidence + agreement * 5));
      reasons.push(...contextReasons);
    }
  } else if (marketContext && signal !== 'HOLD' && isStrongTrend) {
    reasons.push(
      'Faktor sentimen/funding/long-short diabaikan karena tren sedang kuat (lihat catatan ADX di atas).'
    );
  }

  const safeAtr = atr && !isNaN(atr) && atr > 0 ? atr : price * 0.01;

  // Jarak Stop Loss ditentukan dari volatilitas (ATR). TP1/TP2 SELALU diturunkan
  // sebagai kelipatan jarak SL ini, sehingga R:R minimum yang dipilih pengguna
  // (default 1:1.5 untuk TP1, 1:2.5 untuk TP2) terpenuhi secara matematis --
  // bukan sekadar dicek belakangan.
  const slDistance = 1.5 * safeAtr;

  let entry = price;
  let sl = price;
  let tp1 = price;
  let tp2 = price;
  let rr = 0;

  if (signal === 'BUY') {
    sl = entry - slDistance;
    tp1 = entry + minRrTp1 * slDistance;
    tp2 = entry + minRrTp2 * slDistance;
    rr = minRrTp1;
  } else if (signal === 'SELL') {
    sl = entry + slDistance;
    tp1 = entry - minRrTp1 * slDistance;
    tp2 = entry - minRrTp2 * slDistance;
    rr = minRrTp1;
  } else {
    reasons.push(
      'Sinyal antar-indikator saat ini masih campuran/belum searah, sehingga disarankan menunggu (HOLD) sebelum membuka posisi baru.'
    );
  }

  return {
    signal,
    confidence: Math.round(confidence),
    entry: roundPrice(entry),
    tp1: roundPrice(tp1),
    tp2: roundPrice(tp2),
    sl: roundPrice(sl),
    rr: Math.round(rr * 100) / 100,
    reasons: reasons.slice(0, 7),
    source: 'rule-based',
    marketContext,
  };
}

function roundPrice(value: number): number {
  if (value >= 100) return Math.round(value * 100) / 100;
  return Math.round(value * 10000) / 10000;
}
